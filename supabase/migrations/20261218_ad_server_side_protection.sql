-- NearShop: account-wide ad frequency + basic invalid-traffic protection.
-- Run after the existing ad, advertiser, platform-settings and user-auth migrations.

create table if not exists public.ad_frequency_events (
  id bigint generated always as identity primary key,
  user_id uuid references public.users(id) on delete set null,
  ad_id uuid not null,
  source text not null check (source in ('app','advertiser','admin_campaign','network')),
  placement text not null,
  event text not null check (event in ('view','click')),
  decision text not null check (decision in ('allowed','blocked')),
  reason text,
  processed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists ad_frequency_events_user_time_idx
  on public.ad_frequency_events(user_id, created_at desc);
create index if not exists ad_frequency_events_ad_time_idx
  on public.ad_frequency_events(ad_id, source, placement, event, created_at desc);
create index if not exists ad_frequency_events_blocked_time_idx
  on public.ad_frequency_events(created_at desc) where decision = 'blocked';

alter table public.ad_frequency_events enable row level security;
revoke all on public.ad_frequency_events from public, anon, authenticated;

insert into public.platform_settings(id, settings, updated_at)
values ('ad_frequency', jsonb_build_object(
  'enabled', true,
  'min_interval_minutes', 30,
  'daily_max', 8,
  'placements', jsonb_build_object(
    'home', true, 'banner', true, 'feed', true, 'deals', true, 'popup', true,
    'search_inline', true, 'product', true, 'out_of_stock', true,
    'price_compare', true, 'order_done', true, 'search', true
  )
), now())
on conflict (id) do nothing;

drop policy if exists "ad frequency settings readable" on public.platform_settings;
create policy "ad frequency settings readable" on public.platform_settings
  for select to anon, authenticated using (id = 'ad_frequency');

-- Extend the existing admin settings RPC to accept the frequency settings row.
create or replace function public.admin_update_platform_setting(p_password text, p_id text, p_settings jsonb)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
declare v_hash text;
begin
  if p_id not in ('features','plans','ad_networks','ad_frequency','advertiser_payment') then
    raise exception 'Unsupported setting id';
  end if;
  if p_settings is null or jsonb_typeof(p_settings) <> 'object' then
    raise exception 'Invalid settings';
  end if;
  if p_id = 'ad_frequency' then
    if coalesce((p_settings->>'min_interval_minutes')::integer, 0) < 0
       or coalesce((p_settings->>'min_interval_minutes')::integer, 0) > 1440
       or coalesce((p_settings->>'daily_max')::integer, 0) < 0
       or coalesce((p_settings->>'daily_max')::integer, 0) > 500
       or jsonb_typeof(p_settings->'placements') is distinct from 'object' then
      raise exception 'Invalid ad frequency settings';
    end if;
  end if;
  if p_id = 'ad_networks' and (
       (p_settings ? 'adsense_client' and coalesce(p_settings->>'adsense_client','') <> '' and (p_settings->>'adsense_client') !~ '^ca-pub-[0-9]{10,20}$')
    or (p_settings ? 'default_slot' and coalesce(p_settings->>'default_slot','') <> '' and (p_settings->>'default_slot') !~ '^[0-9]{6,20}$')) then
    raise exception 'Google ad id format galat hai';
  end if;
  if p_id = 'advertiser_payment' then
    if length(coalesce(p_settings->>'upi_id','')) > 120
       or length(coalesce(p_settings->>'payee_name','')) > 120
       or length(coalesce(p_settings->>'qr_image_url','')) > 1000
       or length(coalesce(p_settings->>'bank_name','')) > 120
       or length(coalesce(p_settings->>'account_name','')) > 120
       or length(coalesce(p_settings->>'account_number','')) > 40
       or length(coalesce(p_settings->>'ifsc','')) > 20
       or length(coalesce(p_settings->>'instructions','')) > 500 then
      raise exception 'Payment setting value is too long';
    end if;
    if coalesce(p_settings->>'qr_image_url','') <> '' and p_settings->>'qr_image_url' !~* '^https://' then
      raise exception 'QR image URL must use HTTPS';
    end if;
  end if;
  select pass_hash into v_hash from public.app_admin where id = 1;
  if v_hash is null or p_password is null or extensions.crypt(p_password, v_hash) <> v_hash then
    perform pg_sleep(1);
    return false;
  end if;
  insert into public.platform_settings(id, settings, updated_at)
  values (p_id, p_settings, now())
  on conflict (id) do update set settings = excluded.settings, updated_at = now();
  return true;
end;
$$;
revoke all on function public.admin_update_platform_setting(text,text,jsonb) from public;
grant execute on function public.admin_update_platform_setting(text,text,jsonb) to anon, authenticated;

-- A single server-side gate is the source of truth for signed-in accounts.
-- It applies a global user limit across all devices and all placements.
create or replace function public.nearshop_ad_frequency_gate(
  p_ad_id uuid,
  p_event text,
  p_placement text,
  p_source text default 'app'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := public.current_nearshop_user_id();
  v_settings jsonb;
  v_enabled boolean := true;
  v_gap integer := 30;
  v_daily_max integer := 8;
  v_allowed boolean := false;
  v_reason text := null;
  v_count integer := 0;
  v_recent integer := 0;
  v_last timestamptz;
  v_live boolean := false;
begin
  if p_event is null or p_source is null or p_event not in ('view','click') or p_source not in ('app','advertiser','admin_campaign','network')
     or (p_source='network' and p_event<>'view') or p_ad_id is null
     or coalesce(length(trim(p_placement)),0) < 2 or length(p_placement) > 50 then
    return jsonb_build_object('allowed',false,'reason','invalid_request');
  end if;
  if v_uid is null then
    return jsonb_build_object('allowed',false,'reason','login_required');
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 0));

  select settings into v_settings from public.platform_settings where id='ad_frequency';
  v_enabled := coalesce((v_settings->>'enabled')::boolean, true);
  v_gap := greatest(0, least(1440, coalesce((v_settings->>'min_interval_minutes')::integer, 30)));
  v_daily_max := greatest(0, least(500, coalesce((v_settings->>'daily_max')::integer, 8)));

  if coalesce((v_settings->'placements'->>p_placement)::boolean, true) is false then
    v_reason := 'placement_disabled';
  end if;

  if p_source = 'app' then
    select exists(select 1 from public.app_ads a where a.id=p_ad_id and a.active
      and a.starts_at<=now() and a.ends_at>now() and p_placement=any(a.placements)) into v_live;
  elsif p_source='advertiser' then
    select exists(
      select 1 from public.advertiser_campaigns c
      join public.advertiser_accounts a on a.id=c.advertiser_id
      where c.id=p_ad_id and c.status='approved' and c.payment_status='paid'
        and c.start_at<=now() and c.end_at>now() and p_placement=any(c.placements)
        and a.status='approved' and a.owner_user_id is distinct from v_uid
        and public.advertiser_campaign_matches_user(c,v_uid)
    ) into v_live;
  elsif p_source='admin_campaign' then
    select exists(select 1 from public.live_admin_campaigns() c where c.id=p_ad_id) into v_live;
  else
    select coalesce((settings->>'enabled')::boolean,false) and coalesce(settings->>'adsense_client','') ~ '^ca-pub-[0-9]{10,20}$'
      into v_live from public.platform_settings where id='ad_networks';
  end if;
  if not v_live and v_reason is null then v_reason := 'ad_not_live'; end if;

  if v_reason is null then
    select count(*) into v_recent from public.ad_frequency_events
      where user_id=v_uid and event=p_event and decision='allowed'
        and created_at>now()-interval '10 minutes';
    if p_event='view' and v_recent>=12 then v_reason := 'rate_limited'; end if;
    if p_event='click' and v_recent>=8 then v_reason := 'rate_limited'; end if;
  end if;

  if v_reason is null and p_event='view' then
    select count(*) into v_count from public.ad_frequency_events
      where user_id=v_uid and event='view' and decision='allowed'
        and created_at>=date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata';
    select max(created_at) into v_last from public.ad_frequency_events
      where user_id=v_uid and event='view' and decision='allowed';

    -- Hard safety ceiling remains active even if the Admin turns frequency limits off.
    if v_count>=60 then v_reason := 'hard_daily_cap';
    elsif v_enabled and v_daily_max>0 and v_count>=v_daily_max then v_reason := 'daily_limit';
    elsif v_enabled and v_gap>0 and v_last is not null and v_last>now()-make_interval(mins=>v_gap) then v_reason := 'minimum_gap';
    elsif exists(select 1 from public.ad_frequency_events e where e.user_id=v_uid
      and e.ad_id=p_ad_id and e.source=p_source and e.placement=p_placement
      and e.event='view' and e.decision='allowed' and e.created_at>now()-interval '30 minutes') then
      v_reason := 'duplicate_view';
    end if;
  elsif v_reason is null and p_event='click' then
    if not exists(select 1 from public.ad_frequency_events e where e.user_id=v_uid
      and e.ad_id=p_ad_id and e.source=p_source and e.placement=p_placement
      and e.event='view' and e.decision='allowed' and e.created_at>now()-interval '30 minutes') then
      v_reason := 'click_without_view';
    elsif exists(select 1 from public.ad_frequency_events e where e.user_id=v_uid
      and e.ad_id=p_ad_id and e.source=p_source and e.placement=p_placement
      and e.event='click' and e.decision='allowed' and e.created_at>now()-interval '1 hour') then
      v_reason := 'duplicate_click';
    end if;
  end if;

  if v_reason is not null then
    -- Bound the number of stored blocked attempts per account/hour to limit log flooding.
    if (select count(*) from public.ad_frequency_events e where e.user_id=v_uid
        and e.decision='blocked' and e.created_at>now()-interval '1 hour') < 20 then
      insert into public.ad_frequency_events(user_id,ad_id,source,placement,event,decision,reason)
      values(v_uid,p_ad_id,p_source,p_placement,p_event,'blocked',v_reason);
    end if;
    return jsonb_build_object('allowed',false,'reason',v_reason);
  end if;

  insert into public.ad_frequency_events(user_id,ad_id,source,placement,event,decision)
  values(v_uid,p_ad_id,p_source,p_placement,p_event,'allowed');

  if p_source='app' then
    update public.app_ads set
      impressions=impressions+case when p_event='view' then 1 else 0 end,
      clicks=clicks+case when p_event='click' then 1 else 0 end
    where id=p_ad_id and active and starts_at<=now() and ends_at>now();
  end if;

  return jsonb_build_object('allowed',true,'reason','approved');
