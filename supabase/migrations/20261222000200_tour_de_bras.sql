-- Shop's request: "Tour de bras" is the last measurement of LA VESTE (after Taille). Also kept in seed.sql.
update public.measurement_definitions set sort = sort + 1 where code like 'p\_%';
insert into public.measurement_definitions(code, genders, parts, name, instructions, illustration, min_cm, max_cm, typical_min_cm, typical_max_cm, sort) values
 ('v_tour_bras', '{men,women}', '{jacket}', '{"fr":"Tour de bras","ar":"محيط الذراع","en":"Upper arm"}',
  '{"fr":"Autour de la partie la plus large du haut du bras, bras détendu.","ar":"حول أعرض جزء من أعلى الذراع والذراع مرتخية.","en":"Around the widest part of the upper arm, arm relaxed."}','arm',0.1,999.9,null,null,8);

-- Clients measured before today do not have it: it is asked on the sheet but never blocks an order.
alter table public.measurement_definitions add column required boolean not null default true;
update public.measurement_definitions set required = false where code = 'v_tour_bras';

-- same function as in 20261216000100, only the "missing measurements" check now skips optional ones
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
   where d.required and not exists (select 1 from public.measurement_values v where v.profile_id = mp.id and v.definition_code = d.code);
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
