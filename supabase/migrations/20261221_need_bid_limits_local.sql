-- Need It + Bid: (1) Need It me "Local Business" category, (2) 1 ghante me expire, (3) ek customer ke max 3 active (spam).
-- Dobara run karna safe hai.

-- 1) Need It category: Local Business bhi allowed
do $$
declare c record;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.need_requests'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%Pharmacy%' loop
    execute format('alter table public.need_requests drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.need_requests drop constraint if exists need_requests_category_chk;
alter table public.need_requests add constraint need_requests_category_chk
  check (category in ('Pharmacy','Footwear','Clothing','Electronics','Paint','Local Business'));

-- 2) Nayi Need It request ki default life 1 ghanta
alter table public.need_requests alter column expires_at set default (now() + interval '1 hour');

-- 3) Spam: ek customer ki max 3 active request (Need It aur Bid alag-alag)
create or replace function public.nearshop_limit_active_requests() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if tg_table_name = 'need_requests' then
    select count(*) into n from public.need_requests
     where customer_id = new.customer_id and status in ('open','coming') and expires_at > now();
  else
    select count(*) into n from public.bids
     where customer_id = new.customer_id and status = 'open' and created_at > now() - interval '1 hour';
  end if;
  if n >= 3 then
    raise exception 'SPAM_LIMIT: ek baar me sirf 3 active request ho sakti hain. Purani band karo ya 1 ghanta ruko.';
  end if;
  return new;
end $$;
drop trigger if exists need_requests_active_limit on public.need_requests;
create trigger need_requests_active_limit before insert on public.need_requests
  for each row execute function public.nearshop_limit_active_requests();
drop trigger if exists bids_active_limit on public.bids;
create trigger bids_active_limit before insert on public.bids
  for each row execute function public.nearshop_limit_active_requests();
