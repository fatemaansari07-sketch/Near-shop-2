-- NearShop: customer personal blocks for shops/products.
-- Run after 20261207_reports_spam_all_shops.sql.
begin;
create table if not exists public.customer_content_blocks (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.users(id) on delete cascade,
  shop_id uuid not null references public.shops(id) on delete cascade,
  product_id uuid references public.products(id) on delete cascade,
  created_at timestamptz not null default now()
);
create unique index if not exists customer_content_blocks_unique_target
  on public.customer_content_blocks(customer_id, shop_id, coalesce(product_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index if not exists customer_content_blocks_customer_idx
  on public.customer_content_blocks(customer_id, created_at desc);
alter table public.customer_content_blocks enable row level security;
revoke all on public.customer_content_blocks from public, anon, authenticated;
grant select, insert, delete on public.customer_content_blocks to authenticated;
drop policy if exists customer_content_blocks_read_own on public.customer_content_blocks;
create policy customer_content_blocks_read_own on public.customer_content_blocks
  for select to authenticated using (customer_id = public.current_nearshop_user_id());
drop policy if exists customer_content_blocks_insert_own on public.customer_content_blocks;
create policy customer_content_blocks_insert_own on public.customer_content_blocks
  for insert to authenticated with check (
    customer_id = public.current_nearshop_user_id()
    and not public.nearshop_owns_shop(shop_id)
    and exists (select 1 from public.shops s where s.id = shop_id)
    and (product_id is null or exists (select 1 from public.products p where p.id = product_id and p.shop_id = shop_id))
  );
drop policy if exists customer_content_blocks_delete_own on public.customer_content_blocks;
create policy customer_content_blocks_delete_own on public.customer_content_blocks
  for delete to authenticated using (customer_id = public.current_nearshop_user_id());
notify pgrst, 'reload schema';
commit;