end;
$$;
revoke all on function public.nearshop_ad_frequency_gate(uuid,text,text,text) from public;
grant execute on function public.nearshop_ad_frequency_gate(uuid,text,text,text) to authenticated;

-- Prevent direct unauthenticated/client-side counter inflation on legacy app_ads tracker.
revoke all on function public.ad_track(uuid,text) from public, anon, authenticated;

-- Advertiser billing can only proceed after a fresh server-approved gate event.
create or replace function public.track_advertiser_campaign(p_id uuid,p_event text,p_placement text default 'feed')
returns void language plpgsql security definer set search_path=public as $$
declare c public.advertiser_campaigns; v_cost numeric := 0; v_uid uuid:=public.current_nearshop_user_id(); v_event_id bigint;
begin
  if p_event not in ('view','click') or p_placement not in ('feed','deals','banner','popup','search') or v_uid is null then return; end if;
  select e.id into v_event_id from public.ad_frequency_events e where e.user_id=v_uid and e.ad_id=p_id
    and e.source='advertiser' and e.placement=p_placement and e.event=p_event
    and e.decision='allowed' and e.processed_at is null and e.created_at>now()-interval '2 minutes'
    order by e.created_at desc limit 1 for update skip locked;
  if v_event_id is null then return; end if;
  update public.ad_frequency_events set processed_at=now() where id=v_event_id;
  select * into c from public.advertiser_campaigns where id=p_id for update;
  if not found or c.status<>'approved' or c.payment_status<>'paid' or c.start_at>now() or c.end_at<=now()
     or not (p_placement=any(c.placements))
     or not exists(select 1 from public.advertiser_accounts a where a.id=c.advertiser_id
       and a.status='approved' and a.owner_user_id is distinct from v_uid)
     or not public.advertiser_campaign_matches_user(c,v_uid) then return; end if;
  if exists(select 1 from public.advertiser_campaign_events e where e.campaign_id=p_id and e.user_id=v_uid
      and e.event=p_event and e.created_at>now()-interval '1 day') then return; end if;
  if c.billing_model='cpm' and p_event='view' then v_cost := c.rate/1000.0; end if;
  if c.billing_model='cpc' and p_event='click' then v_cost := c.rate; end if;
  if v_cost > c.budget_remaining then
    update public.advertiser_campaigns set status='expired',updated_at=now() where id=p_id;
    return;
  end if;
  insert into public.advertiser_campaign_events(campaign_id,user_id,event) values(p_id,v_uid,p_event);
  update public.advertiser_campaigns set
    impressions=impressions+case when p_event='view' then 1 else 0 end,
    clicks=clicks+case when p_event='click' then 1 else 0 end,
    spent=spent+v_cost,budget_remaining=greatest(0,budget_remaining-v_cost),
    status=case when budget_remaining-v_cost<=0 then 'expired' else status end,
    updated_at=now()
  where id=p_id;
