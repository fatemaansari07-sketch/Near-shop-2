-- Push alerts: Bid / Need It / Search demand (shopkeeper) + Price-drop & Deal (customer), sab on/off ke saath.
create table if not exists public.alert_prefs (
  user_id uuid primary key references public.users(id) on delete cascade,
  bids boolean not null default true,
  need boolean not null default true,
  searches boolean not null default true,
  deals boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.alert_prefs enable row level security;
drop policy if exists alert_prefs_own on public.alert_prefs;
create policy alert_prefs_own on public.alert_prefs for all to authenticated
  using (user_id = public.current_nearshop_user_id()) with check (user_id = public.current_nearshop_user_id());

create table if not exists public.price_watch (
  user_id uuid not null references public.users(id) on delete cascade,
  product_id text not null,
  price numeric,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);
alter table public.price_watch enable row level security;
drop policy if exists price_watch_own on public.price_watch;
create policy price_watch_own on public.price_watch for all to authenticated
  using (user_id = public.current_nearshop_user_id()) with check (user_id = public.current_nearshop_user_id());

create table if not exists public.search_alert_log (
  shop_id uuid not null, term text not null, sent_at timestamptz not null default now()
);
create index if not exists search_alert_log_idx on public.search_alert_log(shop_id, term, sent_at desc);
alter table public.search_alert_log enable row level security; -- sirf service role

create or replace function public.alert_push_authorize(p_kind text, p_ref text, p_term text default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare me uuid := public.current_nearshop_user_id();
begin
  if me is null then return false; end if;
  if p_kind = 'bid' then return exists (select 1 from public.bids where id::text = p_ref and customer_id = me and created_at > now() - interval '10 minutes');
  elsif p_kind = 'need' then return exists (select 1 from public.need_requests where id::text = p_ref and customer_id = me and created_at > now() - interval '10 minutes');
  elsif p_kind = 'search' then return length(coalesce(trim(p_term),'')) between 3 and 60;
  elsif p_kind = 'deal' then return exists (select 1 from public.products p join public.shops s on s.id = p.shop_id where p.id::text = p_ref and s.owner_id = me);
  end if;
  return false;
end $$;

create or replace function public.alert_push_targets(p_kind text, p_ref text, p_term text default null, p_caller uuid default null)
returns table(token text, title text, body text)
language plpgsql security definer set search_path = public as $$
declare b record; n record; pr record; v_term text := lower(trim(coalesce(p_term,'')));
begin
  if p_kind = 'bid' then
    select * into b from public.bids where id::text = p_ref;
    if not found then return; end if;
    return query
      select distinct d.token, ('Naya Bid: ' || b.item)::text, ('Budget ₹' || b.budget || ' · ' || coalesce(b.area, b.city, ''))::text
      from public.shops s
      join public.user_devices d on d.user_id = s.owner_id and d.revoked_at is null
      left join public.alert_prefs ap on ap.user_id = s.owner_id
      where s.category = b.category and s.owner_id <> b.customer_id and coalesce(ap.bids, true)
        and lower(trim(split_part(s.city, ',', 1))) = lower(trim(split_part(b.city, ',', 1)))
        and (b.category <> 'Local Business' or exists (
          select 1 from unnest(string_to_array(lower(b.item), ' ')) w
          where length(w) > 2 and lower(s.name || ' ' || coalesce(s.business_type, '')) like '%' || w || '%'));
  elsif p_kind = 'need' then
    select * into n from public.need_requests where id::text = p_ref;
    if not found then return; end if;
    return query
      select distinct d.token, ('Customer ko chahiye: ' || n.title)::text, 'Aapke paas hai? Need It me dekhein.'::text
      from public.shops s
      join public.user_devices d on d.user_id = s.owner_id and d.revoked_at is null
      left join public.alert_prefs ap on ap.user_id = s.owner_id
      where s.category = n.category and s.owner_id <> n.customer_id and coalesce(ap.need, true)
        and lower(trim(split_part(s.city, ',', 1))) = lower(trim(split_part(n.city, ',', 1)))
        and (n.category <> 'Local Business' or exists (
          select 1 from unnest(string_to_array(lower(n.title), ' ')) w
          where length(w) > 2 and lower(s.name || ' ' || coalesce(s.business_type, '')) like '%' || w || '%'));
  elsif p_kind = 'search' then
    if length(v_term) < 3 then return; end if;
    return query
      with cand as (
        select s.id as shop_id, s.owner_id from public.shops s
        where s.owner_id is not null and s.owner_id is distinct from p_caller
          and (lower(s.name || ' ' || coalesce(s.business_type, '')) like '%' || v_term || '%'
            or exists (select 1 from public.products p where p.shop_id = s.id and p.archived_at is null and lower(p.name) like '%' || v_term || '%'))
      ), fresh as (
        select c.* from cand c
        where not exists (select 1 from public.search_alert_log l where l.shop_id = c.shop_id and l.term = v_term and l.sent_at > now() - interval '6 hours')
      ), logged as (
        insert into public.search_alert_log(shop_id, term) select shop_id, v_term from fresh returning shop_id
      )
      select distinct d.token, ('Kisi ne "' || v_term || '" dhundha 🔍')::text, 'Aapki dukaan me ye hai to dikhne ke liye stock/photo add karein.'::text
      from fresh f
      join public.user_devices d on d.user_id = f.owner_id and d.revoked_at is null
      left join public.alert_prefs ap on ap.user_id = f.owner_id
      where coalesce(ap.searches, true);
  elsif p_kind = 'deal' then
    select p.name, coalesce(nullif(p.promotion->>'newPrice','')::numeric, p.price) as price, nullif(p.promotion->>'discount','')::numeric as disc, p.shop_id, s.name as shop_name into pr from public.products p join public.shops s on s.id = p.shop_id where p.id::text = p_ref;
    if not found then return; end if;
    return query
      select distinct d.token, ('Deal / price kam 🔥 ' || pr.name)::text, (pr.shop_name || ' · ab ₹' || pr.price || case when coalesce(pr.disc,0) > 0 then ' (' || pr.disc || '% off)' else '' end)::text
      from public.user_devices d
      left join public.alert_prefs ap on ap.user_id = d.user_id
      where d.revoked_at is null and coalesce(ap.deals, true) and d.user_id is distinct from p_caller
        and (d.user_id in (select w.user_id from public.price_watch w where w.product_id = p_ref)
          or d.user_id in (select f.user_id from public.feed_follows f where f.shop_id = pr.shop_id));
  end if;
end $$;

create or replace function public.alert_push_dead(p_dead text[]) returns void
language sql security definer set search_path = public as $$
  update public.user_devices set revoked_at = now() where token = any(p_dead);
$$;

grant execute on function public.alert_push_authorize(text,text,text) to authenticated;
grant execute on function public.alert_push_targets(text,text,text,uuid), public.alert_push_dead(text[]) to service_role;
revoke execute on function public.alert_push_targets(text,text,text,uuid), public.alert_push_dead(text[]) from public, anon, authenticated;

-- Toggle + watch RPCs
create or replace function public.toggle_price_watch(p_product text, p_price numeric default null) returns boolean
language plpgsql security definer set search_path = public as $$
declare me uuid := public.current_nearshop_user_id();
begin
  if me is null then return false; end if;
  if exists (select 1 from public.price_watch where user_id = me and product_id = p_product) then
    delete from public.price_watch where user_id = me and product_id = p_product; return false;
  end if;
  insert into public.price_watch(user_id, product_id, price) values (me, p_product, p_price); return true;
end $$;
grant execute on function public.toggle_price_watch(text,numeric) to authenticated;
