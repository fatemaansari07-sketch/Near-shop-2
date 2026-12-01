-- Local Business menu and customer restock-interest requests.
-- Product variants live in products.category_data.localBusiness. This avoids
-- changing the shared product/POS schema used by pharmacies and other shops.

create table if not exists public.local_business_interest_requests (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  customer_id uuid not null references public.users(id) on delete cascade,
  variant_key text not null,
  status text not null default 'requested'
    check (status in ('requested','available','unavailable')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists local_business_requests_shop_idx
  on public.local_business_interest_requests(shop_id, created_at desc);
create index if not exists local_business_requests_customer_idx
  on public.local_business_interest_requests(customer_id, shop_id);
create unique index if not exists local_business_one_open_request_per_variant
  on public.local_business_interest_requests(customer_id, product_id, variant_key)
  where status = 'requested';

alter table public.local_business_interest_requests enable row level security;
revoke all on public.local_business_interest_requests from public, anon, authenticated;
grant select, insert, update on public.local_business_interest_requests to authenticated;

drop policy if exists local_business_request_parties_read on public.local_business_interest_requests;
create policy local_business_request_parties_read
on public.local_business_interest_requests for select to authenticated
using (
  customer_id = public.current_nearshop_user_id()
  or public.nearshop_owns_shop(shop_id)
);

drop policy if exists local_business_customer_request_insert on public.local_business_interest_requests;
create policy local_business_customer_request_insert
on public.local_business_interest_requests for insert to authenticated
with check (
  customer_id = public.current_nearshop_user_id()
  and exists (
    select 1 from public.products p
    join public.shops s on s.id = p.shop_id
    where p.id = local_business_interest_requests.product_id and p.shop_id = local_business_interest_requests.shop_id
      and coalesce(s.is_blocked,false) = false
      and s.category = 'Local Business'
  )
);

drop policy if exists local_business_owner_request_update on public.local_business_interest_requests;
create policy local_business_owner_request_update
on public.local_business_interest_requests for update to authenticated
using (public.nearshop_owns_shop(shop_id))
with check (public.nearshop_owns_shop(shop_id));

notify pgrst, 'reload schema';
