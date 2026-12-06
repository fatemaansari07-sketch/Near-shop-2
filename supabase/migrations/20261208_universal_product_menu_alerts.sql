-- Universal Product Menu & Alerts: enable existing Local Business menu/Notify Me engine for every shop category.
-- Apply AFTER 20261207_reports_spam_all_shops.sql. Safe to re-run.

-- Customers may request restock for any active product in a non-blocked shop.
drop policy if exists local_business_customer_request_insert on public.local_business_interest_requests;
create policy local_business_customer_request_insert on public.local_business_interest_requests
for insert to authenticated
with check (
  customer_id = public.current_nearshop_user_id()
  and status = 'requested'
  and exists (
    select 1 from public.products p
    join public.shops s on s.id = p.shop_id
    where p.id = local_business_interest_requests.product_id
      and p.shop_id = local_business_interest_requests.shop_id
      and p.archived_at is null
      and coalesce(s.is_blocked, false) = false
  )
);

-- Validate both standard stock products and named variants before accepting Notify Me.
create or replace function public.lb_request_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_cd jsonb; v_stock numeric; v_vars jsonb; v_var jsonb;
begin
  select p.category_data, p.stock into v_cd, v_stock
  from public.products p
  where p.id = new.product_id and p.shop_id = new.shop_id and p.archived_at is null;
  if not found then raise exception 'Ye item ab menu me nahi hai.'; end if;
  v_vars := v_cd->'localBusiness'->'variants';
  if jsonb_typeof(v_vars) = 'array' and jsonb_array_length(v_vars) > 0 then
    select v into v_var from jsonb_array_elements(v_vars) v
    where v->>'id' = new.variant_key limit 1;
    if v_var is null then raise exception 'Ye option menu me nahi hai.'; end if;
    if coalesce((v_var->>'available')::boolean, false) is not true
       or (new.variant_key = 'default' and coalesce(v_stock, 0) <= 0) then
      raise exception 'Ye option abhi unavailable hai.';
    end if;
  else
    if new.variant_key <> 'default' then raise exception 'Ye option menu me nahi hai.'; end if;
    if coalesce(v_stock, 0) > 0 then raise exception 'Ye item abhi available hai — request ki zaroorat nahi.'; end if;
  end if;
  if exists (
    select 1 from public.local_business_interest_requests r
    where r.customer_id = new.customer_id and r.product_id = new.product_id
      and r.variant_key = new.variant_key and r.status = 'unavailable'
      and r.updated_at > now() - interval '24 hours'
  ) then raise exception 'Dukaan ne abhi mana kiya hai. 24 ghante baad dobara request bhejein.'; end if;
  if exists (
    select 1 from public.local_business_interest_requests r
    where r.customer_id = new.customer_id and r.product_id = new.product_id
      and r.variant_key = new.variant_key and r.status = 'cancelled'
      and r.updated_at > now() - interval '10 minutes'
  ) then raise exception 'Abhi cancel ki thi — 10 minute baad dobara try karein.'; end if;
  if (select count(*) from public.local_business_interest_requests r
      where r.customer_id = new.customer_id and r.shop_id = new.shop_id and r.status = 'requested') >= 15 then
    raise exception 'Is dukaan par aapki 15 open requests hain. Pehle purani cancel karein.';
  end if;
  if (select count(*) from public.local_business_interest_requests r
      where r.customer_id = new.customer_id and r.status = 'requested') >= 40 then
    raise exception 'Aapki bahut saari open requests hain. Pehle kuch cancel karein.';
  end if;
  return new;
end $$;

-- Restock alerts: named variants use their own availability; default stock products also require stock > 0.
create or replace function public.lb_product_restock()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_vars jsonb := new.category_data->'localBusiness'->'variants';
begin
  perform set_config('app.lb_system', '1', true);
  if jsonb_typeof(v_vars) = 'array' and jsonb_array_length(v_vars) > 0 then
    update public.local_business_interest_requests r
    set status = 'available', updated_at = now()
    where r.product_id = new.id and r.status = 'requested'
      and exists (
        select 1 from jsonb_array_elements(v_vars) v
        where v->>'id' = r.variant_key
          and coalesce((v->>'available')::boolean, false)
          and (r.variant_key <> 'default' or coalesce(new.stock, 0) > 0)
      );
  elsif coalesce(new.stock, 0) > 0 then
    update public.local_business_interest_requests r
    set status = 'available', updated_at = now()
    where r.product_id = new.id and r.status = 'requested' and r.variant_key = 'default';
  end if;
  perform set_config('app.lb_system', '', true);
  return new;
end $$;
drop trigger if exists lb_product_restock on public.products;
create trigger lb_product_restock after update of category_data, stock on public.products
for each row execute function public.lb_product_restock();

