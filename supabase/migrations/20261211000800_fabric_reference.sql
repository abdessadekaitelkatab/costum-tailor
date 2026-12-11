-- Fabrics are handled by reference (person's request 2026-12-11): staff type the roll's reference when
-- taking an order. An unknown reference is added to the fabric list (to be completed later).
create or replace function public.ensure_fabric_ref(p_sku text, p_product uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v text := upper(regexp_replace(btrim(coalesce(p_sku, '')), '\s+', ' ', 'g')); fb public.fabrics;
begin
  if not (public.has_permission('orders.manage') or public.has_permission('catalog.manage')) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if v = '' or length(v) > 60 then raise exception 'invalid_code' using errcode = '22023'; end if;
  select * into fb from public.fabrics where upper(sku) = v limit 1;
  if not found then
    insert into public.fabrics(sku, name, composition, available, active, sort)
    values (v, jsonb_build_object('fr', v, 'en', v, 'ar', v), '', true, true, 1000)
    returning * into fb;
  elsif not (fb.active and fb.available) then
    raise exception 'invalid_fabric' using errcode = '22023';
  end if;
  -- models restricted to some fabrics also accept a reference typed at the counter
  if p_product is not null and exists (select 1 from public.product_fabrics where product_id = p_product)
     and not exists (select 1 from public.product_fabrics where product_id = p_product and fabric_id = fb.id) then
    insert into public.product_fabrics(product_id, fabric_id) values (p_product, fb.id) on conflict do nothing;
  end if;
  return fb.id;
end $$;
revoke execute on function public.ensure_fabric_ref(text, uuid) from public, anon;
grant execute on function public.ensure_fabric_ref(text, uuid) to authenticated;
