-- Two workshops (Casablanca, Agadir), and the kind of work a client comes for (person's request 2026-12-11):
-- a made-to-measure suit (machine or hand made) or an alteration ("retouche").

-- Client intake: where the client is served and what they asked for. Staff also carry their home workshop.
alter table public.profiles add column if not exists atelier text check (atelier in ('casablanca','agadir'));
alter table public.profiles add column if not exists service_request text check (service_request in ('costume','retouche'));
alter table public.profiles add column if not exists make_request text check (make_request in ('machine','handmade'));

-- Orders: workshop, kind of work, and how a suit is made. Alterations keep their lines on the order.
alter table public.orders add column if not exists atelier text check (atelier in ('casablanca','agadir'));
alter table public.orders add column if not exists service text not null default 'costume' check (service in ('costume','retouche'));
alter table public.orders add column if not exists make text check (make in ('machine','handmade'));
alter table public.orders add column if not exists retouche_lines jsonb not null default '[]'::jsonb
  check (jsonb_typeof(retouche_lines) = 'array');
create index if not exists orders_atelier_idx on public.orders(atelier, created_at desc);
create index if not exists profiles_atelier_idx on public.profiles(atelier) where role = 'customer';

-- New orders take the client's workshop (and, for suits, the requested make) unless given.
create or replace function public.order_intake_defaults() returns trigger
language plpgsql security definer set search_path = public as $$
declare p public.profiles;
begin
  select * into p from public.profiles where id = new.customer_id;
  new.atelier := coalesce(new.atelier, p.atelier);
  if new.service = 'costume' then new.make := coalesce(new.make, p.make_request); else new.make := null; end if;
  return new;
end $$;
drop trigger if exists orders_intake_defaults on public.orders;
create trigger orders_intake_defaults before insert on public.orders for each row execute function public.order_intake_defaults();
revoke execute on function public.order_intake_defaults() from public, anon, authenticated;

update public.orders o set atelier = p.atelier from public.profiles p where p.id = o.customer_id and o.atelier is null and p.atelier is not null;

-- ---------- client intake (staff) ----------
create or replace function public.set_client_intake(p_id uuid, p_atelier text, p_service text default null, p_make text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.has_permission('measurements.manage') or public.has_permission('customers.view')) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_atelier is not null and p_atelier not in ('casablanca','agadir') then raise exception 'invalid_atelier' using errcode = '22023'; end if;
  if p_service is not null and p_service not in ('costume','retouche') then raise exception 'invalid_service' using errcode = '22023'; end if;
  if p_make is not null and p_make not in ('machine','handmade') then raise exception 'invalid_service' using errcode = '22023'; end if;
  update public.profiles set atelier = p_atelier, service_request = p_service,
         make_request = case when coalesce(p_service, 'costume') = 'costume' then p_make else make_request end
   where id = p_id and role = 'customer';
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
end $$;

-- staff member's home workshop (pre-selected when they add a client)
create or replace function public.set_staff_atelier(p_id uuid, p_atelier text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.has_permission('employees.manage') or p_id = auth.uid()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_atelier is not null and p_atelier not in ('casablanca','agadir') then raise exception 'invalid_atelier' using errcode = '22023'; end if;
  update public.profiles set atelier = p_atelier where id = p_id and role <> 'customer';
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
end $$;

-- workshop / make of an existing order
create or replace function public.set_order_work(p_order uuid, p_atelier text, p_make text default null)
returns void language plpgsql security definer set search_path = public as $$
declare o public.orders;
begin
  if not public.has_permission('orders.manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_atelier is not null and p_atelier not in ('casablanca','agadir') then raise exception 'invalid_atelier' using errcode = '22023'; end if;
  if p_make is not null and p_make not in ('machine','handmade') then raise exception 'invalid_service' using errcode = '22023'; end if;
  select * into o from public.orders where id = p_order;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  update public.orders set atelier = p_atelier, make = case when o.service = 'costume' then p_make end where id = p_order;
end $$;

-- ---------- alteration order placed at the counter ----------
create or replace function public.staff_place_retouche(
  p_customer uuid,
  p_lines jsonb,
  p_payment_method text default 'in_store',
  p_notes text default null,
  p_locale text default 'fr',
  p_delivery_method text default 'pickup',
  p_delivery_address text default null,
  p_delivery_city text default null,
  p_fitting_at timestamptz default null,
  p_due_at timestamptz default null,
  p_advance numeric default 0,
  p_atelier text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_lines jsonb := '[]'::jsonb; v_ln jsonb; v_label text; v_price numeric; v_sub numeric := 0; v_fee numeric := 0; v_total numeric;
  v_pct numeric; v_order uuid; v_number text; v_addr jsonb; pm jsonb; cust public.profiles;
begin
  if auth.uid() is null then raise exception 'auth_required' using errcode = '42501'; end if;
  if not public.has_permission('orders.manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into cust from public.profiles where id = p_customer and role = 'customer';
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if p_atelier is not null and p_atelier not in ('casablanca','agadir') then raise exception 'invalid_atelier' using errcode = '22023'; end if;
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) = 0 or jsonb_array_length(p_lines) > 20 then
    raise exception 'invalid_items' using errcode = '22023';
  end if;
  for v_ln in select * from jsonb_array_elements(p_lines) loop
    v_label := left(btrim(coalesce(v_ln->>'label', '')), 200);
    begin v_price := round(coalesce(nullif(v_ln->>'price', ''), '0')::numeric, 2);
    exception when others then raise exception 'invalid_amount' using errcode = '22023'; end;
    if v_label = '' then raise exception 'invalid_items' using errcode = '22023'; end if;
    if v_price < 0 or v_price > 1000000 then raise exception 'invalid_amount' using errcode = '22023'; end if;
    v_lines := v_lines || jsonb_build_array(jsonb_build_object('label', v_label, 'price', v_price));
    v_sub := v_sub + v_price;
  end loop;
  if p_delivery_method not in ('pickup','delivery') then raise exception 'invalid_delivery' using errcode = '22023'; end if;
  if p_delivery_method = 'delivery' then
    if nullif(btrim(coalesce(p_delivery_address, '')), '') is null or nullif(btrim(coalesce(p_delivery_city, '')), '') is null then
      raise exception 'invalid_address' using errcode = '22023';
    end if;
    v_fee := coalesce((public.setting('delivery_fee')->>'amount')::numeric, 0);
    v_addr := jsonb_build_object('recipient', cust.full_name, 'phone', cust.phone, 'line1', left(btrim(p_delivery_address), 300),
                                 'city', left(btrim(p_delivery_city), 80), 'country', 'MA');
  end if;
  if p_fitting_at is not null and p_due_at is not null and p_due_at < p_fitting_at then raise exception 'invalid_schedule' using errcode = '22023'; end if;
  if coalesce(p_advance, 0) < 0 then raise exception 'invalid_amount' using errcode = '22023'; end if;
  if coalesce(p_advance, 0) > 0 and not public.has_permission('payments.manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
  select m into pm from jsonb_array_elements(coalesce(public.setting('payment_methods'), '[]'::jsonb)) m
   where m->>'code' = p_payment_method and (m->>'enabled')::boolean;
  if pm is null then raise exception 'payment_method_unavailable' using errcode = '22023'; end if;

  v_total := v_sub + v_fee;
  v_pct := coalesce((public.setting('deposit')->>'percent')::numeric, 50);
  v_number := 'CT' || to_char(now(), 'YY') || '-' || lpad(nextval('public.order_number_seq')::text, 6, '0');
  insert into public.orders(order_number, customer_id, subtotal, total, deposit_required, payment_method, delivery_method, delivery_address,
                            delivery_fee, customer_notes, locale, service, retouche_lines, atelier, fitting_at, due_at, estimated_completion)
  values (v_number, p_customer, v_sub, v_total, round(v_total * v_pct / 100, 2), p_payment_method, p_delivery_method, v_addr,
          v_fee, left(p_notes, 2000), case when p_locale in ('fr','ar','en') then p_locale else 'fr' end, 'retouche', v_lines,
          coalesce(p_atelier, cust.atelier), p_fitting_at, p_due_at, (p_due_at at time zone 'Africa/Casablanca')::date)
  returning id into v_order;

  insert into public.production_status_history(order_id, from_status, to_status, changed_by, note) values (v_order, null, 'received', auth.uid(), null);
  insert into public.notifications(user_id, type, title, body, data)
  select p_customer, 'order_status', s.name, s.description, jsonb_build_object('order_id', v_order, 'order_number', v_number, 'status', s.code)
    from public.order_statuses s where s.code = 'received';
  if p_fitting_at is not null then
    insert into public.appointments(customer_id, order_id, kind, starts_at, ends_at, status, staff_id)
    values (p_customer, v_order, 'fitting', p_fitting_at, p_fitting_at + interval '30 minutes', 'confirmed', auth.uid())
    on conflict do nothing;
  end if;
  if coalesce(p_advance, 0) > 0 then
    if p_advance > v_total then raise exception 'amount_exceeds_balance' using errcode = '22023'; end if;
    perform public.record_payment(v_order, case when p_advance >= v_total then 'full' else 'deposit' end, p_payment_method, p_advance, null, 'Avance à la commande');
  end if;
  return jsonb_build_object('order_id', v_order, 'order_number', v_number, 'total', v_total, 'currency', 'MAD',
                            'receipt_token', (select receipt_token from public.orders where id = v_order));
end $$;

-- ---------- dashboard figures per workshop ----------
drop function if exists public.admin_stats(date, date);
create or replace function public.admin_stats(p_from date default (current_date - 365), p_to date default current_date, p_atelier text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare res jsonb;
begin
  if not public.has_permission('analytics.view') then raise exception 'not_allowed' using errcode = '42501'; end if;
  with o as (
    select * from public.orders where created_at >= p_from and created_at < p_to + 1 and (p_atelier is null or atelier = p_atelier)
  ), live as (select * from o where status <> 'cancelled')
  select jsonb_build_object(
    'revenue', coalesce((select sum(p.amount) filter (where p.kind <> 'refund') - coalesce(sum(p.amount) filter (where p.kind = 'refund'),0)
                         from public.payments p join o on o.id = p.order_id where p.status = 'succeeded'), 0),
    'booked_value', coalesce((select sum(total) from live), 0),
    'orders', (select count(*) from o),
    'pending', (select count(*) from o where status in ('received','measurements_pending','measurements_approved')),
    'in_production', (select count(*) from o where status in ('fabric_preparation','in_production','quality_control','fitting','alterations_required')),
    'completed', (select count(*) from o where status in ('ready','shipped','delivered')),
    'cancelled', (select count(*) from o where status = 'cancelled'),
    'customers', (select count(*) from public.profiles where role = 'customer' and (p_atelier is null or atelier = p_atelier)),
    'returning_customers', (select count(*) from (select customer_id from live group by customer_id having count(*) > 1) x),
    'avg_order_value', coalesce((select round(avg(total), 2) from live), 0),
    'cancellation_rate', case when (select count(*) from o) = 0 then 0 else round((select count(*) from o where status = 'cancelled')::numeric / (select count(*) from o), 4) end,
    'alteration_rate', case when (select count(*) from live) = 0 then 0 else round((select count(distinct order_id) from public.alterations a where a.order_id in (select id from live))::numeric / (select count(*) from live), 4) end,
    'avg_production_days', (select round(avg(extract(epoch from (h.created_at - o2.created_at)) / 86400)::numeric, 1)
                            from public.production_status_history h join o o2 on o2.id = h.order_id where h.to_status = 'ready'),
    'by_status', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) n from o group by status) x), '{}'::jsonb),
    'by_service', jsonb_build_object(
        'costume', (select count(*) from live where service = 'costume'),
        'retouche', (select count(*) from live where service = 'retouche'),
        'handmade', (select count(*) from live where service = 'costume' and make = 'handmade'),
        'machine', (select count(*) from live where service = 'costume' and make = 'machine')),
    'monthly', coalesce((select jsonb_agg(jsonb_build_object('month', m, 'orders', n, 'value', v) order by m)
                         from (select to_char(date_trunc('month', created_at), 'YYYY-MM') m, count(*) n, sum(total) v from live group by 1) x), '[]'::jsonb),
    'top_products', coalesce((select jsonb_agg(x) from (select i.product_snapshot->'name' name, i.product_snapshot->>'slug' slug, sum(i.quantity) qty, sum(i.line_total) value
                         from public.order_items i join live on live.id = i.order_id group by 1, 2 order by 3 desc limit 5) x), '[]'::jsonb),
    'top_fabrics', coalesce((select jsonb_agg(x) from (select i.fabric_snapshot->>'sku' sku, i.fabric_snapshot->'name' name, sum(i.quantity) qty
                         from public.order_items i join live on live.id = i.order_id group by 1, 2 order by 3 desc limit 5) x), '[]'::jsonb)
  ) into res;
  return res;
end $$;

-- ---------- receipt: + workshop, kind of work, alteration lines ----------
create or replace function public.order_receipt(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'order', jsonb_build_object('id', o.id, 'order_number', o.order_number, 'created_at', o.created_at, 'fitting_at', o.fitting_at,
      'due_at', o.due_at, 'estimated_completion', o.estimated_completion, 'subtotal', o.subtotal, 'discount', o.discount,
      'delivery_fee', o.delivery_fee, 'total', o.total, 'paid', o.amount_paid - o.amount_refunded,
      'payment_method', o.payment_method, 'delivery_method', o.delivery_method, 'delivery_address', o.delivery_address,
      'customer_notes', o.customer_notes, 'status', o.status,
      'atelier', o.atelier, 'service', o.service, 'make', o.make, 'retouche_lines', o.retouche_lines),
    'customer', jsonb_build_object('full_name', p.full_name, 'phone', p.phone, 'email', p.email,
      'claim_code', case when p.is_walk_in then p.claim_code end),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'product', i.product_snapshot->'name', 'parts', i.product_snapshot->'parts', 'fabric', i.fabric_snapshot->'name',
        'sku', i.fabric_snapshot->>'sku', 'quantity', i.quantity, 'line_total', i.line_total,
        'profile', (select s.profile_name from public.order_measurement_snapshots s where s.order_item_id = i.id limit 1),
        'details', coalesce((select jsonb_agg(jsonb_build_object('part', coalesce(co.part, 'extras'), 'option', c.option_name,
              'value', c.value_name, 'text', c.text_value) order by coalesce(co.sort, 999))
            from public.order_customizations c left join public.customization_options co on co.code = c.option_code
           where c.order_item_id = i.id), '[]'::jsonb)) order by i.created_at)
      from public.order_items i where i.order_id = o.id), '[]'::jsonb),
    'company', coalesce(public.setting('company'), '{}'::jsonb),
    'contact', coalesce(public.setting('contact'), '{}'::jsonb))
  from public.orders o join public.profiles p on p.id = o.customer_id
  where o.receipt_token = p_token and length(p_token) >= 32;
$$;

revoke execute on function public.set_client_intake(uuid, text, text, text) from public, anon;
grant execute on function public.set_client_intake(uuid, text, text, text) to authenticated;
revoke execute on function public.set_staff_atelier(uuid, text) from public, anon;
grant execute on function public.set_staff_atelier(uuid, text) to authenticated;
revoke execute on function public.set_order_work(uuid, text, text) from public, anon;
grant execute on function public.set_order_work(uuid, text, text) to authenticated;
revoke execute on function public.staff_place_retouche(uuid, jsonb, text, text, text, text, text, text, timestamptz, timestamptz, numeric, text) from public, anon;
grant execute on function public.staff_place_retouche(uuid, jsonb, text, text, text, text, text, text, timestamptz, timestamptz, numeric, text) to authenticated;
revoke execute on function public.admin_stats(date, date, text) from public, anon;
grant execute on function public.admin_stats(date, date, text) to authenticated;
revoke execute on function public.order_receipt(text) from public;
grant execute on function public.order_receipt(text) to anon, authenticated;
