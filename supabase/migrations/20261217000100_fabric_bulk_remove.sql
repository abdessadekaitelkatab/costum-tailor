-- Tissus list: select several fabrics and remove them at once (person, 2026-12-17: "tissu section ... selection w ytmsho").
-- A fabric never used in an order or a stock movement is deleted for good (its stock line and model links go with it).
-- A fabric that was used is ARCHIVED instead: orders keep their own copy of the fabric (fabric_snapshot), but the stock
-- history and the reports still point to it. Archived fabrics leave the list and every picker; typing the same
-- reference again in an order brings it back.
alter table public.fabrics add column if not exists archived_at timestamptz;
create index if not exists fabrics_archived_idx on public.fabrics(archived_at) where archived_at is not null;

create or replace function public.remove_fabrics(p_ids uuid[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare f record; v_deleted int := 0; v_archived int := 0;
begin
  if not public.has_permission('catalog.manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if coalesce(cardinality(p_ids), 0) = 0 then return jsonb_build_object('deleted', 0, 'archived', 0); end if;
  if cardinality(p_ids) > 500 then raise exception 'invalid_input' using errcode = '22023'; end if;
  for f in select id from public.fabrics where id = any(p_ids) and sku <> 'TISSU-CLIENT' for update loop
    if exists (select 1 from public.order_items where fabric_id = f.id)
       or exists (select 1 from public.stock_movements where fabric_id = f.id) then
      update public.fabrics set archived_at = coalesce(archived_at, now()), active = false, available = false where id = f.id;
      v_archived := v_archived + 1;
    else
      delete from public.fabrics where id = f.id;
      v_deleted := v_deleted + 1;
    end if;
  end loop;
  return jsonb_build_object('deleted', v_deleted, 'archived', v_archived);
end $$;
revoke all on function public.remove_fabrics(uuid[]) from public, anon;
grant execute on function public.remove_fabrics(uuid[]) to authenticated;

create or replace function public.restore_fabrics(p_ids uuid[]) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.has_permission('catalog.manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
  update public.fabrics set archived_at = null, active = true, available = true where id = any(p_ids) and archived_at is not null;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.restore_fabrics(uuid[]) from public, anon;
grant execute on function public.restore_fabrics(uuid[]) to authenticated;

-- a reference typed at the counter that matches an archived fabric brings that fabric back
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
  elsif fb.archived_at is not null then
    update public.fabrics set archived_at = null, active = true, available = true where id = fb.id returning * into fb;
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
