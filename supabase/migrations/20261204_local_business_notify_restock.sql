-- Local Business: Notify Me hardening, customer cancel, duplicate/spam protection and Restock Alert notifications.
-- Builds on 20261201_local_business_menu_requests.sql (run that one first).

-- 1) 'cancelled' status -------------------------------------------------------------------------
alter table public.local_business_interest_requests drop constraint if exists local_business_interest_requests_status_check;
alter table public.local_business_interest_requests add constraint local_business_interest_requests_status_check
  check (status in ('requested','available','unavailable','cancelled'));

-- 2) In-app notifications (customer: restock / declined, shopkeeper: new request) ------------------
create table if not exists public.local_business_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  shop_id uuid references public.shops(id) on delete cascade,
  product_id uuid references public.products(id) on delete cascade,
  variant_key text,
  kind text not null check (kind in ('new_request','restocked','declined')),
  title text not null,
  body text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists local_business_notifications_user_idx on public.local_business_notifications(user_id, is_read, created_at desc);
alter table public.local_business_notifications enable row level security;
revoke all on public.local_business_notifications from public, anon, authenticated;
grant select on public.local_business_notifications to authenticated;
grant update (is_read) on public.local_business_notifications to authenticated;
drop policy if exists local_business_notifications_read on public.local_business_notifications;
create policy local_business_notifications_read on public.local_business_notifications for select to authenticated using (user_id = public.current_nearshop_user_id());
drop policy if exists local_business_notifications_update on public.local_business_notifications;
create policy local_business_notifications_update on public.local_business_notifications for update to authenticated
  using (user_id = public.current_nearshop_user_id()) with check (user_id = public.current_nearshop_user_id());

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'local_business_notifications') then
    alter publication supabase_realtime add table public.local_business_notifications;
  end if;
end $$;

-- 3) Request rules -----------------------------------------------------------------------------
-- customers may only create 'requested' rows; they may only cancel their own open request; shopkeepers only answer open ones.
drop policy if exists local_business_customer_request_insert on public.local_business_interest_requests;
create policy local_business_customer_request_insert on public.local_business_interest_requests for insert to authenticated
with check (
  customer_id = public.current_nearshop_user_id()
  and status = 'requested'
  and exists (
    select 1 from public.products p join public.shops s on s.id = p.shop_id
    where p.id = local_business_interest_requests.product_id and p.shop_id = local_business_interest_requests.shop_id
      and coalesce(s.is_blocked,false) = false and s.category = 'Local Business')
);
drop policy if exists local_business_customer_request_cancel on public.local_business_interest_requests;
create policy local_business_customer_request_cancel on public.local_business_interest_requests for update to authenticated
using (customer_id = public.current_nearshop_user_id()) with check (customer_id = public.current_nearshop_user_id());
revoke update on public.local_business_interest_requests from authenticated;
grant update (status, updated_at) on public.local_business_interest_requests to authenticated;

create or replace function public.lb_variant_label(p_product uuid, p_key text)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(
    (select v->>'label' from public.products p, jsonb_array_elements(case when jsonb_typeof(p.category_data->'localBusiness'->'variants') = 'array' then p.category_data->'localBusiness'->'variants' else '[]'::jsonb end) v
      where p.id = p_product and v->>'id' = p_key limit 1),
    case when p_key = 'default' then 'Regular' else 'Option' end) $$;

-- new request: must be a real option that is unavailable right now; blocks repeats and spam
create or replace function public.lb_request_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_cd jsonb; v_stock numeric; v_vars jsonb; v_var jsonb;
begin
  select p.category_data, p.stock into v_cd, v_stock from public.products p where p.id = new.product_id and p.shop_id = new.shop_id and p.archived_at is null;
  if not found then raise exception 'Ye item ab menu me nahi hai.'; end if;
  v_vars := v_cd->'localBusiness'->'variants';
  if jsonb_typeof(v_vars) = 'array' and jsonb_array_length(v_vars) > 0 then
    select v into v_var from jsonb_array_elements(v_vars) v where v->>'id' = new.variant_key limit 1;
    if v_var is null then raise exception 'Ye option menu me nahi hai.'; end if;
    if coalesce((v_var->>'available')::boolean, false) then raise exception 'Ye option abhi available hai — request ki zaroorat nahi.'; end if;
  else
    if new.variant_key <> 'default' then raise exception 'Ye option menu me nahi hai.'; end if;
    if coalesce(v_stock, 0) > 0 then raise exception 'Ye item abhi available hai — request ki zaroorat nahi.'; end if;
  end if;
  if exists (select 1 from public.local_business_interest_requests r where r.customer_id = new.customer_id and r.product_id = new.product_id and r.variant_key = new.variant_key and r.status = 'unavailable' and r.updated_at > now() - interval '24 hours') then
    raise exception 'Dukaan ne abhi mana kiya hai. 24 ghante baad dobara request bhejein.'; end if;
  if exists (select 1 from public.local_business_interest_requests r where r.customer_id = new.customer_id and r.product_id = new.product_id and r.variant_key = new.variant_key and r.status = 'cancelled' and r.updated_at > now() - interval '10 minutes') then
    raise exception 'Abhi cancel ki thi — 10 minute baad dobara bhejein.'; end if;
  if (select count(*) from public.local_business_interest_requests r where r.customer_id = new.customer_id and r.shop_id = new.shop_id and r.status = 'requested') >= 15 then
    raise exception 'Is dukaan par aapki 15 open requests hain. Pehle purani cancel karein.'; end if;
  if (select count(*) from public.local_business_interest_requests r where r.customer_id = new.customer_id and r.status = 'requested') >= 40 then
    raise exception 'Aapki bahut saari open requests hain. Pehle kuch cancel karein.'; end if;
  return new;
