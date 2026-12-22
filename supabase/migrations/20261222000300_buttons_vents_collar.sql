-- Shop's request: "Boutonnage" (droit / croisé) becomes "Boutons", 1 to 4, and "Fentes" (1 or 2) comes right under it,
-- followed by a new "Col": simple, croisé, W or royal.
-- Switched off, not deleted: saved orders keep what was chosen, and /admin/options can switch things back on.
-- Straight or double-breasted is now told by the model ("Costume croisé...").
update public.customization_options set active = false where code = 'jacket_closure';
update public.customization_options set active = true where code = 'jacket_buttons';
update public.customization_values v set active = v.code in ('one', 'two', 'three', 'four')
  from public.customization_options o where o.id = v.option_id and o.code = 'jacket_buttons';
update public.customization_values v set active = v.code in ('single', 'double')
  from public.customization_options o where o.id = v.option_id and o.code = 'vent';

update public.customization_options set sort = 22 where code = 'vent';
insert into public.customization_options(code, part, name, input_type, required, sort) values
 ('jacket_collar', 'jacket', '{"fr":"Col","ar":"نوع الياقة","en":"Collar"}', 'single', true, 24)
on conflict (code) do nothing;
insert into public.customization_values(option_id, code, name, is_default, sort)
select o.id, v.code, v.name::jsonb, v.code = 'simple', v.sort
  from public.customization_options o, (values
   ('simple', '{"fr":"Simple","ar":"بسيطة","en":"Simple"}', 1),
   ('croise', '{"fr":"Croisé","ar":"متقاطعة","en":"Crossed"}', 2),
   ('w', '{"fr":"W","ar":"W","en":"W"}', 3),
   ('royal', '{"fr":"Royal","ar":"ملكية","en":"Royal"}', 4)) v(code, name, sort)
 where o.code = 'jacket_collar'
on conflict (option_id, code) do nothing;
-- every jacket model, except the mandarin ones: their collar is the model itself
insert into public.product_customization_options(product_id, option_id, sort)
select pco.product_id, c.id, pco.sort
  from public.product_customization_options pco
  join public.customization_options v on v.id = pco.option_id and v.code = 'vent'
  join public.customization_options c on c.code = 'jacket_collar'
  join public.products p on p.id = pco.product_id and p.slug !~ 'mandarin'
on conflict (product_id, option_id) do nothing;

-- per model: renumber the options so that the vents, then the collar, follow the buttons, whatever numbering the model form saved
with ranked as (
  select pco.product_id, pco.option_id, row_number() over (partition by pco.product_id
           order by case when o.code in ('vent', 'jacket_collar') then coalesce(b.sort, pco.sort) else pco.sort end, case o.code when 'vent' then 1 when 'jacket_collar' then 2 else 0 end, o.sort) * 10 as rk
    from public.product_customization_options pco
    join public.customization_options o on o.id = pco.option_id
    left join (select x.product_id, x.sort from public.product_customization_options x
                 join public.customization_options y on y.id = x.option_id and y.code = 'jacket_buttons') b on b.product_id = pco.product_id
)
update public.product_customization_options pco set sort = ranked.rk
  from ranked where ranked.product_id = pco.product_id and ranked.option_id = pco.option_id;

-- these two models are defined by their six buttons: a count from 1 to 4 would contradict the model on the workshop sheet
delete from public.product_customization_options pco using public.products p, public.customization_options o
 where p.id = pco.product_id and o.id = pco.option_id and o.code = 'jacket_buttons' and p.slug in ('double-breasted-6-suit', 'womens-double-breasted');

create or replace function public.compute_item_price(p_product uuid, p_fabric uuid, p_selections jsonb)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  pr public.products;
  fb public.fabrics;
  v_ids uuid[];
  opt record;
  val record;
  lines jsonb := '[]'::jsonb;
  supp numeric := 0;
  chosen int;
  txt text;
