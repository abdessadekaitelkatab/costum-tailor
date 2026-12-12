-- Price agreed with each client (person, 2026-12-12: "kola client bch7al kanhsbo lih").
-- Staff may type the price of a piece when the order is taken, or change it later on the order page.
-- The catalogue price stays in the line's price breakdown (computed_unit_price) for reference.

create or replace function public.insert_order_line(p_order uuid, p_customer uuid, it jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  q jsonb; pr public.products; fb public.fabrics; mp public.measurement_profiles;
  vals jsonb; missing text[]; qty int; v_item uuid; line jsonb; v_price numeric;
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

-- change the price of one piece of a saved order (not once delivered / cancelled, nor once invoiced)
create or replace function public.set_item_price(p_item uuid, p_price numeric) returns jsonb
language plpgsql security definer set search_path = public as $$
declare i public.order_items; o public.orders; v_price numeric; v_total numeric;
begin
  if auth.uid() is null then raise exception 'auth_required' using errcode = '42501'; end if;
  if not public.has_permission('orders.manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into i from public.order_items where id = p_item;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  select * into o from public.orders where id = i.order_id for update;
  if o.status in ('delivered','cancelled') then raise exception 'price_locked' using errcode = '22023'; end if;
  if exists (select 1 from public.invoices where order_id = o.id) then raise exception 'invoice_issued' using errcode = '22023'; end if;
  v_price := round(p_price, 2);
  if v_price is null or v_price < 0 or v_price > 1000000 then raise exception 'invalid_amount' using errcode = '22023'; end if;
  if v_price = i.unit_price then return jsonb_build_object('order_id', o.id, 'total', o.total); end if;

  update public.order_items set unit_price = v_price, line_total = v_price * quantity,
    price_breakdown = coalesce(price_breakdown, '{}'::jsonb)
      || jsonb_build_object('computed_unit_price', coalesce(price_breakdown->'computed_unit_price', price_breakdown->'unit_price', to_jsonb(i.unit_price)),
                            'unit_price', v_price, 'manual', true)
  where id = p_item;
  perform public.refresh_order_totals(o.id);
  select total into v_total from public.orders where id = o.id;
  if v_total < o.amount_paid - o.amount_refunded then raise exception 'paid_exceeds_total' using errcode = '22023'; end if;
  insert into public.production_notes(order_id, author_id, kind, body)
  values (o.id, auth.uid(), 'note', 'Prix modifié : ' || coalesce(i.product_snapshot->'name'->>'fr', '—')
    || ' ' || round(i.unit_price, 2)::text || ' → ' || v_price::text || ' DH');
  return jsonb_build_object('order_id', o.id, 'total', v_total);
end $$;
revoke execute on function public.set_item_price(uuid, numeric) from public, anon;
grant execute on function public.set_item_price(uuid, numeric) to authenticated;

-- the journal keeps every price change
drop trigger if exists audit_order_items_price on public.order_items;
create trigger audit_order_items_price after update of unit_price on public.order_items for each row
  when (old.unit_price is distinct from new.unit_price) execute function public.audit_trigger();