end $$;
revoke all on function public.track_advertiser_campaign(uuid,text,text) from public;
grant execute on function public.track_advertiser_campaign(uuid,text,text) to authenticated;

-- Admin campaign impressions/clicks also require a fresh gate event.
create or replace function public.track_admin_campaign(p_id uuid, p_event text)
returns void language plpgsql security definer set search_path=public as $$
declare v_uid uuid := public.current_nearshop_user_id(); v_event_id bigint;
begin
  if p_event not in ('view','click') or v_uid is null then return; end if;
  select e.id into v_event_id from public.ad_frequency_events e where e.user_id=v_uid and e.ad_id=p_id
    and e.source='admin_campaign' and e.placement='feed' and e.event=p_event
    and e.decision='allowed' and e.processed_at is null and e.created_at>now()-interval '2 minutes'
    order by e.created_at desc limit 1 for update skip locked;
  if v_event_id is null then return; end if;
  update public.ad_frequency_events set processed_at=now() where id=v_event_id;
  update public.admin_campaigns c
  set impressions=c.impressions+case when p_event='view' then 1 else 0 end,
      clicks=c.clicks+case when p_event='click' then 1 else 0 end
  where c.id=p_id and exists(select 1 from public.live_admin_campaigns() live where live.id=c.id);
end $$;
revoke all on function public.track_admin_campaign(uuid,text) from public, anon;
grant execute on function public.track_admin_campaign(uuid,text) to authenticated;

