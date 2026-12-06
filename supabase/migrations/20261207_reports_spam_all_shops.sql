-- Hissa 5: reports + spam limits ab SAB dukaan categories ke liye. Run AFTER 20261206_local_business_reports_admin.sql
-- Report insert: ab kisi bhi category ki dukaan ko report kar sakte hain
drop policy if exists local_business_reports_insert on public.local_business_reports;
create policy local_business_reports_insert on public.local_business_reports for insert to authenticated
with check (
  reporter_id = public.current_nearshop_user_id() and status = 'open' and admin_note is null and resolved_at is null
  and not public.nearshop_owns_shop(shop_id)
  and exists (select 1 from public.shops s where s.id = local_business_reports.shop_id)
);

-- Products: naam 150 akshar sabke liye; Local Business me 400 active items + 80/ghanta; baaki categories me 300/ghanta
create or replace function public.lb_product_spam_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_lb boolean; v_name int; v_hour int;
begin
  select coalesce(s.category = 'Local Business', false) into v_lb from public.shops s where s.id = new.shop_id;
  v_lb := coalesce(v_lb, false);
  v_name := case when v_lb then 100 else 150 end;
  v_hour := case when v_lb then 80 else 300 end;
  if char_length(coalesce(new.name, '')) > v_name then raise exception 'Item ka naam bahut lamba hai.'; end if;
  if v_lb and (select count(*) from public.products p where p.shop_id = new.shop_id and p.archived_at is null) >= 400 then raise exception 'Menu me 400 se zyada active item nahi ho sakte.'; end if;
  if (select count(*) from public.products p where p.shop_id = new.shop_id and p.created_at > now() - interval '1 hour') >= v_hour then raise exception 'Ek ghante me bahut zyada items — thodi der baad try karein.'; end if;
  return new;
end $$;

-- Feed: har dukaan max 20 posts / 24h (Feed Pro ko chhoot)
create or replace function public.lb_feed_spam_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_owner uuid; v_pro boolean := false;
begin
  select s.owner_id into v_owner from public.shops s where s.id = new.shop_id;
  if v_owner is null then return new; end if;
  if to_regprocedure('public.nearshop_feed_pro(uuid)') is not null then execute 'select public.nearshop_feed_pro($1)' into v_pro using v_owner; end if;
  if coalesce(v_pro, false) then return new; end if;
  if (select count(*) from public.feed_posts f where f.shop_id = new.shop_id and f.created_at > now() - interval '24 hours') >= 20 then
    raise exception 'Aaj ke liye feed post limit (20) poori ho gayi.'; end if;
  return new;
end $$;
