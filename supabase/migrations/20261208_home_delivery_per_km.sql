-- NearShop: Home Delivery settings + per-km optional fee
-- Safe to run even if older migrations already created some columns.
begin;

alter table public.shops
  add column if not exists home_delivery_available boolean not null default false,
  add column if not exists delivery_radius_km numeric,
  add column if not exists delivery_areas text,
  add column if not exists delivery_charge_per_km numeric not null default 0;

alter table public.shops
  alter column delivery_charge_per_km set default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.shops'::regclass
      and conname = 'shops_delivery_charge_per_km_nonnegative'
  ) then
    alter table public.shops
      add constraint shops_delivery_charge_per_km_nonnegative
      check (delivery_charge_per_km >= 0);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.shops'::regclass
      and conname = 'shops_delivery_radius_km_nonnegative'
  ) then
    alter table public.shops
      add constraint shops_delivery_radius_km_nonnegative
      check (delivery_radius_km is null or delivery_radius_km >= 0);
  end if;
end $$;

-- Ask PostgREST/Supabase to refresh its table schema cache.
notify pgrst, 'reload schema';
commit;
