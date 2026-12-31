-- Fix: ads/campaigns never showed because ONE global 30-minute gap blocked every placement after the first view.
-- Now: gap is per placement, admin announcements are exempt from ad limits, defaults 10 min / 30 per day.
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
  v_gap integer := 10;
  v_daily_max integer := 30;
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
  v_gap := greatest(0, least(1440, coalesce((v_settings->>'min_interval_minutes')::integer, 10)));
  v_daily_max := greatest(0, least(500, coalesce((v_settings->>'daily_max')::integer, 30)));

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

  if v_reason is null and p_source<>'admin_campaign' then
    select count(*) into v_recent from public.ad_frequency_events
      where user_id=v_uid and event=p_event and decision='allowed' and source<>'admin_campaign'
        and created_at>now()-interval '10 minutes';
    if p_event='view' and v_recent>=12 then v_reason := 'rate_limited'; end if;
    if p_event='click' and v_recent>=8 then v_reason := 'rate_limited'; end if;
  end if;

  if v_reason is null and p_event='view' and p_source<>'admin_campaign' then
    select count(*) into v_count from public.ad_frequency_events
      where user_id=v_uid and event='view' and decision='allowed' and source<>'admin_campaign'
        and created_at>=date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata';
    select max(created_at) into v_last from public.ad_frequency_events
      where user_id=v_uid and event='view' and decision='allowed' and source<>'admin_campaign' and placement=p_placement;

    -- Gap is now per placement (home banner does not block the feed ad). Hard safety ceiling remains active even if the Admin turns frequency limits off.
    if v_count>=60 then v_reason := 'hard_daily_cap';
    elsif v_enabled and v_daily_max>0 and v_count>=v_daily_max then v_reason := 'daily_limit';
    elsif v_enabled and v_gap>0 and v_last is not null and v_last>now()-make_interval(mins=>v_gap) then v_reason := 'minimum_gap';
    elsif exists(select 1 from public.ad_frequency_events e where e.user_id=v_uid
      and e.ad_id=p_ad_id and e.source=p_source and e.placement=p_placement
      and e.event='view' and e.decision='allowed' and e.created_at>now()-interval '30 minutes') then
      v_reason := 'duplicate_view';
    end if;
  elsif v_reason is null and p_event='click' and p_source<>'admin_campaign' then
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

-- Move old defaults (30 min / 8 per day) to the new defaults. Custom values are kept.
update public.platform_settings
set settings = settings || jsonb_build_object('min_interval_minutes',10,'daily_max',30)
where id='ad_frequency'
  and coalesce((settings->>'min_interval_minutes')::int,30)=30
  and coalesce((settings->>'daily_max')::int,8)=8;

-- Clear old blocked log so the Admin counters start fresh.
delete from public.ad_frequency_events where decision='blocked';
