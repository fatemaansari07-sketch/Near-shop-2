-- Need It / Bid city routing. New Bid requests store their city so every matching
-- category shop in that city can receive the request (no fixed shop-count limit).
-- Existing rows with unknown city remain unchanged; do not guess a city from area.
alter table public.bids add column if not exists city text;
create index if not exists bids_city_category_status_idx
  on public.bids (city, category, status, created_at desc);

create index if not exists need_requests_city_category_status_idx
  on public.need_requests (city, category, status, created_at desc);

-- Let matching same-city shop owners read open Bid rows before sending an offer.
-- Without this, the previous RLS helper only exposed bids to their customer or
-- shops that had already submitted an offer (a circular discovery problem).
create or replace function public.nearshop_can_see_bid(p_bid_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.bids b
    where b.id = p_bid_id and b.customer_id = public.current_nearshop_user_id()
  ) or exists (
    select 1
    from public.bids b
    join public.shops s on s.owner_id = public.current_nearshop_user_id()
      and s.category = b.category
      and b.city is not null and s.city is not null
      and lower(trim(s.city)) = lower(trim(b.city))
    where b.id = p_bid_id
  ) or exists (
    select 1 from public.bid_offers o
    where o.bid_id = p_bid_id and public.nearshop_owns_shop(o.shop_id)
  );
$$;

-- Need It requests are visible to their customer and matching same-city shop owners.
drop policy if exists need_requests_read on public.need_requests;
create policy need_requests_read on public.need_requests for select to authenticated
using (
  customer_id = public.current_nearshop_user_id()
  or (
    status in ('open','claimed','coming')
    and exists (
      select 1 from public.shops s
      where s.owner_id = public.current_nearshop_user_id()
        and s.category = need_requests.category
        and s.city is not null and need_requests.city is not null
        and lower(trim(s.city)) = lower(trim(need_requests.city))
    )
  )
);

-- A shop may only submit a Bid offer for a request in its own category and city.
drop policy if exists bid_offers_shop_insert on public.bid_offers;
create policy bid_offers_shop_insert on public.bid_offers for insert to authenticated
with check (
  public.nearshop_owns_shop(shop_id)
  and exists (
    select 1 from public.bids b
    join public.shops s on s.id = bid_offers.shop_id
    where b.id = bid_offers.bid_id
      and b.status = 'open'
      and b.city is not null and s.city is not null
      and lower(trim(b.city)) = lower(trim(s.city))
      and b.category = s.category
  )
);
