-- FIX: "new row violates row-level security policy for table bids"
-- Wajah: insert ke turant baad app row wapas padhta hai (RETURNING). Padhne ki policy sirf ek function se
-- check karti thi, aur wo function usi statement me naya row dekh nahi paata => galat "RLS violation".
-- Ab customer apni hi bid seedha (bina function ke) dekh sakta hai. Dobara run karna safe hai.
drop policy if exists bids_related_read on public.bids;
create policy bids_related_read on public.bids for select to authenticated
using (customer_id = public.current_nearshop_user_id() or public.nearshop_can_see_bid(id));
