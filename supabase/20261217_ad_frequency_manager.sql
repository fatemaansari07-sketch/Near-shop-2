-- Advertisement Frequency Manager settings.
-- Safe to apply after the existing 20261212_ads_everywhere.sql migration.

drop policy if exists "ad frequency settings readable" on public.platform_settings;
create policy "ad frequency settings readable"
  on public.platform_settings
  for select to anon, authenticated
  using (id = 'ad_frequency');

create or replace function public.admin_update_platform_setting(p_password text, p_id text, p_settings jsonb)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
declare v_hash text;
begin
  if p_id not in ('features','plans','ad_networks','ad_frequency') then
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
