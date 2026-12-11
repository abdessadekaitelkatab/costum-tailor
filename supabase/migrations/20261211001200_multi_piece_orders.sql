-- Lot 2: several pieces in one order (add / remove a piece after the order is saved) and groups of orders
-- (a wedding party, a family, a company): every guest keeps his own order, measurements and receipt,
-- and the orders share a group label so the shop sees, filters and prints them together.

alter table public.orders add column if not exists group_label text
  check (group_label is null or (length(group_label) between 1 and 80));
create index if not exists orders_group_idx on public.orders (lower(group_label)) where group_label is not null;

-- one order line: priced on the server, measurements of the order's client checked and frozen, options copied.
-- Shared by the order placement and by "add a piece"; internal only.
create or replace function public.insert_order_line(p_order uuid, p_customer uuid, it jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  q jsonb; pr public.products; fb public.fabrics; mp public.measurement_profiles;
  vals jsonb; missing text[]; qty int; v_item uuid; line jsonb;
begin
  qty := coalesce((it->>'quantity')::int, 1);
  if qty < 1 or qty > 20 then raise exception 'invalid_quantity' using errcode = '22023'; end if;

  q := public.compute_item_price((it->>'product_id')::uuid, (it->>'fabric_id')::uuid, coalesce(it->'selections', '{}'::jsonb));
  select * into pr from public.products where id = (it->>'product_id')::uuid;
  select * into fb from public.fabrics where id = (it->>'fabric_id')::uuid;

  select * into mp from public.measurement_profiles where id = (it->>'measurement_profile_id')::uuid and user_id = p_customer;
  if not found then raise exception 'invalid_measurement_profile' using errcode = '22023'; end if;
  if mp.gender <> pr.gender then raise exception 'measurement_gender_mismatch' using errcode = '22023'; end if;

  select array_agg(d.code) into missing from public.required_measurements(pr.id) d
   where not exists (select 1 from public.measurement_values v where v.profile_id = mp.id and v.definition_code = d.code);
  if missing is not null then
    raise exception 'missing_measurements: %', array_to_string(missing, ',') using errcode = '22023';
  end if;

  select jsonb_object_agg(v.definition_code, v.value_cm) into vals
    from public.measurement_values v
    join public.required_measurements(pr.id) d on d.code = v.definition_code
   where v.profile_id = mp.id;

  insert into public.order_items(order_id, product_id, product_snapshot, fabric_id, fabric_snapshot, quantity,
                                 unit_price, line_total, price_breakdown, design_id)
  values (p_order, pr.id,
          jsonb_build_object('slug', pr.slug, 'name', pr.name, 'gender', pr.gender, 'parts', pr.parts,
                             'base_price', pr.base_price, 'production_days', pr.production_days),
          fb.id,
          jsonb_build_object('sku', fb.sku, 'name', fb.name, 'composition', fb.composition, 'weight_gsm', fb.weight_gsm,
                             'color_name', fb.color_name, 'color_hex', fb.color_hex, 'texture', fb.texture,
                             'price_supplement', fb.price_supplement),
          qty, (q->>'unit_price')::numeric, (q->>'unit_price')::numeric * qty, q,
          (select d.id from public.designs d where d.id = nullif(it->>'design_id','')::uuid and d.user_id = p_customer))
  returning id into v_item;

  for line in select * from jsonb_array_elements(q->'options') loop
    insert into public.order_customizations(order_item_id, option_code, option_name, value_code, value_name, text_value, price_supplement)
    values (v_item, line->>'option_code', line->'option_name', line->>'value_code', line->'value_name',
            line->>'text_value', (line->>'price_supplement')::numeric);
  end loop;

  insert into public.order_measurement_snapshots(order_item_id, source_profile_id, profile_name, gender, values_cm,
                                                 height_cm, fit_preference, status, verified_by, verified_at)
  values (v_item, mp.id, mp.name, mp.gender, coalesce(vals, '{}'::jsonb), mp.height_cm, mp.fit_preference,
          case when mp.is_verified then 'approved' else 'pending' end,
          case when mp.is_verified then mp.verified_by end,
          case when mp.is_verified then mp.verified_at end);

  return jsonb_build_object('item_id', v_item, 'line_total', (q->>'unit_price')::numeric * qty, 'days', pr.production_days);
end $$;
revoke execute on function public.insert_order_line(uuid, uuid, jsonb) from public, anon, authenticated;

-- same placement as before, the line code now lives in insert_order_line (German accepted as order language)
create or replace function public.place_order_for(
  p_customer uuid,
  p_items jsonb,
  p_delivery_method text,
  p_address_id uuid default null,
  p_payment_method text default 'in_store',
  p_notes text default null,
  p_locale text default 'fr'
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := p_customer;
  it jsonb; r jsonb; pm jsonb;
  v_order uuid; v_number text;
  v_sub numeric := 0; v_days int := 0; v_fee numeric := 0; v_total numeric; v_dep_pct numeric;
  v_addr jsonb;
begin
  if uid is null then raise exception 'auth_required' using errcode = '42501'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 10 then
    raise exception 'invalid_items' using errcode = '22023';
  end if;
  if p_delivery_method not in ('pickup','delivery') then raise exception 'invalid_delivery' using errcode = '22023'; end if;

  select m into pm from jsonb_array_elements(coalesce(public.setting('payment_methods'), '[]'::jsonb)) m
   where m->>'code' = p_payment_method and (m->>'enabled')::boolean;
  if pm is null then raise exception 'payment_method_unavailable' using errcode = '22023'; end if;

  if p_delivery_method = 'delivery' then
    select to_jsonb(a) - 'user_id' - 'created_at' - 'updated_at' into v_addr
      from public.addresses a where a.id = p_address_id and a.user_id = uid;
    if v_addr is null then raise exception 'invalid_address' using errcode = '22023'; end if;
    v_fee := coalesce((public.setting('delivery_fee')->>'amount')::numeric, 0);
  end if;

  v_number := 'CT' || to_char(now(), 'YY') || '-' || lpad(nextval('public.order_number_seq')::text, 6, '0');
  insert into public.orders(order_number, customer_id, subtotal, total, payment_method, delivery_method,
                            delivery_address, customer_notes, locale, delivery_fee)
  values (v_number, uid, 0, 0, p_payment_method, p_delivery_method, v_addr, left(p_notes, 2000),
          case when p_locale in ('fr','ar','en','de') then p_locale else 'fr' end, v_fee)
  returning id into v_order;

  for it in select * from jsonb_array_elements(p_items) loop
    r := public.insert_order_line(v_order, uid, it);
    v_sub := v_sub + (r->>'line_total')::numeric;
    v_days := greatest(v_days, (r->>'days')::int);
  end loop;

  v_total := v_sub + v_fee;
  v_dep_pct := coalesce((public.setting('deposit')->>'percent')::numeric, 50);
  update public.orders
     set subtotal = v_sub, total = v_total,
         deposit_required = round(v_total * v_dep_pct / 100, 2),
         estimated_completion = current_date + v_days + coalesce((public.setting('lead_time_buffer_days')->>'days')::int, 7)
   where id = v_order;

  insert into public.production_status_history(order_id, from_status, to_status, changed_by, note)
  values (v_order, null, 'received', uid, null);
  insert into public.notifications(user_id, type, title, body, data)
  select uid, 'order_status', s.name, s.description, jsonb_build_object('order_id', v_order, 'order_number', v_number, 'status', s.code)
    from public.order_statuses s where s.code = 'received';

  return jsonb_build_object('order_id', v_order, 'order_number', v_number, 'total', v_total,
                            'deposit_required', round(v_total * v_dep_pct / 100, 2), 'currency', 'MAD');
end $$;
revoke execute on function public.place_order_for(uuid, jsonb, text, uuid, text, text, text) from public, anon, authenticated;

-- totals follow the lines (delivery fee and discount kept); the deposit keeps the shop's percentage
create or replace function public.refresh_order_totals(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_pct numeric := coalesce((public.setting('deposit')->>'percent')::numeric, 50);
begin
  update public.orders o set
    subtotal = s.sub,
    total = greatest(0, s.sub + o.delivery_fee - o.discount),
    deposit_required = round(greatest(0, s.sub + o.delivery_fee - o.discount) * v_pct / 100, 2)
  from (select coalesce(sum(line_total), 0) sub from public.order_items where order_id = p_order) s
  where o.id = p_order;
end $$;
revoke execute on function public.refresh_order_totals(uuid) from public, anon, authenticated;

-- an order can still take or lose a piece until it is ready
create or replace function public.assert_order_open(p_order uuid) returns public.orders
language plpgsql security definer set search_path = public as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if o.service = 'retouche' or o.status in ('ready','shipped','delivered','cancelled') then
    raise exception 'order_locked' using errcode = '22023';
  end if;
  return o;
end $$;
revoke execute on function public.assert_order_open(uuid) from public, anon, authenticated;

-- staff add a piece (jacket, trousers, a second suit, a shirt...) to a saved order
create or replace function public.staff_add_order_item(p_order uuid, p_item jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o public.orders; r jsonb; v_total numeric;
begin
  if auth.uid() is null then raise exception 'auth_required' using errcode = '42501'; end if;
  if not public.has_permission('orders.manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if jsonb_typeof(p_item) <> 'object' then raise exception 'invalid_items' using errcode = '22023'; end if;
  o := public.assert_order_open(p_order);
  if (select count(*) from public.order_items where order_id = p_order) >= 20 then
    raise exception 'invalid_items' using errcode = '22023';
  end if;
  perform public.check_button_closure(array(select x::uuid from jsonb_array_elements_text(coalesce(p_item->'selections'->'values', '[]'::jsonb)) x));
  r := public.insert_order_line(p_order, o.customer_id, p_item);
  perform public.refresh_order_totals(p_order);
  select total into v_total from public.orders where id = p_order;
  insert into public.production_notes(order_id, author_id, kind, body)
  values (p_order, auth.uid(), 'note', 'Pièce ajoutée : '
    || coalesce((select product_snapshot->'name'->>'fr' from public.order_items where id = (r->>'item_id')::uuid), '—')
    || ' ×' || coalesce(p_item->>'quantity', '1'));
  return jsonb_build_object('item_id', r->>'item_id', 'total', v_total);
end $$;

-- staff remove a piece entered by mistake (never the last one; never below what the client already paid)
create or replace function public.staff_remove_order_item(p_item uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_order uuid; o public.orders; v_name text; v_total numeric;
begin
  if auth.uid() is null then raise exception 'auth_required' using errcode = '42501'; end if;
  if not public.has_permission('orders.manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
  select order_id, product_snapshot->'name'->>'fr' into v_order, v_name from public.order_items where id = p_item;
  if v_order is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  o := public.assert_order_open(v_order);
  if (select count(*) from public.order_items where order_id = v_order) <= 1 then
    raise exception 'last_item' using errcode = '22023';
  end if;
  delete from public.order_items where id = p_item;
  perform public.refresh_order_totals(v_order);
  select total into v_total from public.orders where id = v_order;
  if v_total < o.amount_paid - o.amount_refunded then
    raise exception 'paid_exceeds_total' using errcode = '22023';
  end if;
  insert into public.production_notes(order_id, author_id, kind, body)
  values (v_order, auth.uid(), 'note', 'Pièce retirée : ' || coalesce(v_name, '—'));
  return jsonb_build_object('order_id', v_order, 'total', v_total);
end $$;

-- the client's own fabric on one line (the order-wide set_client_fabric stays for the first line)
create or replace function public.set_item_client_fabric(p_item uuid, p_description text, p_meters numeric default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  d text := left(regexp_replace(btrim(coalesce(p_description, '')), '\s+', ' ', 'g'), 200);
  suffix text;
begin
  if not public.has_permission('orders.manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_meters is not null and (p_meters <= 0 or p_meters > 99) then raise exception 'invalid_quantity' using errcode = '22023'; end if;
  if not exists (select 1 from public.order_items where id = p_item) then raise exception 'not_found' using errcode = 'P0002'; end if;
  suffix := case when d <> '' then ' · ' || d else '' end
         || case when p_meters is not null then ' · ' || replace(trim(trailing '.' from to_char(p_meters, 'FM990.99')), '.', ',') || ' m' else '' end;
  update public.order_items i set fabric_snapshot = i.fabric_snapshot || jsonb_build_object(
      'client', true, 'meters', p_meters, 'client_note', nullif(d, ''),
      'composition', coalesce(nullif(d, ''), i.fabric_snapshot->>'composition'),
      'name', jsonb_build_object('fr', 'Tissu du client' || suffix, 'ar', 'ثوب الزبون' || suffix, 'en', 'Client''s fabric' || suffix,
                                 'de', 'Stoff des Kunden' || suffix))
   where i.id = p_item and i.fabric_id in (select id from public.fabrics where is_client);
end $$;

-- group label: same text on every order of the party ("Mariage Benali", "Famille Idrissi"...)
create or replace function public.set_order_group(p_order uuid, p_label text) returns void
language plpgsql security definer set search_path = public as $$
declare v text := nullif(left(regexp_replace(btrim(coalesce(p_label, '')), '\s+', ' ', 'g'), 80), '');
begin
  if auth.uid() is null then raise exception 'auth_required' using errcode = '42501'; end if;
  if not public.has_permission('orders.manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
  -- reuse the spelling already in use so the group stays one group
  if v is not null then
    v := coalesce((select group_label from public.orders where lower(group_label) = lower(v) and id <> p_order
                   order by created_at limit 1), v);
  end if;
  update public.orders set group_label = v where id = p_order;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
end $$;

revoke execute on function public.staff_add_order_item(uuid, jsonb) from public, anon;
grant execute on function public.staff_add_order_item(uuid, jsonb) to authenticated;
revoke execute on function public.staff_remove_order_item(uuid) from public, anon;
grant execute on function public.staff_remove_order_item(uuid) to authenticated;
revoke execute on function public.set_item_client_fabric(uuid, text, numeric) from public, anon;
grant execute on function public.set_item_client_fabric(uuid, text, numeric) to authenticated;
revoke execute on function public.set_order_group(uuid, text) from public, anon;
grant execute on function public.set_order_group(uuid, text) to authenticated;

-- the receipt names the group
create or replace function public.order_receipt(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'order', jsonb_build_object('id', o.id, 'order_number', o.order_number, 'created_at', o.created_at, 'fitting_at', o.fitting_at,
      'due_at', o.due_at, 'estimated_completion', o.estimated_completion, 'subtotal', o.subtotal, 'discount', o.discount,
      'delivery_fee', o.delivery_fee, 'total', o.total, 'paid', o.amount_paid - o.amount_refunded,
      'payment_method', o.payment_method, 'delivery_method', o.delivery_method, 'delivery_address', o.delivery_address,
      'customer_notes', o.customer_notes, 'status', o.status,
      'atelier', o.atelier, 'service', o.service, 'make', o.make, 'retouche_lines', o.retouche_lines, 'group_label', o.group_label),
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
revoke execute on function public.order_receipt(text) from public;
grant execute on function public.order_receipt(text) to anon, authenticated;
