-- Edit an order after it was taken (person, 2026-12-16: "edit name also aya info ... ila dazt commande validee").
-- Staff (orders.manage) can change, until the order is delivered or cancelled:
--   * the client's name / phone (and e-mail for shop clients without an account),
--   * a piece: model, fabric, options, quantity, price, measurement profile (same line id, so tasks, notes and photos stay),
--   * the hand-over (pickup / delivery address) and the order note,
--   * the lines of an alteration (retouche).
-- Prices never change once an invoice exists; the total may never fall under what the client already paid.

-- totals also for alterations (their lines live in orders.retouche_lines)
create or replace function public.refresh_order_totals(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_pct numeric := coalesce((public.setting('deposit')->>'percent')::numeric, 50); v_sub numeric;
begin
  select case when o.service = 'retouche'
              then coalesce((select sum((l->>'price')::numeric) from jsonb_array_elements(coalesce(o.retouche_lines, '[]'::jsonb)) l), 0)
              else coalesce((select sum(line_total) from public.order_items where order_id = o.id), 0) end
    into v_sub from public.orders o where o.id = p_order;
  update public.orders o set
    subtotal = v_sub,
    total = greatest(0, v_sub + o.delivery_fee - o.discount),
    deposit_required = round(greatest(0, v_sub + o.delivery_fee - o.discount) * v_pct / 100, 2)
  where o.id = p_order;
end $$;
revoke execute on function public.refresh_order_totals(uuid) from public, anon, authenticated;

-- the order may still be edited: not delivered, not cancelled
create or replace function public.assert_order_editable(p_order uuid) returns public.orders
language plpgsql security definer set search_path = public as $$
declare o public.orders;
begin
  if auth.uid() is null then raise exception 'auth_required' using errcode = '42501'; end if;
  if not public.has_permission('orders.manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if o.status in ('delivered','cancelled') then raise exception 'order_closed' using errcode = '22023'; end if;
  return o;
end $$;
revoke execute on function public.assert_order_editable(uuid) from public, anon, authenticated;

create or replace function public.assert_paid_covered(p_order uuid) returns numeric
language plpgsql security definer set search_path = public as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order;
  if o.total < o.amount_paid - o.amount_refunded then raise exception 'paid_exceeds_total' using errcode = '22023'; end if;
  return o.total;
end $$;
revoke execute on function public.assert_paid_covered(uuid) from public, anon, authenticated;

-- one order line: new (p_replace null) or rewritten in place (p_replace = the line to change)
drop function if exists public.insert_order_line(uuid, uuid, jsonb);
create or replace function public.insert_order_line(p_order uuid, p_customer uuid, it jsonb, p_replace uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  q jsonb; pr public.products; fb public.fabrics; mp public.measurement_profiles; s_old public.order_measurement_snapshots;
  vals jsonb; vals2 jsonb; missing text[]; qty int; v_item uuid; line jsonb; v_price numeric; v_design uuid; v_psnap jsonb; v_fsnap jsonb;
begin
  qty := coalesce((it->>'quantity')::int, 1);
  if qty < 1 or qty > 20 then raise exception 'invalid_quantity' using errcode = '22023'; end if;

  q := public.compute_item_price((it->>'product_id')::uuid, (it->>'fabric_id')::uuid, coalesce(it->'selections', '{}'::jsonb));
  -- price agreed with the client (staff only): replaces the catalogue price, which stays in the breakdown
  if nullif(btrim(coalesce(it->>'agreed_price', '')), '') is not null then
    if not public.has_permission('orders.manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
    v_price := round((it->>'agreed_price')::numeric, 2);
    if v_price < 0 or v_price > 1000000 then raise exception 'invalid_amount' using errcode = '22023'; end if;
    q := q || jsonb_build_object('computed_unit_price', q->'unit_price', 'unit_price', v_price, 'manual', true);
  end if;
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

  select jsonb_object_agg(v.definition_code, v.value_cm),
         jsonb_object_agg(v.definition_code, v.value2_cm) filter (where v.value2_cm is not null)
    into vals, vals2
    from public.measurement_values v
    join public.required_measurements(pr.id) d on d.code = v.definition_code
   where v.profile_id = mp.id;
  v_design := (select d.id from public.designs d where d.id = nullif(it->>'design_id','')::uuid and d.user_id = p_customer);
  v_psnap := jsonb_build_object('slug', pr.slug, 'name', pr.name, 'gender', pr.gender, 'parts', pr.parts,
                                'base_price', pr.base_price, 'production_days', pr.production_days);
  v_fsnap := jsonb_build_object('sku', fb.sku, 'name', fb.name, 'composition', fb.composition, 'weight_gsm', fb.weight_gsm,
                                'color_name', fb.color_name, 'color_hex', fb.color_hex, 'texture', fb.texture,
                                'price_supplement', fb.price_supplement);

  if p_replace is null then
    insert into public.order_items(order_id, product_id, product_snapshot, fabric_id, fabric_snapshot, quantity,
                                   unit_price, line_total, price_breakdown, design_id)
    values (p_order, pr.id, v_psnap, fb.id, v_fsnap, qty, (q->>'unit_price')::numeric, (q->>'unit_price')::numeric * qty, q, v_design)
    returning id into v_item;
  else
    v_item := p_replace;
    if not exists (select 1 from public.order_items where id = v_item and order_id = p_order) then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    update public.order_items set product_id = pr.id, product_snapshot = v_psnap, fabric_id = fb.id, fabric_snapshot = v_fsnap, quantity = qty,
           unit_price = (q->>'unit_price')::numeric, line_total = (q->>'unit_price')::numeric * qty, price_breakdown = q,
           design_id = coalesce(v_design, design_id)
     where id = v_item;
    delete from public.order_customizations where order_item_id = v_item;
  end if;
  for line in select * from jsonb_array_elements(q->'options') loop
    insert into public.order_customizations(order_item_id, option_code, option_name, value_code, value_name, text_value, price_supplement)
    values (v_item, line->>'option_code', line->'option_name', line->>'value_code', line->'value_name',
            line->>'text_value', (line->>'price_supplement')::numeric);
  end loop;

  -- measurements: an edited line keeps its snapshot (and the tailor's check) when the numbers did not change
  if p_replace is not null then
    select * into s_old from public.order_measurement_snapshots where order_item_id = v_item;
    if found and s_old.source_profile_id = mp.id and s_old.values_cm = coalesce(vals, '{}'::jsonb)
       and coalesce(s_old.values2_cm, '{}'::jsonb) = coalesce(vals2, '{}'::jsonb) then
      return jsonb_build_object('item_id', v_item, 'line_total', (q->>'unit_price')::numeric * qty, 'days', pr.production_days, 'measures', 'kept');
    end if;
    delete from public.order_measurement_snapshots where order_item_id = v_item;
  end if;
  insert into public.order_measurement_snapshots(order_item_id, source_profile_id, profile_name, gender, values_cm, values2_cm,
                                                 corrected_values_cm, corrected_values2_cm,
                                                 height_cm, fit_preference, status, verified_by, verified_at)
  values (v_item, mp.id, mp.name, mp.gender, coalesce(vals, '{}'::jsonb), vals2,
          -- the tailor's corrections follow the line when the same profile is kept (only for measurements still used)
          case when s_old.source_profile_id = mp.id then
            (select jsonb_object_agg(k, v) from jsonb_each(s_old.corrected_values_cm) e(k, v) where vals ? k) end,
          case when s_old.source_profile_id = mp.id then
            (select jsonb_object_agg(k, v) from jsonb_each(s_old.corrected_values2_cm) e(k, v) where vals ? k) end,
          mp.height_cm, mp.fit_preference,
          case when mp.is_verified then 'approved' else 'pending' end,
          case when mp.is_verified then mp.verified_by end,
          case when mp.is_verified then mp.verified_at end);

  return jsonb_build_object('item_id', v_item, 'line_total', (q->>'unit_price')::numeric * qty, 'days', pr.production_days,
                            'measures', case when p_replace is null then 'new' else 'updated' end);
end $$;
revoke execute on function public.insert_order_line(uuid, uuid, jsonb, uuid) from public, anon, authenticated;

-- staff change a piece of a saved order (same line: production tasks, notes and photos stay attached)
create or replace function public.staff_update_order_item(p_item uuid, p_piece jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare i public.order_items; o public.orders; r jsonb; v_total numeric; v_new text;
begin
  if jsonb_typeof(p_piece) is distinct from 'object' then raise exception 'invalid_items' using errcode = '22023'; end if;
  select * into i from public.order_items where id = p_item;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  o := public.assert_order_editable(i.order_id);
  if o.service = 'retouche' then raise exception 'order_locked' using errcode = '22023'; end if;
  if exists (select 1 from public.invoices where order_id = o.id) then raise exception 'invoice_issued' using errcode = '22023'; end if;
  perform public.check_button_closure(array(select x::uuid from jsonb_array_elements_text(coalesce(p_piece->'selections'->'values', '[]'::jsonb)) x));
  r := public.insert_order_line(o.id, o.customer_id, p_piece, p_item);
  perform public.refresh_order_totals(o.id);
  v_total := public.assert_paid_covered(o.id);
  select product_snapshot->'name'->>'fr' into v_new from public.order_items where id = p_item;
  insert into public.production_notes(order_id, order_item_id, author_id, kind, body)
  values (o.id, p_item, auth.uid(), 'note', 'Pièce modifiée : ' || coalesce(i.product_snapshot->'name'->>'fr', '—')
          || case when v_new is distinct from i.product_snapshot->'name'->>'fr' then ' → ' || coalesce(v_new, '—') else '' end
          || case when r->>'measures' = 'updated' then ' (mesures reprises de la fiche du client)' else '' end);
  return jsonb_build_object('item_id', p_item, 'order_id', o.id, 'total', v_total, 'measures', r->>'measures');
end $$;

-- staff correct a client's name and phone (and e-mail for a shop client without an account: an account's e-mail is its login)
create or replace function public.staff_update_client(p_id uuid, p_full_name text, p_phone text default null,
                                                      p_email text default null, p_notes text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  c public.profiles;
  v_name text := nullif(regexp_replace(btrim(coalesce(p_full_name, '')), '\s+', ' ', 'g'), '');
  v_phone text := left(nullif(btrim(coalesce(p_phone, '')), ''), 40);
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
begin
  if auth.uid() is null then raise exception 'auth_required' using errcode = '42501'; end if;
  if not (public.has_permission('orders.manage') or public.has_permission('measurements.manage')) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into c from public.profiles where id = p_id and role = 'customer' for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if v_name is null or length(v_name) > 120 then raise exception 'invalid_name' using errcode = '22023'; end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'invalid_email' using errcode = '22023'; end if;
  if c.is_walk_in then
    update public.profiles set full_name = v_name, phone = v_phone, email = v_email where id = p_id;
  else
    if v_email is not null and v_email is distinct from lower(c.email) then raise exception 'email_locked' using errcode = '22023'; end if;
    update public.profiles set full_name = v_name, phone = v_phone where id = p_id;
  end if;
  if p_notes is not null then
    update public.customer_profiles set notes = nullif(left(btrim(p_notes), 2000), '') where user_id = p_id;
  end if;
  -- open deliveries follow the new name / phone
  update public.orders set delivery_address = delivery_address || jsonb_build_object('recipient', v_name, 'phone', v_phone)
   where customer_id = p_id and delivery_address is not null and status not in ('delivered','cancelled');
end $$;

-- hand-over (pickup / delivery) and the order note
create or replace function public.staff_update_order_details(p_order uuid, p_delivery_method text, p_address text default null,
                                                             p_city text default null, p_notes text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare o public.orders; c public.profiles; v_fee numeric := 0; v_addr jsonb;
begin
  o := public.assert_order_editable(p_order);
  if p_delivery_method not in ('pickup','delivery') then raise exception 'invalid_delivery' using errcode = '22023'; end if;
  if p_delivery_method = 'delivery' then
    if nullif(btrim(coalesce(p_address, '')), '') is null or nullif(btrim(coalesce(p_city, '')), '') is null then
      raise exception 'invalid_address' using errcode = '22023';
    end if;
    select * into c from public.profiles where id = o.customer_id;
    v_fee := case when o.delivery_method = 'delivery' then o.delivery_fee else coalesce((public.setting('delivery_fee')->>'amount')::numeric, 0) end;
    v_addr := jsonb_build_object('recipient', c.full_name, 'phone', c.phone, 'line1', left(btrim(p_address), 300),
                                 'city', left(btrim(p_city), 80), 'country', 'MA');
  end if;
  if v_fee <> o.delivery_fee and exists (select 1 from public.invoices where order_id = o.id) then
    raise exception 'invoice_issued' using errcode = '22023';
  end if;
  update public.orders set delivery_method = p_delivery_method, delivery_address = v_addr, delivery_fee = v_fee,
         customer_notes = nullif(left(btrim(coalesce(p_notes, '')), 2000), '')
   where id = o.id;
  perform public.refresh_order_totals(o.id);
  return jsonb_build_object('order_id', o.id, 'total', public.assert_paid_covered(o.id));
end $$;

-- the jobs and prices of an alteration
create or replace function public.staff_update_retouche(p_order uuid, p_lines jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o public.orders; v_lines jsonb := '[]'::jsonb; v_ln jsonb; v_label text; v_price numeric;
begin
  o := public.assert_order_editable(p_order);
  if o.service <> 'retouche' then raise exception 'invalid_service' using errcode = '22023'; end if;
  if exists (select 1 from public.invoices where order_id = o.id) then raise exception 'invoice_issued' using errcode = '22023'; end if;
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
  end loop;
  update public.orders set retouche_lines = v_lines where id = o.id;
  perform public.refresh_order_totals(o.id);
  insert into public.production_notes(order_id, author_id, kind, body)
  values (o.id, auth.uid(), 'note', 'Retouche modifiée : ' || (select string_agg(l->>'label', ', ') from jsonb_array_elements(v_lines) l));
  return jsonb_build_object('order_id', o.id, 'total', public.assert_paid_covered(o.id));
end $$;

-- the journal shows who corrected a client's name or phone (orders are already in it)
drop trigger if exists audit_profiles_contact on public.profiles;
create trigger audit_profiles_contact after update of full_name, phone, email on public.profiles
  for each row when (new.role = 'customer') execute function public.audit_trigger();

revoke execute on function public.staff_update_order_item(uuid, jsonb) from public, anon;
grant execute on function public.staff_update_order_item(uuid, jsonb) to authenticated;
revoke execute on function public.staff_update_client(uuid, text, text, text, text) from public, anon;
grant execute on function public.staff_update_client(uuid, text, text, text, text) to authenticated;
revoke execute on function public.staff_update_order_details(uuid, text, text, text, text) from public, anon;
grant execute on function public.staff_update_order_details(uuid, text, text, text, text) to authenticated;
revoke execute on function public.staff_update_retouche(uuid, jsonb) from public, anon;
grant execute on function public.staff_update_retouche(uuid, jsonb) to authenticated;