-- Admin-only aggregate fraud/abuse summary. Does not expose individual customer identities.
create or replace function public.admin_ad_security_summary(p_password text)
returns jsonb language plpgsql security definer set search_path=public as $$
begin
  if not public.nearshop_admin_ok(p_password) then return null; end if;
  return jsonb_build_object(
    'blocked_24h',(select count(*) from public.ad_frequency_events where decision='blocked' and created_at>now()-interval '24 hours'),
    'blocked_7d',(select count(*) from public.ad_frequency_events where decision='blocked' and created_at>now()-interval '7 days'),
    'rate_limited_24h',(select count(*) from public.ad_frequency_events where decision='blocked' and reason in ('rate_limited','hard_daily_cap') and created_at>now()-interval '24 hours'),
    'duplicate_24h',(select count(*) from public.ad_frequency_events where decision='blocked' and reason in ('duplicate_view','duplicate_click') and created_at>now()-interval '24 hours'),
    'click_without_view_24h',(select count(*) from public.ad_frequency_events where decision='blocked' and reason='click_without_view' and created_at>now()-interval '24 hours'),
    'active_accounts_7d',(select count(distinct user_id) from public.ad_frequency_events where decision='allowed' and created_at>now()-interval '7 days')
  );
end $$;
revoke all on function public.admin_ad_security_summary(text) from public;
grant execute on function public.admin_ad_security_summary(text) to anon, authenticated;