end $$;
drop trigger if exists lb_request_before_insert on public.local_business_interest_requests;
create trigger lb_request_before_insert before insert on public.local_business_interest_requests for each row execute function public.lb_request_before_insert();

-- updates: identity columns frozen; customer may only requested -> cancelled; shopkeeper only answers open requests
create or replace function public.lb_request_before_update()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_uid uuid;
begin
  if auth.uid() is null or coalesce(current_setting('app.lb_system', true), '') = '1' then new.updated_at := now(); return new; end if;
  if (new.shop_id, new.product_id, new.customer_id, new.variant_key, new.created_at) is distinct from (old.shop_id, old.product_id, old.customer_id, old.variant_key, old.created_at) then
    raise exception 'Request ki details badli nahi ja sakti.'; end if;
  new.updated_at := now();
  if new.status = old.status then return new; end if;
  v_uid := public.current_nearshop_user_id();
  if public.nearshop_owns_shop(old.shop_id) then
    if old.status <> 'requested' or new.status not in ('available','unavailable') then raise exception 'Sirf open request ka jawab diya ja sakta hai.'; end if;
  elsif old.customer_id = v_uid then
    if old.status <> 'requested' or new.status <> 'cancelled' then raise exception 'Aap sirf apni open request cancel kar sakte hain.'; end if;
  else raise exception 'Permission nahi hai.'; end if;
  return new;
end $$;
drop trigger if exists lb_request_before_update on public.local_business_interest_requests;
create trigger lb_request_before_update before update on public.local_business_interest_requests for each row execute function public.lb_request_before_update();

-- 4) Notifications ---------------------------------------------------------------------------------
create or replace function public.lb_request_after_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_owner uuid; v_name text; v_label text;
begin
  select s.owner_id into v_owner from public.shops s where s.id = new.shop_id;
  select p.name into v_name from public.products p where p.id = new.product_id;
  v_label := public.lb_variant_label(new.product_id, new.variant_key);
  if v_owner is not null and not exists (select 1 from public.local_business_notifications n where n.user_id = v_owner and n.kind = 'new_request' and n.product_id = new.product_id and n.variant_key = new.variant_key and not n.is_read) then
    insert into public.local_business_notifications(user_id, shop_id, product_id, variant_key, kind, title, body)
    values (v_owner, new.shop_id, new.product_id, new.variant_key, 'new_request', 'Nayi Notify Me request', coalesce(v_name,'Item') || ' · ' || v_label || ' ke liye customer ne request bheji');
  end if;
  return new;
end $$;
drop trigger if exists lb_request_after_insert on public.local_business_interest_requests;
create trigger lb_request_after_insert after insert on public.local_business_interest_requests for each row execute function public.lb_request_after_insert();

create or replace function public.lb_request_after_update()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_name text; v_shop text; v_label text;
begin
  if new.status = old.status or new.status not in ('available','unavailable') then return new; end if;
  select p.name into v_name from public.products p where p.id = new.product_id;
  select s.name into v_shop from public.shops s where s.id = new.shop_id;
  v_label := public.lb_variant_label(new.product_id, new.variant_key);
  if new.status = 'available' then
    insert into public.local_business_notifications(user_id, shop_id, product_id, variant_key, kind, title, body)
    values (new.customer_id, new.shop_id, new.product_id, new.variant_key, 'restocked', coalesce(v_name,'Item') || ' ab available hai 🎉', coalesce(v_shop,'Dukaan') || ' · ' || v_label || ' — abhi order / visit karein');
  else
    insert into public.local_business_notifications(user_id, shop_id, product_id, variant_key, kind, title, body)
    values (new.customer_id, new.shop_id, new.product_id, new.variant_key, 'declined', coalesce(v_name,'Item') || ' abhi nahi mil payega', coalesce(v_shop,'Dukaan') || ' · ' || v_label || ' abhi available nahi hai');
  end if;
  return new;
end $$;
drop trigger if exists lb_request_after_update on public.local_business_interest_requests;
create trigger lb_request_after_update after update on public.local_business_interest_requests for each row execute function public.lb_request_after_update();

-- Restock Alert: whenever the menu / stock of a product changes (menu screen, bulk toggle, inventory, staff...) open requests for options that are now available are answered and customers notified.
create or replace function public.lb_product_restock()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_vars jsonb := new.category_data->'localBusiness'->'variants';
begin
  perform set_config('app.lb_system', '1', true);
  if jsonb_typeof(v_vars) = 'array' and jsonb_array_length(v_vars) > 0 then
    update public.local_business_interest_requests r set status = 'available', updated_at = now()
    where r.product_id = new.id and r.status = 'requested'
      and exists (select 1 from jsonb_array_elements(v_vars) v where v->>'id' = r.variant_key and coalesce((v->>'available')::boolean, false));
  elsif coalesce(new.stock, 0) > 0 then
    update public.local_business_interest_requests r set status = 'available', updated_at = now()
    where r.product_id = new.id and r.status = 'requested' and r.variant_key = 'default';
  end if;
  perform set_config('app.lb_system', '', true);
  return new;
end $$;
drop trigger if exists lb_product_restock on public.products;
create trigger lb_product_restock after update of category_data, stock on public.products for each row execute function public.lb_product_restock();

notify pgrst, 'reload schema';
