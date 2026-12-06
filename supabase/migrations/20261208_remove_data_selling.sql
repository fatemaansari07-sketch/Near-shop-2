-- DPDP: data-selling / enterprise data-licence feature poora hata diya.
-- 1) Admin dashboard snapshot ab data_licenses nahi padhta
create or replace function public.admin_get_dashboard(p_password text)
returns jsonb language plpgsql security definer set search_path=public, extensions as $$
declare v_hash text;
begin
  select pass_hash into v_hash from public.app_admin where id=1;
  if v_hash is null or p_password is null or extensions.crypt(p_password,v_hash) <> v_hash then
    perform pg_sleep(1); return null;
  end if;
  return jsonb_build_object(
    'shops', coalesce((select jsonb_agg(to_jsonb(s)) from public.shops s), '[]'::jsonb),
    'products', coalesce((select jsonb_agg(to_jsonb(p)) from public.products p), '[]'::jsonb),
    'reviews', coalesce((select jsonb_agg(to_jsonb(r)) from public.reviews r), '[]'::jsonb),
    'users', coalesce((select jsonb_agg(to_jsonb(u)) from public.users u), '[]'::jsonb),
    'sales_log', coalesce((select jsonb_agg(to_jsonb(s)) from public.sales_log s), '[]'::jsonb),
    'bids', coalesce((select jsonb_agg(to_jsonb(b)) from public.bids b), '[]'::jsonb),
    'bid_offers', coalesce((select jsonb_agg(to_jsonb(o)) from public.bid_offers o), '[]'::jsonb),
    'blocked_entities', coalesce((select jsonb_agg(to_jsonb(x)) from public.blocked_entities x), '[]'::jsonb),
    'emergency_services', coalesce((select jsonb_agg(to_jsonb(e)) from public.emergency_services e), '[]'::jsonb)
  );
end $$;
-- 2) Licence functions hatao
drop function if exists public.admin_create_license(text,text,text,text,text);
drop function if exists public.admin_toggle_license(text,uuid,boolean);
drop function if exists public.redeem_data_license(text);
-- 3) Licence table (saare access codes) hamesha ke liye delete
drop table if exists public.data_licenses cascade;
