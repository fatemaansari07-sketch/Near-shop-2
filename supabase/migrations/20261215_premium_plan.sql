-- Premium (₹499, plan 'multi_shop') = sab kuch unlock + Premium Post free.
-- 1) Rank: Premium ko Business Pro jaisa (2) maano => staff, full owner dashboard, sab unlock.
create or replace function public.nearshop_plan_rank(p_plan text)
returns integer language sql immutable as $$
  select case p_plan when 'business_pro' then 2 when 'multi_shop' then 2 else 0 end
$$;

-- 2) Premium Post: alag se activate ho ya Premium/Business plan chal raha ho => active.
create or replace function public.nearshop_feed_pro(p_owner uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.feed_pro f where f.owner_id = p_owner and (f.valid_until is null or f.valid_until > now()))
      or public.nearshop_plan_rank(public.nearshop_owner_plan(p_owner)) >= 1
$$;

-- 3) Naam "Premium" + Premium Post ki price (admin se badalti hai).
update public.platform_settings
   set settings = jsonb_set(jsonb_set(settings, '{multi_shop,label}', '"Premium"'::jsonb),
                            '{feed_pro_price}', coalesce(settings->'feed_pro_price', '149'::jsonb)),
       updated_at = now()
 where id = 'plans' and settings ? 'multi_shop';
