-- Local Business part 4: customer reports (fake listing / wrong price / spam), admin review + hide, spam limits, indexes.
-- Needs: nearshop_admin_ok() (20261116_admin_ads.sql) and the earlier Local Business migrations.

-- 1) Reports ---------------------------------------------------------------------------------------
create table if not exists public.local_business_reports (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  reporter_id uuid not null references public.users(id) on delete cascade,
  reason text not null check (reason in ('fake_listing','wrong_price','spam','abusive','closed','other')),
  note text check (note is null or char_length(note) <= 300),
  status text not null default 'open' check (status in ('open','resolved','dismissed')),
  admin_note text,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
-- same person cannot report the same thing twice while it is open
create unique index if not exists local_business_reports_one_open
  on public.local_business_reports(reporter_id, shop_id, coalesce(product_id, '00000000-0000-0000-0000-000000000000'::uuid), reason) where status = 'open';
create index if not exists local_business_reports_status_idx on public.local_business_reports(status, created_at desc);
create index if not exists local_business_reports_shop_idx on public.local_business_reports(shop_id, status);
create index if not exists local_business_reports_reporter_idx on public.local_business_reports(reporter_id, created_at desc);

alter table public.local_business_reports enable row level security;
revoke all on public.local_business_reports from public, anon, authenticated;
grant select, insert on public.local_business_reports to authenticated;
drop policy if exists local_business_reports_own_read on public.local_business_reports;
create policy local_business_reports_own_read on public.local_business_reports for select to authenticated using (reporter_id = public.current_nearshop_user_id());
drop policy if exists local_business_reports_insert on public.local_business_reports;
create policy local_business_reports_insert on public.local_business_reports for insert to authenticated
with check (
  reporter_id = public.current_nearshop_user_id() and status = 'open' and admin_note is null and resolved_at is null
  and not public.nearshop_owns_shop(shop_id)
  and exists (select 1 from public.shops s where s.id = local_business_reports.shop_id and s.category = 'Local Business')
);

create or replace function public.lb_report_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.product_id is not null and not exists (select 1 from public.products p where p.id = new.product_id and p.shop_id = new.shop_id) then
    raise exception 'Ye item is dukaan ka nahi hai.'; end if;
  if (select count(*) from public.local_business_reports r where r.reporter_id = new.reporter_id and r.created_at > now() - interval '24 hours') >= 10 then
    raise exception 'Aaj ki report limit poori ho gayi. Kal dobara try karein.'; end if;
  new.note := nullif(btrim(coalesce(new.note, '')), '');
  return new;
end $$;
drop trigger if exists lb_report_before_insert on public.local_business_reports;
create trigger lb_report_before_insert before insert on public.local_business_reports for each row execute function public.lb_report_before_insert();

-- 2) Admin-hidden products: owner cannot un-hide them ---------------------------------------------------
alter table public.products add column if not exists admin_hidden_at timestamptz;
create or replace function public.lb_product_admin_hold()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.admin_hidden_at is not null and coalesce(current_setting('app.lb_admin', true), '') <> '1' and auth.uid() is not null then
    new.admin_hidden_at := old.admin_hidden_at; new.archived_at := coalesce(old.archived_at, now());
  end if;
  return new;
end $$;
drop trigger if exists lb_product_admin_hold on public.products;
create trigger lb_product_admin_hold before update on public.products for each row execute function public.lb_product_admin_hold();

-- 3) Spam limits for Local Business menus ---------------------------------------------------------------------
create or replace function public.lb_product_spam_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.shops s where s.id = new.shop_id and s.category = 'Local Business') then return new; end if;
  if char_length(coalesce(new.name, '')) > 100 then raise exception 'Item ka naam 100 akshar se chhota rakhein.'; end if;
  if (select count(*) from public.products p where p.shop_id = new.shop_id and p.archived_at is null) >= 400 then raise exception 'Menu me 400 se zyada active item nahi ho sakte.'; end if;
  if (select count(*) from public.products p where p.shop_id = new.shop_id and p.created_at > now() - interval '1 hour') >= 80 then raise exception 'Ek ghante me bahut zyada items — thodi der baad try karein.'; end if;
  return new;
