-- Need It: shop apna product (naam/price/photo) customer ko bhej sake.
alter table public.need_responses add column if not exists product_id text;
alter table public.need_responses add column if not exists product_name text;
alter table public.need_responses add column if not exists product_price numeric;
alter table public.need_responses add column if not exists product_image text;
