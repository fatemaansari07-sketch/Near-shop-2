-- Local Business part 2: Today's Special alerts + one-call Bulk Menu update.
-- Run after 20261204_local_business_notify_restock.sql.

alter table public.local_business_notifications drop constraint if exists local_business_notifications_kind_check;
alter table public.local_business_notifications add constraint local_business_notifications_kind_check check (kind in ('new_request','restocked','declined','special'));

-- Today's Special: when a product is newly marked special for today, followers + past requesters get an alert.
-- Limits: max 3 special alerts per shop per day, one per product per customer per day, max 500 people per alert.
create or replace function public.lb_product_special_alert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_new jsonb := new.category_data->'localBusiness'; v_old jsonb := old.category_data->'localBusiness';
  v_today text := to_char((now() at time zone 'Asia/Kolkata')::date, 'YYYY-MM-DD');
  v_shop record; v_price numeric;
begin
  if coalesce((v_new->>'special')::boolean, false) is not true or coalesce(v_new->>'specialOn', v_today) <> v_today then return new; end if;
  if coalesce((v_old->>'special')::boolean, false) and coalesce(v_old->>'specialOn', '') = coalesce(v_new->>'specialOn', v_today) then return new; end if;
  select s.name, s.owner_id into v_shop from public.shops s where s.id = new.shop_id;
  if (select count(distinct n.product_id) from public.local_business_notifications n where n.shop_id = new.shop_id and n.kind = 'special' and (n.created_at at time zone 'Asia/Kolkata')::date = (now() at time zone 'Asia/Kolkata')::date) >= 3 then return new; end if;
  select min((v->>'price')::numeric) into v_price from jsonb_array_elements(case when jsonb_typeof(v_new->'variants') = 'array' then v_new->'variants' else '[]'::jsonb end) v where (v->>'price') ~ '^[0-9.]+$';
  insert into public.local_business_notifications(user_id, shop_id, product_id, kind, title, body)
  select u.uid, new.shop_id, new.id, 'special', '⭐ Aaj ka Special: ' || new.name,
         coalesce(v_shop.name, 'Dukaan') || case when v_price is not null then ' · ₹' || trim(to_char(v_price, 'FM999999990.##')) || ' se shuru' else '' end
  from (
    select f.user_id as uid from public.feed_follows f where f.shop_id = new.shop_id
    union
    select r.customer_id from public.local_business_interest_requests r where r.shop_id = new.shop_id and r.created_at > now() - interval '90 days'
  ) u
  where u.uid is distinct from v_shop.owner_id
    and not exists (select 1 from public.local_business_notifications n where n.user_id = u.uid and n.kind = 'special' and n.product_id = new.id and (n.created_at at time zone 'Asia/Kolkata')::date = (now() at time zone 'Asia/Kolkata')::date)
  limit 500;
  return new;
end $$;
drop trigger if exists lb_product_special_alert on public.products;
create trigger lb_product_special_alert after update of category_data on public.products for each row execute function public.lb_product_special_alert();

-- Bulk update: availability (all options) and/or Today's Special for many menu items in ONE call (all-or-nothing). Shop owner only.
create or replace function public.lb_bulk_update(p_shop uuid, p_products uuid[], p_available boolean default null, p_special boolean default null, p_special_on text default null)
returns integer language plpgsql security definer set search_path = public as $$
declare r record; lb jsonb; vars jsonb; n integer := 0;
begin
  if auth.uid() is null or not public.nearshop_owns_shop(p_shop) then raise exception 'Permission nahi hai.'; end if;
  if p_products is null or coalesce(array_length(p_products, 1), 0) = 0 then return 0; end if;
  if array_length(p_products, 1) > 200 then raise exception 'Ek baar me 200 se zyada items nahi.'; end if;
  if p_available is null and p_special is null then raise exception 'Kuch badalna to batao.'; end if;
  for r in select p.id, p.category_data from public.products p where p.id = any(p_products) and p.shop_id = p_shop and p.archived_at is null loop
    lb := coalesce(r.category_data->'localBusiness', '{}'::jsonb);
    if p_available is not null then
      vars := lb->'variants';
      if jsonb_typeof(vars) = 'array' and jsonb_array_length(vars) > 0 then
        lb := jsonb_set(lb, '{variants}', (select jsonb_agg(jsonb_set(v, '{available}', to_jsonb(p_available)) order by ord) from jsonb_array_elements(vars) with ordinality t(v, ord)));
      end if;
    end if;
    if p_special is not null then
      lb := jsonb_set(lb, '{special}', to_jsonb(p_special));
      if p_special then lb := jsonb_set(lb, '{specialOn}', to_jsonb(coalesce(nullif(p_special_on, ''), to_char((now() at time zone 'Asia/Kolkata')::date, 'YYYY-MM-DD'))));
      else lb := lb - 'specialOn'; end if;
    end if;
    update public.products set category_data = jsonb_set(coalesce(r.category_data, '{}'::jsonb), '{localBusiness}', lb),
      stock = case when p_available is null then stock when p_available then greatest(coalesce(stock, 0), 1) else 0 end
    where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.lb_bulk_update(uuid, uuid[], boolean, boolean, text) from public, anon;
grant execute on function public.lb_bulk_update(uuid, uuid[], boolean, boolean, text) to authenticated;
notify pgrst, 'reload schema';