-- One atomic bulk call for up to 200 products. Existing stock quantity is preserved when marking unavailable.
create or replace function public.lb_bulk_update(
  p_shop uuid, p_products uuid[], p_available boolean default null,
  p_special boolean default null, p_special_on text default null
)
returns integer language plpgsql security definer set search_path = public as $$
declare r record; lb jsonb; vars jsonb; n integer := 0;
begin
  if auth.uid() is null or not public.nearshop_owns_shop(p_shop) then
    raise exception 'Permission nahi hai.';
  end if;
  if p_products is null or coalesce(array_length(p_products, 1), 0) = 0 then return 0; end if;
  if array_length(p_products, 1) > 200 then raise exception 'Ek baar me 200 se zyada items nahi.'; end if;
  if p_available is null and p_special is null then raise exception 'Kuch badalna to batao.'; end if;

  for r in
    select p.id, p.category_data, p.price, p.stock
    from public.products p
    where p.id = any(p_products) and p.shop_id = p_shop and p.archived_at is null
  loop
    lb := coalesce(r.category_data->'localBusiness', '{}'::jsonb);
    if p_available is not null then
      vars := lb->'variants';
      if jsonb_typeof(vars) = 'array' and jsonb_array_length(vars) > 0 then
        lb := jsonb_set(lb, '{variants}', (
          select jsonb_agg(jsonb_set(v, '{available}', to_jsonb(p_available)) order by ord)
          from jsonb_array_elements(vars) with ordinality t(v, ord)
        ));
      else
        lb := jsonb_set(lb, '{variants}', jsonb_build_array(jsonb_build_object(
          'id', 'default', 'label', 'Regular', 'price', coalesce(r.price, 0), 'available', p_available
        )));
      end if;
    end if;
    if p_special is not null then
      lb := jsonb_set(lb, '{special}', to_jsonb(p_special));
      if p_special then
        lb := jsonb_set(lb, '{specialOn}', to_jsonb(coalesce(
          nullif(p_special_on, ''),
          to_char((now() at time zone 'Asia/Kolkata')::date, 'YYYY-MM-DD')
        )));
      else
        lb := lb - 'specialOn';
      end if;
    end if;
    update public.products
    set category_data = jsonb_set(coalesce(r.category_data, '{}'::jsonb), '{localBusiness}', lb),
        stock = case
          when p_available is null then stock
          when p_available then greatest(coalesce(stock, 0), 1)
          else stock
        end
    where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.lb_bulk_update(uuid, uuid[], boolean, boolean, text) from public, anon;
grant execute on function public.lb_bulk_update(uuid, uuid[], boolean, boolean, text) to authenticated;


-- Today's Special notifications also fire when a new product is created already marked special.
create or replace function public.lb_product_special_alert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_new jsonb := coalesce(new.category_data->'localBusiness', '{}'::jsonb);
  v_old jsonb := case when tg_op = 'UPDATE'
    then coalesce(old.category_data->'localBusiness', '{}'::jsonb)
    else '{}'::jsonb end;
  v_today text := to_char((now() at time zone 'Asia/Kolkata')::date, 'YYYY-MM-DD');
  v_shop record; v_price numeric;
begin
  if coalesce((v_new->>'special')::boolean, false) is not true
     or coalesce(v_new->>'specialOn', v_today) <> v_today then return new; end if;
  if tg_op = 'UPDATE'
     and coalesce((v_old->>'special')::boolean, false)
     and coalesce(v_old->>'specialOn', '') = coalesce(v_new->>'specialOn', v_today) then
    return new;
  end if;
  select s.name, s.owner_id into v_shop from public.shops s where s.id = new.shop_id;
  if (select count(distinct n.product_id) from public.local_business_notifications n
      where n.shop_id = new.shop_id and n.kind = 'special'
        and (n.created_at at time zone 'Asia/Kolkata')::date = (now() at time zone 'Asia/Kolkata')::date) >= 3 then
    return new;
  end if;
  select min((v->>'price')::numeric) into v_price
  from jsonb_array_elements(case when jsonb_typeof(v_new->'variants') = 'array' then v_new->'variants' else '[]'::jsonb end) v
  where (v->>'price') ~ '^[0-9.]+$';
  insert into public.local_business_notifications(user_id, shop_id, product_id, kind, title, body)
  select u.uid, new.shop_id, new.id, 'special', '⭐ Aaj ka Special: ' || new.name,
    coalesce(v_shop.name, 'Dukaan') || case when v_price is not null then ' · ₹' || trim(to_char(v_price, 'FM999999990.##')) || ' se shuru' else '' end
  from (
    select f.user_id as uid from public.feed_follows f where f.shop_id = new.shop_id
    union
    select r.customer_id from public.local_business_interest_requests r
    where r.shop_id = new.shop_id and r.created_at > now() - interval '90 days'
  ) u
  where u.uid is distinct from v_shop.owner_id
    and not exists (
      select 1 from public.local_business_notifications n
      where n.user_id = u.uid and n.kind = 'special' and n.product_id = new.id
        and (n.created_at at time zone 'Asia/Kolkata')::date = (now() at time zone 'Asia/Kolkata')::date
    )
  limit 500;
  return new;
end $$;
drop trigger if exists lb_product_special_alert on public.products;
create trigger lb_product_special_alert after insert or update of category_data on public.products
for each row execute function public.lb_product_special_alert();

notify pgrst, 'reload schema';