end $$;
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='products' and column_name='created_at') then
    drop trigger if exists lb_product_spam_guard on public.products;
    create trigger lb_product_spam_guard before insert on public.products for each row execute function public.lb_product_spam_guard();
  end if;
end $$;

-- Feed: Local Business shops max 20 posts / 24h unless Feed Pro
create or replace function public.lb_feed_spam_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_owner uuid; v_pro boolean := false;
begin
  select s.owner_id into v_owner from public.shops s where s.id = new.shop_id and s.category = 'Local Business';
  if v_owner is null then return new; end if;
  if to_regprocedure('public.nearshop_feed_pro(uuid)') is not null then execute 'select public.nearshop_feed_pro($1)' into v_pro using v_owner; end if;
  if coalesce(v_pro, false) then return new; end if;
  if (select count(*) from public.feed_posts f where f.shop_id = new.shop_id and f.created_at > now() - interval '24 hours') >= 20 then
    raise exception 'Aaj ke liye feed post limit (20) poori ho gayi.'; end if;
  return new;
end $$;
do $$ begin
  if to_regclass('public.feed_posts') is not null then
    drop trigger if exists lb_feed_spam_guard on public.feed_posts;
    create trigger lb_feed_spam_guard before insert on public.feed_posts for each row execute function public.lb_feed_spam_guard();
  end if;
end $$;

-- 4) Admin RPCs (password verified, like the other admin_ functions) ---------------------------------------------
create or replace function public.admin_lb_reports(p_password text, p_status text default 'open')
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.nearshop_admin_ok(p_password) then return null; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
    select r.id, r.shop_id, s.name as shop_name, s.phone as shop_phone, coalesce(s.is_blocked, false) as shop_blocked,
           r.product_id, p.name as product_name, (p.archived_at is not null) as product_hidden,
           r.reason, r.note, r.status, r.admin_note, r.created_at, u.name as reporter_name,
           (select count(distinct r2.reporter_id) from public.local_business_reports r2 where r2.shop_id = r.shop_id and r2.status = 'open') as shop_open_reporters
    from public.local_business_reports r
    join public.shops s on s.id = r.shop_id
    left join public.products p on p.id = r.product_id
    left join public.users u on u.id = r.reporter_id
    where p_status = 'all' or r.status = p_status
    order by r.created_at desc limit 200) x), '[]'::jsonb);
end $$;

create or replace function public.admin_lb_resolve_report(p_password text, p_id uuid, p_status text, p_note text default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare r public.local_business_reports%rowtype;
begin
  if not public.nearshop_admin_ok(p_password) then return false; end if;
  if p_status not in ('resolved','dismissed') then return false; end if;
  select * into r from public.local_business_reports where id = p_id; if not found then return false; end if;
  update public.local_business_reports set status = p_status, admin_note = nullif(btrim(coalesce(p_note, '')), ''), resolved_at = now()
   where status = 'open' and (id = p_id or (shop_id = r.shop_id and reason = r.reason and coalesce(product_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(r.product_id, '00000000-0000-0000-0000-000000000000'::uuid)));
  return true;
end $$;

create or replace function public.admin_lb_hide_product(p_password text, p_product uuid, p_hidden boolean)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not public.nearshop_admin_ok(p_password) then return false; end if;
  perform set_config('app.lb_admin', '1', true);
  update public.products set admin_hidden_at = case when p_hidden then now() else null end, archived_at = case when p_hidden then coalesce(archived_at, now()) else null end where id = p_product;
  perform set_config('app.lb_admin', '', true);
  return found;
end $$;
revoke all on function public.admin_lb_reports(text, text), public.admin_lb_resolve_report(text, uuid, text, text), public.admin_lb_hide_product(text, uuid, boolean) from public;
grant execute on function public.admin_lb_reports(text, text), public.admin_lb_resolve_report(text, uuid, text, text), public.admin_lb_hide_product(text, uuid, boolean) to anon, authenticated;

-- 5) Indexes for the hot paths (restock trigger, open-request caps, notification feed) ----------------------------
create index if not exists local_business_requests_product_open_idx on public.local_business_interest_requests(product_id, status);
create index if not exists local_business_requests_customer_status_idx on public.local_business_interest_requests(customer_id, status);
notify pgrst, 'reload schema';
