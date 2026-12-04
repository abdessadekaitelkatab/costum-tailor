-- COSTUM TAILOR · business logic (shared by web and mobile through RPC)

-- ---------- access to one order ----------
create or replace function public.can_access_order(p_order uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.orders o where o.id = p_order and o.customer_id = auth.uid())
      or public.has_permission('orders.view_all')
      or (public.has_permission('workshop.access') and exists (
            select 1 from public.production_tasks t where t.order_id = p_order and t.assigned_to = auth.uid()))
$$;

create or replace function public.is_order_staff(p_order uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_permission('orders.view_all')
      or (public.has_permission('workshop.access') and exists (
            select 1 from public.production_tasks t where t.order_id = p_order and t.assigned_to = auth.uid()))
$$;

create or replace function public.setting(p_key text) returns jsonb
language sql stable security definer set search_path = public as $$
  select value from public.settings where key = p_key
$$;

-- ---------- pricing engine ----------
-- p_selections = {"values": [uuid, ...], "texts": {"monogram": "AB"}}
-- Returns the full breakdown; raises on any invalid combination. Prices only ever come from the database.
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

  -- every chosen value must belong to an active option linked to this product
  if exists (
    select 1 from unnest(v_ids) vid
    where not exists (
      select 1 from public.customization_values cv
      join public.customization_options co on co.id = cv.option_id and co.active
      join public.product_customization_options pco on pco.option_id = co.id and pco.product_id = pr.id
      where cv.id = vid and cv.active)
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

-- public quote (anonymous visitors can price a design)
create or replace function public.price_quote(p_product uuid, p_fabric uuid, p_selections jsonb default '{}'::jsonb)
returns jsonb language sql stable security definer set search_path = public as $$
  select public.compute_item_price(p_product, p_fabric, coalesce(p_selections, '{}'::jsonb))
$$;

-- measurements required for a product, for a gender
create or replace function public.required_measurements(p_product uuid)
returns setof public.measurement_definitions
language sql stable security definer set search_path = public as $$
  select d.* from public.measurement_definitions d
  join public.products p on p.id = p_product
  where d.active and p.gender = any(d.genders) and d.parts && p.parts
  order by d.sort
$$;

-- ---------- place an order ----------
-- p_items: [{"product_id","fabric_id","selections","quantity","measurement_profile_id","design_id"}]
create or replace function public.place_order(
  p_items jsonb,
  p_delivery_method text,
  p_address_id uuid default null,
  p_payment_method text default 'in_store',
  p_notes text default null,
  p_locale text default 'fr'
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  it jsonb;
  q jsonb;
  pr public.products;
  fb public.fabrics;
  mp public.measurement_profiles;
  vals jsonb;
  missing text[];
  qty int;
  v_order uuid;
  v_item uuid;
  v_number text;
  v_sub numeric := 0;
  v_days int := 0;
  v_fee numeric := 0;
  v_total numeric;
  v_dep_pct numeric;
  v_addr jsonb;
  pm jsonb;
  line jsonb;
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
          case when p_locale in ('fr','ar','en') then p_locale else 'fr' end, v_fee)
  returning id into v_order;

  for it in select * from jsonb_array_elements(p_items) loop
    qty := coalesce((it->>'quantity')::int, 1);
    if qty < 1 or qty > 20 then raise exception 'invalid_quantity' using errcode = '22023'; end if;

    q := public.compute_item_price((it->>'product_id')::uuid, (it->>'fabric_id')::uuid, coalesce(it->'selections', '{}'::jsonb));
    select * into pr from public.products where id = (it->>'product_id')::uuid;
    select * into fb from public.fabrics where id = (it->>'fabric_id')::uuid;

    select * into mp from public.measurement_profiles where id = (it->>'measurement_profile_id')::uuid and user_id = uid;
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
    values (v_order, pr.id,
            jsonb_build_object('slug', pr.slug, 'name', pr.name, 'gender', pr.gender, 'parts', pr.parts,
                               'base_price', pr.base_price, 'production_days', pr.production_days),
            fb.id,
            jsonb_build_object('sku', fb.sku, 'name', fb.name, 'composition', fb.composition, 'weight_gsm', fb.weight_gsm,
                               'color_name', fb.color_name, 'color_hex', fb.color_hex, 'texture', fb.texture,
                               'price_supplement', fb.price_supplement),
            qty, (q->>'unit_price')::numeric, (q->>'unit_price')::numeric * qty, q,
            (select d.id from public.designs d where d.id = nullif(it->>'design_id','')::uuid and d.user_id = uid))
    returning id into v_item;

    for line in select * from jsonb_array_elements(q->'options') loop
      insert into public.order_customizations(order_item_id, option_code, option_name, value_code, value_name, text_value, price_supplement)
      values (v_item, line->>'option_code', line->'option_name', line->>'value_code', line->'value_name',
              line->>'text_value', (line->>'price_supplement')::numeric);
    end loop;

    insert into public.order_measurement_snapshots(order_item_id, source_profile_id, profile_name, gender, values_cm,
                                                   height_cm, fit_preference,
                                                   status, verified_by, verified_at)
    values (v_item, mp.id, mp.name, mp.gender, coalesce(vals, '{}'::jsonb), mp.height_cm, mp.fit_preference,
            case when mp.is_verified then 'approved' else 'pending' end,
            case when mp.is_verified then mp.verified_by end,
            case when mp.is_verified then mp.verified_at end);

    v_sub := v_sub + (q->>'unit_price')::numeric * qty;
    v_days := greatest(v_days, pr.production_days);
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

-- ---------- status workflow ----------
create or replace function public.transition_order(p_order uuid, p_to text, p_note text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  r text := public.current_role_code();
  tr public.order_status_transitions;
begin
  if auth.uid() is null then raise exception 'auth_required' using errcode = '42501'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found or not public.is_order_staff(p_order) then raise exception 'not_found' using errcode = '42501'; end if;

  select * into tr from public.order_status_transitions where from_status = o.status and to_status = p_to;
  if not found then raise exception 'invalid_transition: % -> %', o.status, p_to using errcode = '22023'; end if;
  if r <> 'super_admin' and not (r = any(tr.allowed_roles)) then
    raise exception 'not_allowed: transition' using errcode = '42501';
  end if;
  if p_to = 'measurements_approved' and exists (
       select 1 from public.order_items i join public.order_measurement_snapshots s on s.order_item_id = i.id
        where i.order_id = p_order and s.status <> 'approved') then
    raise exception 'measurements_not_approved' using errcode = '22023';
  end if;

  update public.orders set status = p_to,
         cancelled_reason = case when p_to = 'cancelled' then left(p_note, 1000) else cancelled_reason end
   where id = p_order;

  insert into public.production_status_history(order_id, from_status, to_status, changed_by, note)
  values (p_order, o.status, p_to, auth.uid(), left(p_note, 1000));

  insert into public.notifications(user_id, type, title, body, data)
  select o.customer_id, 'order_status', s.name, s.description,
         jsonb_build_object('order_id', o.id, 'order_number', o.order_number, 'status', s.code)
    from public.order_statuses s where s.code = p_to and s.notify_customer and s.customer_visible;
end $$;

-- statuses the current user may move this order to
create or replace function public.allowed_transitions(p_order uuid)
returns table(code text, name jsonb, sort int)
language sql stable security definer set search_path = public as $$
  select s.code, s.name, s.sort
  from public.orders o
  join public.order_status_transitions t on t.from_status = o.status
  join public.order_statuses s on s.code = t.to_status
  where o.id = p_order and public.is_order_staff(o.id)
    and (public.current_role_code() = 'super_admin' or public.current_role_code() = any(t.allowed_roles))
  order by s.sort
$$;

-- ---------- measurement verification by tailor / manager ----------
create or replace function public.review_measurements(p_snapshot uuid, p_status text, p_corrections jsonb default null, p_note text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare s public.order_measurement_snapshots; v_order uuid; k text; v numeric; d public.measurement_definitions;
begin
  if p_status not in ('approved','needs_review') then raise exception 'invalid_status' using errcode = '22023'; end if;
  select * into s from public.order_measurement_snapshots where id = p_snapshot;
  if not found then raise exception 'not_found' using errcode = '42501'; end if;
  select order_id into v_order from public.order_items where id = s.order_item_id;
  if not (public.has_permission('measurements.manage') or
          (public.has_permission('workshop.access') and public.is_order_staff(v_order))) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_corrections is not null then
    for k, v in select key, value::numeric from jsonb_each_text(p_corrections) loop
      select * into d from public.measurement_definitions where code = k;
      if not found or v < d.min_cm or v > d.max_cm then
        raise exception 'invalid_measurement: %', k using errcode = '22023';
      end if;
    end loop;
  end if;
  update public.order_measurement_snapshots
     set status = p_status,
         corrected_values_cm = case when p_corrections is null then corrected_values_cm
                                    else coalesce(corrected_values_cm, '{}'::jsonb) || p_corrections end,
         verified_by = auth.uid(), verified_at = now(), review_note = left(p_note, 2000)
   where id = p_snapshot;
  if p_status = 'needs_review' then
    insert into public.production_notes(order_id, order_item_id, author_id, kind, body)
    values (v_order, s.order_item_id, auth.uid(), 'measurement_issue', coalesce(nullif(p_note,''), 'Measurements need review'));
  end if;
end $$;

-- staff verifies a customer's saved profile
create or replace function public.verify_measurement_profile(p_profile uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_permission('measurements.manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
  update public.measurement_profiles set is_verified = true, verified_by = auth.uid(), verified_at = now() where id = p_profile;
end $$;

-- ---------- assignment ----------
create or replace function public.assign_order(p_order uuid, p_tailor uuid, p_due date default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.has_permission('orders.assign') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles p join public.role_permissions rp on rp.role = p.role
                  where p.id = p_tailor and rp.permission = 'workshop.access') then
    raise exception 'invalid_assignee' using errcode = '22023';
  end if;
  select id into v_id from public.production_tasks where order_id = p_order and order_item_id is null limit 1;
  if v_id is null then
    insert into public.production_tasks(order_id, assigned_to, assigned_by, due_date)
    values (p_order, p_tailor, auth.uid(), coalesce(p_due, (select estimated_completion from public.orders where id = p_order)))
    returning id into v_id;
  else
    update public.production_tasks set assigned_to = p_tailor, assigned_by = auth.uid(), due_date = coalesce(p_due, due_date)
     where id = v_id;
  end if;
  return v_id;
end $$;

-- ---------- payments ----------
create or replace function public.refresh_order_paid() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_order uuid := coalesce(new.order_id, old.order_id);
begin
  update public.orders o set
    amount_paid = coalesce((select sum(amount) from public.payments where order_id = v_order and status = 'succeeded' and kind <> 'refund'), 0),
    amount_refunded = coalesce((select sum(amount) from public.payments where order_id = v_order and status = 'succeeded' and kind = 'refund'), 0)
  where o.id = v_order;
  return coalesce(new, old);
end $$;
create trigger payments_refresh_paid after insert or update or delete on public.payments
  for each row execute function public.refresh_order_paid();

-- staff records an offline payment (cash, in-store card terminal, bank transfer) or refund
create or replace function public.record_payment(p_order uuid, p_kind text, p_method text, p_amount numeric,
                                                 p_reference text default null, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; o public.orders;
begin
  if not public.has_permission('payments.manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into o from public.orders where id = p_order;
  if not found then raise exception 'not_found' using errcode = '22023'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'invalid_amount' using errcode = '22023'; end if;
  if p_kind = 'refund' and p_amount > o.amount_paid - o.amount_refunded then raise exception 'refund_exceeds_paid' using errcode = '22023'; end if;
  if p_kind <> 'refund' and p_amount > o.total - (o.amount_paid - o.amount_refunded) then raise exception 'amount_exceeds_balance' using errcode = '22023'; end if;
  insert into public.payments(order_id, kind, method, amount, status, provider, provider_reference, recorded_by, note)
  values (p_order, p_kind, p_method, p_amount, 'succeeded', 'manual', nullif(p_reference, ''), auth.uid(), left(p_note, 1000))
  returning id into v_id;
  return v_id;
end $$;

-- issue (or return) the invoice for an order
create or replace function public.issue_invoice(p_order uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; o public.orders; p public.profiles;
begin
  if not public.has_permission('payments.manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
  select id into v_id from public.invoices where order_id = p_order;
  if v_id is not null then return v_id; end if;
  select * into o from public.orders where id = p_order;
  select * into p from public.profiles where id = o.customer_id;
  insert into public.invoices(order_id, invoice_number, subtotal, total, currency, billing)
  values (o.id, 'F' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.invoice_number_seq')::text, 5, '0'),
          o.subtotal + o.delivery_fee - o.discount, o.total, o.currency,
          jsonb_build_object('name', p.full_name, 'email', p.email, 'phone', p.phone, 'address', o.delivery_address))
  returning id into v_id;
  return v_id;
end $$;

-- ---------- appointments ----------
create or replace function public.available_slots(p_day date)
returns setof timestamptz
language plpgsql stable security definer set search_path = public as $$
declare bh public.business_hours; t timestamp; tz text := coalesce(public.setting('timezone')->>'name', 'Africa/Casablanca');
begin
  select * into bh from public.business_hours where weekday = extract(dow from p_day)::int;
  if not found or bh.opens is null or bh.closes is null or p_day < (now() at time zone tz)::date then return; end if;
  t := p_day + bh.opens;
  while t + make_interval(mins => bh.slot_minutes) <= p_day + bh.closes loop
    if (t at time zone tz) > now() + interval '2 hours'
       and not exists (select 1 from public.appointments a where a.starts_at = (t at time zone tz) and a.status in ('booked','confirmed')) then
      return next (t at time zone tz);
    end if;
    t := t + make_interval(mins => bh.slot_minutes);
  end loop;
end $$;

create or replace function public.book_appointment(p_starts timestamptz, p_kind text, p_order uuid default null, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; bh public.business_hours; tz text := coalesce(public.setting('timezone')->>'name', 'Africa/Casablanca');
begin
  if auth.uid() is null then raise exception 'auth_required' using errcode = '42501'; end if;
  if not exists (select 1 from public.available_slots((p_starts at time zone tz)::date) s where s = p_starts) then
    raise exception 'slot_unavailable' using errcode = '22023';
  end if;
  if p_order is not null and not exists (select 1 from public.orders where id = p_order and customer_id = auth.uid()) then
    raise exception 'invalid_order' using errcode = '22023';
  end if;
  if (select count(*) from public.appointments where customer_id = auth.uid() and status in ('booked','confirmed') and starts_at > now()) >= 3 then
    raise exception 'too_many_appointments' using errcode = '22023';
  end if;
  select * into bh from public.business_hours where weekday = extract(dow from (p_starts at time zone tz))::int;
  insert into public.appointments(customer_id, order_id, kind, starts_at, ends_at, customer_note)
  values (auth.uid(), p_order, p_kind, p_starts, p_starts + make_interval(mins => bh.slot_minutes), left(p_note, 1000))
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.cancel_my_appointment(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.appointments set status = 'cancelled'
   where id = p_id and customer_id = auth.uid() and status in ('booked','confirmed') and starts_at > now();
  if not found then raise exception 'not_found' using errcode = '22023'; end if;
end $$;

-- ---------- customer requests an alteration ----------
create or replace function public.request_alteration(p_order uuid, p_description text, p_item uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not exists (select 1 from public.orders where id = p_order and customer_id = auth.uid() and status not in ('cancelled')) then
    raise exception 'invalid_order' using errcode = '22023';
  end if;
  insert into public.alterations(order_id, order_item_id, requested_by, source, description)
  values (p_order, p_item, auth.uid(), 'customer', left(p_description, 4000)) returning id into v_id;
  return v_id;
end $$;

-- ---------- analytics ----------
create or replace function public.admin_stats(p_from date default (current_date - 365), p_to date default current_date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare res jsonb;
begin
  if not public.has_permission('analytics.view') then raise exception 'not_allowed' using errcode = '42501'; end if;
  with o as (
    select * from public.orders where created_at >= p_from and created_at < p_to + 1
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
    'customers', (select count(*) from public.profiles where role = 'customer'),
    'returning_customers', (select count(*) from (select customer_id from live group by customer_id having count(*) > 1) x),
    'avg_order_value', coalesce((select round(avg(total), 2) from live), 0),
    'cancellation_rate', case when (select count(*) from o) = 0 then 0 else round((select count(*) from o where status = 'cancelled')::numeric / (select count(*) from o), 4) end,
    'alteration_rate', case when (select count(*) from live) = 0 then 0 else round((select count(distinct order_id) from public.alterations a where a.order_id in (select id from live))::numeric / (select count(*) from live), 4) end,
    'avg_production_days', (select round(avg(extract(epoch from (h.created_at - o2.created_at)) / 86400)::numeric, 1)
                            from public.production_status_history h join o o2 on o2.id = h.order_id where h.to_status = 'ready'),
    'by_status', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) n from o group by status) x), '{}'::jsonb),
    'monthly', coalesce((select jsonb_agg(jsonb_build_object('month', m, 'orders', n, 'value', v) order by m)
                         from (select to_char(date_trunc('month', created_at), 'YYYY-MM') m, count(*) n, sum(total) v from live group by 1) x), '[]'::jsonb),
    'top_products', coalesce((select jsonb_agg(x) from (select i.product_snapshot->'name' name, i.product_snapshot->>'slug' slug, sum(i.quantity) qty, sum(i.line_total) value
                         from public.order_items i join live on live.id = i.order_id group by 1, 2 order by 3 desc limit 5) x), '[]'::jsonb),
    'top_fabrics', coalesce((select jsonb_agg(x) from (select i.fabric_snapshot->>'sku' sku, i.fabric_snapshot->'name' name, sum(i.quantity) qty
                         from public.order_items i join live on live.id = i.order_id group by 1, 2 order by 3 desc limit 5) x), '[]'::jsonb)
  ) into res;
  return res;
end $$;

-- staff directory used by assignment pickers (no sensitive fields)
create or replace function public.list_workshop_staff()
returns table(id uuid, full_name text, role text)
language sql stable security definer set search_path = public as $$
  select p.id, p.full_name, p.role from public.profiles p
  join public.role_permissions rp on rp.role = p.role and rp.permission = 'workshop.access'
  left join public.employee_profiles ep on ep.user_id = p.id
  where public.has_permission('orders.assign') and coalesce(ep.active, true)
  order by p.full_name
$$;
