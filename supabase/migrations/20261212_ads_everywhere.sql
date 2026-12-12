-- Ads everywhere: Sponsored shops (keyword search ads), any placement name, Google ads config.
-- Run once in Supabase SQL Editor AFTER 20261116_admin_ads.sql. Safe to re-run.

-- 1) app_ads: relax old limits (kind / placements / link) and add shop + keywords
do $$ declare c record; begin
  for c in select conname from pg_constraint where conrelid = 'public.app_ads'::regclass and contype = 'c'
    and (pg_get_constraintdef(oid) ilike '%placements%' or pg_get_constraintdef(oid) ilike '%kind%' or pg_get_constraintdef(oid) ilike '%link_url%')
  loop execute format('alter table public.app_ads drop constraint %I', c.conname); end loop;
end $$;
alter table public.app_ads alter column link_url drop not null;
alter table public.app_ads add column if not exists shop_id uuid references public.shops(id) on delete cascade;
alter table public.app_ads add column if not exists keywords text[] not null default '{}';
alter table public.app_ads add column if not exists priority integer not null default 0;
alter table public.app_ads drop constraint if exists app_ads_kind_chk;
alter table public.app_ads drop constraint if exists app_ads_link_chk;
alter table public.app_ads drop constraint if exists app_ads_placements_chk;
alter table public.app_ads drop constraint if exists app_ads_keywords_chk;
alter table public.app_ads add constraint app_ads_kind_chk check (kind in ('app_promo','affiliate','sponsored_shop'));
alter table public.app_ads add constraint app_ads_link_chk check ((kind = 'sponsored_shop' and shop_id is not null) or coalesce(link_url ~* '^https://', false));
alter table public.app_ads add constraint app_ads_placements_chk check (cardinality(placements) <= 20 and array_to_string(placements, ',') ~ '^[a-z0-9_]+(,[a-z0-9_]+)*$');
alter table public.app_ads add constraint app_ads_keywords_chk check (cardinality(keywords) <= 30);
create index if not exists app_ads_shop_idx on public.app_ads(shop_id) where shop_id is not null;

-- 2) admin_save_ad: now handles sponsored shops, keywords, priority and free placement names
create or replace function public.admin_save_ad(p_password text, p_ad jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid := nullif(p_ad->>'id', '')::uuid;
        v_kw text[] := coalesce(array(select lower(left(trim(k), 40)) from jsonb_array_elements_text(coalesce(p_ad->'keywords','[]'::jsonb)) k where length(trim(k)) >= 2 limit 30), '{}');
begin
  if not public.nearshop_admin_ok(p_password) then return null; end if;
  if v_id is null then
    insert into public.app_ads(kind, title, body, image_url, link_url, button_text, placements, starts_at, ends_at, active, shop_id, keywords, priority)
    values (coalesce(p_ad->>'kind','affiliate'), p_ad->>'title', nullif(p_ad->>'body',''), nullif(p_ad->>'image_url',''), nullif(p_ad->>'link_url',''),
            coalesce(nullif(p_ad->>'button_text',''),'Dekhein'),
            coalesce(array(select jsonb_array_elements_text(p_ad->'placements')), '{home}'),
            coalesce((p_ad->>'starts_at')::timestamptz, now()), (p_ad->>'ends_at')::timestamptz, coalesce((p_ad->>'active')::boolean, true),
            nullif(p_ad->>'shop_id','')::uuid, v_kw, coalesce((p_ad->>'priority')::int, 0))
    returning id into v_id;
  else
    update public.app_ads set
      kind = coalesce(p_ad->>'kind', kind), title = coalesce(p_ad->>'title', title),
      body = case when p_ad ? 'body' then nullif(p_ad->>'body','') else body end,
      image_url = case when p_ad ? 'image_url' then nullif(p_ad->>'image_url','') else image_url end,
      link_url = case when p_ad ? 'link_url' then nullif(p_ad->>'link_url','') else link_url end,
      button_text = coalesce(nullif(p_ad->>'button_text',''), button_text),
      placements = case when p_ad ? 'placements' then array(select jsonb_array_elements_text(p_ad->'placements')) else placements end,
      starts_at = coalesce((p_ad->>'starts_at')::timestamptz, starts_at), ends_at = coalesce((p_ad->>'ends_at')::timestamptz, ends_at),
      active = coalesce((p_ad->>'active')::boolean, active),
      shop_id = case when p_ad ? 'shop_id' then nullif(p_ad->>'shop_id','')::uuid else shop_id end,
      keywords = case when p_ad ? 'keywords' then v_kw else keywords end,
      priority = coalesce((p_ad->>'priority')::int, priority)
    where id = v_id;
  end if;
  return v_id;
end $$;
revoke all on function public.admin_save_ad(text, jsonb) from public;
grant execute on function public.admin_save_ad(text, jsonb) to anon, authenticated;

-- 3) Google ads settings (ad_networks) — public read (client id is public anyway), write only via admin password
drop policy if exists "platform pricing readable" on public.platform_settings;
create policy "platform pricing readable" on public.platform_settings
  for select to anon, authenticated using (id in ('pricing','features','plans','ad_networks'));
create or replace function public.admin_update_platform_setting(p_password text, p_id text, p_settings jsonb)
returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare v_hash text;
begin
  if p_id not in ('features','plans','ad_networks') then raise exception 'Unsupported setting id'; end if;
  if p_settings is null or jsonb_typeof(p_settings) <> 'object' then raise exception 'Invalid settings'; end if;
  if p_id = 'ad_networks' and (
       (p_settings ? 'adsense_client' and coalesce(p_settings->>'adsense_client','') <> '' and (p_settings->>'adsense_client') !~ '^ca-pub-[0-9]{10,20}$')
    or (p_settings ? 'default_slot' and coalesce(p_settings->>'default_slot','') <> '' and (p_settings->>'default_slot') !~ '^[0-9]{6,20}$')) then
    raise exception 'Google ad id format galat hai';
  end if;
  select pass_hash into v_hash from public.app_admin where id = 1;
  if v_hash is null or p_password is null or extensions.crypt(p_password, v_hash) <> v_hash then
    perform pg_sleep(1); return false;
  end if;
  insert into public.platform_settings(id, settings, updated_at) values (p_id, p_settings, now())
  on conflict (id) do update set settings = excluded.settings, updated_at = now();
  return true;
end $$;
revoke all on function public.admin_update_platform_setting(text,text,jsonb) from public;
grant execute on function public.admin_update_platform_setting(text,text,jsonb) to anon, authenticated;
