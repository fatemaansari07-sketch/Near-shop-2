-- NearShop: enforce Free Post preset-only text at database level.
-- Apply this with the final consolidated migration batch; do not run ahead of the
-- existing 20261113_feed_follow_like_comment.sql migration.

create or replace function public.feed_posts_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_owner uuid;
begin
  select owner_id into v_owner from public.shops where id = new.shop_id;
  if new.shop_id is not null and v_owner is not null
     and not public.nearshop_feed_pro(v_owner)
     and coalesce(new.text, '') not in (
       '⭐ Today''s Special',
       '🆕 New Arrival',
       '⚡ Flash Deal',
       '📦 New Stock',
       '🎉 Festival Collection'
     ) then
    raise exception 'Free Post mein sirf ready-made labels allowed hain. Custom text ke liye Premium Post chahiye.';
  end if;
  new.likes := 0;
  new.comments_count := 0;
  return new;
end $$;
