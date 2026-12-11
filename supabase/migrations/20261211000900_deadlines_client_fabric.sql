-- Lot 1 (2026-12-11): late orders / ready-but-not-collected, and fabric brought by the client.

-- ---------- when an order became ready (list "Prêts non retirés") ----------
alter table public.orders add column if not exists ready_at timestamptz;

create or replace function public.order_ready_stamp() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status in ('ready', 'shipped') then
    if tg_op = 'INSERT' or old.status not in ('ready', 'shipped') or new.ready_at is null then new.ready_at := now(); end if;
  elsif new.status <> 'delivered' then
    new.ready_at := null; -- back to the workshop (alterations...): no longer waiting for the client
  end if;
  return new;
end $$;
drop trigger if exists order_ready_stamp on public.orders;
create trigger order_ready_stamp before insert or update of status on public.orders
  for each row execute function public.order_ready_stamp();

update public.orders o set ready_at = coalesce(
    (select max(h.created_at) from public.production_status_history h where h.order_id = o.id and h.to_status in ('ready', 'shipped')),
    o.updated_at)
  where o.status in ('ready', 'shipped') and o.ready_at is null;
update public.orders o set ready_at =
    (select max(h.created_at) from public.production_status_history h where h.order_id = o.id and h.to_status in ('ready', 'shipped'))
  where o.status = 'delivered' and o.ready_at is null;

create index if not exists orders_deadline_idx on public.orders(estimated_completion) where status not in ('delivered', 'cancelled');
create index if not exists orders_ready_idx on public.orders(ready_at) where status in ('ready', 'shipped');

-- ---------- fabric brought by the client ----------
-- One reserved fabric "TISSU-CLIENT" (no supplement); the client's description and meters are written
-- into the order line's fabric snapshot, so receipts, sheets and exports show them as the fabric.
alter table public.fabrics add column if not exists is_client boolean not null default false;
insert into public.fabrics(sku, name, composition, price_supplement, available, active, is_client, sort)
values ('TISSU-CLIENT', '{"fr":"Tissu du client","ar":"ثوب الزبون","en":"Client''s own fabric"}', 'Fourni par le client', 0, true, true, true, -1)
on conflict (sku) do update set is_client = true, active = true, available = true, price_supplement = 0;

create or replace function public.set_client_fabric(p_order uuid, p_description text, p_meters numeric default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  d text := left(regexp_replace(btrim(coalesce(p_description, '')), '\s+', ' ', 'g'), 200);
  suffix text;
begin
  if not public.has_permission('orders.manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_meters is not null and (p_meters <= 0 or p_meters > 99) then raise exception 'invalid_quantity' using errcode = '22023'; end if;
  if not exists (select 1 from public.orders where id = p_order) then raise exception 'not_found' using errcode = 'P0002'; end if;
  suffix := case when d <> '' then ' · ' || d else '' end
         || case when p_meters is not null then ' · ' || replace(trim(trailing '.' from to_char(p_meters, 'FM990.99')), '.', ',') || ' m' else '' end;
  update public.order_items i set fabric_snapshot = i.fabric_snapshot || jsonb_build_object(
      'client', true, 'meters', p_meters, 'client_note', nullif(d, ''),
      'composition', coalesce(nullif(d, ''), i.fabric_snapshot->>'composition'),
      'name', jsonb_build_object('fr', 'Tissu du client' || suffix, 'ar', 'ثوب الزبون' || suffix, 'en', 'Client''s fabric' || suffix))
   where i.order_id = p_order and i.fabric_id in (select id from public.fabrics where is_client);
end $$;
revoke execute on function public.set_client_fabric(uuid, text, numeric) from public, anon;
grant execute on function public.set_client_fabric(uuid, text, numeric) to authenticated;
