-- NearShop delivery orders + universal product availability requests + per-shop analytics.
-- Run after 20261208_home_delivery_per_km.sql and the existing order migrations.

begin;

alter table public.orders
  add column if not exists delivery_mode text not null default 'pickup',
  add column if not exists delivery_address text,
  add column if not exists delivery_distance_km numeric(8,2),
  add column if not exists delivery_charge numeric(12,2) not null default 0;

do $$ begin
  if not exists (select 1 from pg_constraint where conrelid='public.orders'::regclass and conname='orders_delivery_mode_check') then
    alter table public.orders add constraint orders_delivery_mode_check check (delivery_mode in ('pickup','delivery'));
  end if;
  if not exists (select 1 from pg_constraint where conrelid='public.orders'::regclass and conname='orders_delivery_charge_nonnegative') then
    alter table public.orders add constraint orders_delivery_charge_nonnegative check (delivery_charge >= 0);
  end if;
end $$;

create table if not exists public.product_availability_requests (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  customer_id uuid not null references public.users(id) on delete cascade,
  status text not null default 'requested' check (status in ('requested','available','unavailable')),
  shop_reply text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists product_availability_one_open
  on public.product_availability_requests(customer_id, product_id)
  where status='requested';
create index if not exists product_availability_shop_idx
  on public.product_availability_requests(shop_id, created_at desc);
alter table public.product_availability_requests enable row level security;
revoke all on public.product_availability_requests from public, anon, authenticated;
grant select, insert, update on public.product_availability_requests to authenticated;

drop policy if exists product_availability_read_parties on public.product_availability_requests;
create policy product_availability_read_parties on public.product_availability_requests
for select to authenticated
using (customer_id=public.current_nearshop_user_id() or public.nearshop_can(shop_id,'sell'));

drop policy if exists product_availability_customer_insert on public.product_availability_requests;
create policy product_availability_customer_insert on public.product_availability_requests
for insert to authenticated with check (
  customer_id=public.current_nearshop_user_id()
  and status='requested'
  and exists (select 1 from public.products p join public.shops s on s.id=p.shop_id
    where p.id=product_availability_requests.product_id and p.shop_id=product_availability_requests.shop_id and p.archived_at is null and coalesce(s.is_blocked,false)=false)
);

drop policy if exists product_availability_shop_update on public.product_availability_requests;
create policy product_availability_shop_update on public.product_availability_requests
for update to authenticated using (public.nearshop_can(shop_id,'sell'))
with check (public.nearshop_can(shop_id,'sell'));

create or replace function public.place_order_with_delivery(
  p_shop uuid, p_items jsonb, p_name text default null, p_phone text default null, p_note text default null,
  p_coupon text default null, p_campaign uuid default null, p_request_id uuid default null,
  p_delivery_mode text default 'pickup', p_delivery_address text default null, p_distance_km numeric default null
) returns jsonb language plpgsql security definer set search_path=public as $$
declare v_result jsonb; v_id uuid; v_shop public.shops; v_fee numeric(12,2):=0; v_mode text:=coalesce(p_delivery_mode,'pickup');
begin
  if v_mode not in ('pickup','delivery') then raise exception 'Delivery option galat hai'; end if;
  if v_mode='delivery' then
    select * into v_shop from public.shops where id=p_shop;
    if not found or not coalesce(v_shop.home_delivery_available,false) then raise exception 'Is shop par Home Delivery available nahi hai'; end if;
    if nullif(trim(coalesce(p_delivery_address,'')),'') is null then raise exception 'Delivery address zaroori hai'; end if;
    if p_distance_km is null or p_distance_km < 0 then raise exception 'Delivery distance calculate nahi hui'; end if;
    if v_shop.delivery_radius_km is not null and v_shop.delivery_radius_km > 0 and p_distance_km > v_shop.delivery_radius_km then
      raise exception 'Aapka address shop ki delivery limit se bahar hai';
    end if;
    v_fee := ceil(p_distance_km * coalesce(v_shop.delivery_charge_per_km,0));
  end if;
  v_result := public.place_order(p_shop,p_items,p_name,p_phone,p_note,p_coupon,p_campaign,p_request_id);
  v_id := (v_result->>'order_id')::uuid;
  if coalesce((v_result->>'duplicate')::boolean,false) then return v_result; end if;
  update public.orders set delivery_mode=v_mode,
    delivery_address=case when v_mode='delivery' then left(trim(p_delivery_address),500) else null end,
    delivery_distance_km=case when v_mode='delivery' then round(p_distance_km,2) else null end,
    delivery_charge=v_fee, total=total+v_fee
  where id=v_id and customer_id=public.current_nearshop_user_id();
  return v_result || jsonb_build_object('delivery_mode',v_mode,'delivery_charge',v_fee,'total',(select total from public.orders where id=v_id));
end $$;

-- Include shop-wise delivery details in the existing personal and owner order views.
create or replace function public.my_orders()
returns jsonb language sql stable security definer set search_path=public as $$
  select coalesce(jsonb_agg(x order by (x->>'created_at') desc), '[]') from (
    select jsonb_build_object('id',o.id,'shop_id',o.shop_id,'shop_name',s.name,'shop_phone',s.phone,'status',o.status,
      'subtotal',o.subtotal,'discount_amount',o.discount_amount,'total',o.total,'coupon_code',o.coupon_code,'note',o.note,'shop_note',o.shop_note,
      'delivery_mode',o.delivery_mode,'delivery_address',o.delivery_address,'delivery_distance_km',o.delivery_distance_km,'delivery_charge',o.delivery_charge,
      'created_at',o.created_at,
      'items',(select coalesce(jsonb_agg(jsonb_build_object('name',i.name,'qty',i.qty,'unit_price',i.unit_price,'line_total',i.line_total)),'[]') from public.order_items i where i.order_id=o.id)) x
    from public.orders o join public.shops s on s.id=o.shop_id
    where o.customer_id=public.current_nearshop_user_id() order by o.created_at desc limit 50
  ) t
$$;

create or replace function public.shop_orders(p_shop uuid, p_open_only boolean default true)
returns jsonb language plpgsql stable security definer set search_path=public as $$
begin
  if not public.nearshop_can(p_shop,'sell') then raise exception 'NOT_ALLOWED'; end if;
  return (select coalesce(jsonb_agg(x order by (x->>'created_at') desc),'[]') from (
    select jsonb_build_object('id',o.id,'status',o.status,'customer_name',o.customer_name,'customer_phone',o.customer_phone,'subtotal',o.subtotal,
      'discount_amount',o.discount_amount,'total',o.total,'coupon_code',o.coupon_code,'note',o.note,'shop_note',o.shop_note,
      'delivery_mode',o.delivery_mode,'delivery_address',o.delivery_address,'delivery_distance_km',o.delivery_distance_km,'delivery_charge',o.delivery_charge,
      'created_at',o.created_at,
      'items',(select coalesce(jsonb_agg(jsonb_build_object('name',i.name,'qty',i.qty,'line_total',i.line_total)),'[]') from public.order_items i where i.order_id=o.id)) x
    from public.orders o where o.shop_id=p_shop and (not p_open_only or o.status in ('placed','confirmed','ready'))
    order by o.created_at desc limit 100
  ) t);
end $$;

create or replace function public.shop_activity_summary(p_shop_ids uuid[])
returns table(shop_id uuid, shop_name text, total_orders bigint, delivery_orders bigint, delivery_revenue numeric, pending_availability bigint, answered_availability bigint)
language plpgsql stable security definer set search_path=public as $$
begin
  if p_shop_ids is null or cardinality(p_shop_ids)=0 then return; end if;
  if exists(select 1 from unnest(p_shop_ids) as u(id) where not public.nearshop_can(u.id,'sell')) then raise exception 'NOT_ALLOWED'; end if;
  return query
  select s.id,s.name,
    (select count(*) from public.orders o where o.shop_id=s.id),
    (select count(*) from public.orders o where o.shop_id=s.id and o.delivery_mode='delivery'),
    coalesce((select sum(o.delivery_charge) from public.orders o where o.shop_id=s.id and o.delivery_mode='delivery'),0),
    (select count(*) from public.product_availability_requests r where r.shop_id=s.id and r.status='requested'),
    (select count(*) from public.product_availability_requests r where r.shop_id=s.id and r.status in ('available','unavailable'))
  from public.shops s where s.id=any(p_shop_ids);
end $$;

grant execute on function public.place_order_with_delivery(uuid,jsonb,text,text,text,text,uuid,uuid,text,text,numeric) to authenticated;
grant execute on function public.shop_activity_summary(uuid[]) to authenticated;
notify pgrst,'reload schema';
commit;