begin
  select * into pr from public.products where id = p_product and active;
  if not found then raise exception 'invalid_product' using errcode = '22023'; end if;

  select * into fb from public.fabrics where id = p_fabric and active and available;
  if not found then raise exception 'invalid_fabric' using errcode = '22023'; end if;
  if exists (select 1 from public.product_fabrics where product_id = pr.id)
     and not exists (select 1 from public.product_fabrics where product_id = pr.id and fabric_id = fb.id) then
    raise exception 'fabric_not_offered' using errcode = '22023';
  end if;

  select coalesce(array_agg(x::uuid), '{}') into v_ids
    from jsonb_array_elements_text(coalesce(p_selections->'values', '[]'::jsonb)) x;

  -- an option switched off since the choice was made (saved design, order queued offline, page left open) is ignored
  v_ids := array(select vid from unnest(v_ids) vid where not exists (
    select 1 from public.customization_values cv join public.customization_options co on co.id = cv.option_id
     where cv.id = vid and not co.active));

  -- every chosen value must belong to an active option linked to this product. A value withdrawn since ("Sans fente", "3 boutons roulé 2")
  -- is still accepted when it is sent: an order being corrected or queued offline keeps what the client asked for
  if exists (
    select 1 from unnest(v_ids) vid
    where not exists (
      select 1 from public.customization_values cv
      join public.customization_options co on co.id = cv.option_id and co.active
      join public.product_customization_options pco on pco.option_id = co.id and pco.product_id = pr.id
      where cv.id = vid)
  ) then
    raise exception 'invalid_option_value' using errcode = '22023';
  end if;

  for opt in
    select co.* from public.customization_options co
    join public.product_customization_options pco on pco.option_id = co.id and pco.product_id = pr.id
    where co.active order by pco.sort, co.sort
  loop
    if opt.input_type = 'text' then
      txt := nullif(btrim(coalesce(p_selections->'texts'->>opt.code, '')), '');
      if txt is null then
        if opt.required then raise exception 'missing_option: %', opt.code using errcode = '22023'; end if;
        continue;
      end if;
      if opt.max_length is not null and length(txt) > opt.max_length then
        raise exception 'text_too_long: %', opt.code using errcode = '22023';
      end if;
      lines := lines || jsonb_build_object('option_code', opt.code, 'option_name', opt.name,
               'text_value', txt, 'price_supplement', opt.price_supplement);
      supp := supp + opt.price_supplement;
      continue;
    end if;

    select count(*) into chosen from public.customization_values cv where cv.option_id = opt.id and cv.id = any(v_ids);
    if opt.input_type = 'single' and chosen > 1 then
      raise exception 'too_many_values: %', opt.code using errcode = '22023';
    end if;

    if chosen = 0 then
      -- fall back to the option's default value; required options without default must be chosen
      for val in select * from public.customization_values where option_id = opt.id and active and is_default order by sort limit 1 loop
        lines := lines || jsonb_build_object('option_code', opt.code, 'option_name', opt.name, 'value_id', val.id,
                 'value_code', val.code, 'value_name', val.name, 'price_supplement', val.price_supplement, 'defaulted', true);
        supp := supp + val.price_supplement;
        chosen := 1;
      end loop;
      if chosen = 0 and opt.required then
        raise exception 'missing_option: %', opt.code using errcode = '22023';
      end if;
      continue;
    end if;

    for val in select * from public.customization_values where option_id = opt.id and id = any(v_ids) order by sort loop
      lines := lines || jsonb_build_object('option_code', opt.code, 'option_name', opt.name, 'value_id', val.id,
               'value_code', val.code, 'value_name', val.name, 'price_supplement', val.price_supplement);
      supp := supp + val.price_supplement;
    end loop;
  end loop;

  return jsonb_build_object(
    'product_id', pr.id, 'fabric_id', fb.id, 'currency', pr.currency,
    'base_price', pr.base_price,
    'fabric_supplement', fb.price_supplement,
    'options_supplement', supp,
    'unit_price', pr.base_price + fb.price_supplement + supp,
    'options', lines,
    'production_days', pr.production_days
  );
end $$;

create or replace function public.staff_update_order_item(p_item uuid, p_piece jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare i public.order_items; o public.orders; r jsonb; v_total numeric; v_new text; v_kept public.order_customizations[];
begin
  if jsonb_typeof(p_piece) is distinct from 'object' then raise exception 'invalid_items' using errcode = '22023'; end if;
  select * into i from public.order_items where id = p_item;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  o := public.assert_order_editable(i.order_id);
  if o.service = 'retouche' then raise exception 'order_locked' using errcode = '22023'; end if;
  if exists (select 1 from public.invoices where order_id = o.id) then raise exception 'invoice_issued' using errcode = '22023'; end if;
  perform public.check_button_closure(array(select x::uuid from jsonb_array_elements_text(coalesce(p_piece->'selections'->'values', '[]'::jsonb)) x));
  -- choices made before an option was switched off (or taken off this model) stay on the piece: the workshop may already be cutting it
  select array_agg(c) into v_kept from public.order_customizations c
    join public.customization_options co on co.code = c.option_code
   where c.order_item_id = p_item and (not co.active or not exists (
     select 1 from public.product_customization_options pco where pco.option_id = co.id and pco.product_id = (p_piece->>'product_id')::uuid));
  r := public.insert_order_line(o.id, o.customer_id, p_piece, p_item);
  insert into public.order_customizations(order_item_id, option_code, option_name, value_code, value_name, text_value, price_supplement)
  select p_item, k.option_code, k.option_name, k.value_code, k.value_name, k.text_value, k.price_supplement
    from unnest(v_kept) k
    join public.customization_options co on co.code = k.option_code
    join public.order_items oi on oi.id = p_item
    join public.products pr on pr.id = oi.product_id and co.part = any(pr.parts)
   -- the closure (single / double-breasted) and its button count belong to the model: dropped when the model changes
   where k.option_code not in ('jacket_closure', 'jacket_buttons') or oi.product_id = i.product_id;
  perform public.refresh_order_totals(o.id);
  v_total := public.assert_paid_covered(o.id);
  select product_snapshot->'name'->>'fr' into v_new from public.order_items where id = p_item;
  insert into public.production_notes(order_id, order_item_id, author_id, kind, body)
  values (o.id, p_item, auth.uid(), 'note', 'Pièce modifiée : ' || coalesce(i.product_snapshot->'name'->>'fr', '—')
          || case when v_new is distinct from i.product_snapshot->'name'->>'fr' then ' → ' || coalesce(v_new, '—') else '' end
          || case when r->>'measures' = 'updated' then ' (mesures reprises de la fiche du client)' else '' end);
  return jsonb_build_object('item_id', p_item, 'order_id', o.id, 'total', v_total, 'measures', r->>'measures');
end $$;
