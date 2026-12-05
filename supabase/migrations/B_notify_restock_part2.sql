-- Restock Alert: whenever the menu / stock of a product changes (menu screen, bulk toggle, inventory, staff...) open requests for options that are now available are answered and customers notified.
create or replace function public.lb_product_restock()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_vars jsonb := new.category_data->'localBusiness'->'variants';
begin
  perform set_config('app.lb_system', '1', true);
  if jsonb_typeof(v_vars) = 'array' and jsonb_array_length(v_vars) > 0 then
    update public.local_business_interest_requests r set status = 'available', updated_at = now()
    where r.product_id = new.id and r.status = 'requested'
      and exists (select 1 from jsonb_array_elements(v_vars) v where v->>'id' = r.variant_key and coalesce((v->>'available')::boolean, false));
  elsif coalesce(new.stock, 0) > 0 then
    update public.local_business_interest_requests r set status = 'available', updated_at = now()
    where r.product_id = new.id and r.status = 'requested' and r.variant_key = 'default';
  end if;
  perform set_config('app.lb_system', '', true);
  return new;
end $$;
drop trigger if exists lb_product_restock on public.products;
create trigger lb_product_restock after update of category_data, stock on public.products for each row execute function public.lb_product_restock();

notify pgrst, 'reload schema';
