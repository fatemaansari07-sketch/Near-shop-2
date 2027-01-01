-- Need It: a shop may answer a request only if it is open, same category and same city.
-- (Bid offers already had this check in 20261222.)
drop policy if exists need_responses_shop_insert on public.need_responses;
create policy need_responses_shop_insert on public.need_responses for insert to authenticated
with check (
  public.nearshop_owns_shop(shop_id)
  and exists (
    select 1
    from public.need_requests r
    join public.shops s on s.id = need_responses.shop_id
    where r.id = need_responses.request_id
      and r.status in ('open','claimed','coming')
      and r.category = s.category
      and r.city is not null and s.city is not null
      and lower(trim(r.city)) = lower(trim(s.city))
  )
);
