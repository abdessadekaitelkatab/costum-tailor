-- Payments and advances received in euro or dollar (person, 2026-12-26: "zid liya other currencies f payments w deposit").
--   * Prices, totals and payments.amount stay in MAD, so balances, dashboard and month results do not change.
--   * A foreign payment also keeps what the client really gave (received_amount + received_currency) and the rate used.
--   * The rate is typed by staff at each payment; settings.fx_rates only pre-fills it.
--   * Rounding: when the converted amount passes the balance by less than one euro/dollar, the balance is taken.
alter table public.payments
  add column if not exists received_currency text,
  add column if not exists received_amount numeric(12,2),
  add column if not exists fx_rate numeric(10,4),
  add constraint payments_received_chk check (
    (received_currency is null and received_amount is null and fx_rate is null)
    or (received_currency is not null and received_amount is not null and fx_rate is not null
        and received_currency in ('EUR','USD') and received_amount > 0 and fx_rate between 1 and 100));

insert into public.settings(key, value, is_public) values ('fx_rates', '{}'::jsonb, false) on conflict (key) do nothing;

create or replace function public.is_foreign_currency(p_currency text) returns boolean
language plpgsql immutable set search_path = public as $$
begin
  if p_currency is null or p_currency = 'MAD' then return false; end if;
  if p_currency not in ('EUR','USD') then raise exception 'invalid_currency' using errcode = '22023'; end if;
  return true;
end $$;

-- p_room: the most this payment can be worth in MAD
create or replace function public.foreign_to_mad(p_amount numeric, p_rate numeric, p_room numeric) returns numeric
language plpgsql immutable set search_path = public as $$
declare v numeric;
begin
  if p_rate is null or p_rate < 1 or p_rate > 100 then raise exception 'invalid_rate' using errcode = '22023'; end if;
  v := round(round(p_amount, 2) * p_rate, 2);
  return case when p_room > 0 and v > p_room and v - p_room < p_rate then p_room else v end;
end $$;
revoke execute on function public.is_foreign_currency(text), public.foreign_to_mad(numeric, numeric, numeric) from public, anon;

-- same as before in MAD; with p_currency EUR/USD, p_amount is in that currency
drop function if exists public.record_payment(uuid, text, text, numeric, text, text);
create or replace function public.record_payment(p_order uuid, p_kind text, p_method text, p_amount numeric,
                                                 p_reference text default null, p_note text default null,
                                                 p_currency text default null, p_rate numeric default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; o public.orders; v_foreign boolean := public.is_foreign_currency(p_currency); v_amount numeric := p_amount; v_paid numeric;
begin
  if not public.has_permission('payments.manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into o from public.orders where id = p_order;
  if not found then raise exception 'not_found' using errcode = '22023'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'invalid_amount' using errcode = '22023'; end if;
  v_paid := o.amount_paid - o.amount_refunded;
  if v_foreign then v_amount := public.foreign_to_mad(p_amount, p_rate, case when p_kind = 'refund' then v_paid else o.total - v_paid end); end if;
  if p_kind = 'refund' and v_amount > v_paid then raise exception 'refund_exceeds_paid' using errcode = '22023'; end if;
  if p_kind <> 'refund' and v_amount > o.total - v_paid then raise exception 'amount_exceeds_balance' using errcode = '22023'; end if;
  insert into public.payments(order_id, kind, method, amount, status, provider, provider_reference, recorded_by, note, received_currency, received_amount, fx_rate)
  values (p_order, p_kind, p_method, v_amount, 'succeeded', 'manual', nullif(p_reference, ''), auth.uid(), left(p_note, 1000),
          case when v_foreign then p_currency end, case when v_foreign then round(p_amount, 2) end, case when v_foreign then p_rate end)
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.record_payment(uuid, text, text, numeric, text, text, text, numeric) from public, anon;
grant execute on function public.record_payment(uuid, text, text, numeric, text, text, text, numeric) to authenticated;

-- An order and its advance in euro or dollar, saved together or not at all.
-- p_args: the arguments of staff_place_order / staff_place_retouche (without the advance).
create or replace function public.staff_place_with_foreign_advance(p_service text, p_args jsonb, p_advance numeric, p_currency text, p_rate numeric)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb; v_order uuid; v_total numeric;
begin
  if not public.is_foreign_currency(p_currency) then raise exception 'invalid_currency' using errcode = '22023'; end if;
  if p_service = 'retouche' then
    r := public.staff_place_retouche(
      p_customer => (p_args->>'p_customer')::uuid, p_lines => p_args->'p_lines', p_payment_method => p_args->>'p_payment_method',
      p_notes => p_args->>'p_notes', p_locale => p_args->>'p_locale', p_delivery_method => p_args->>'p_delivery_method',
      p_delivery_address => p_args->>'p_delivery_address', p_delivery_city => p_args->>'p_delivery_city',
      p_fitting_at => (p_args->>'p_fitting_at')::timestamptz, p_due_at => (p_args->>'p_due_at')::timestamptz,
      p_advance => 0, p_atelier => p_args->>'p_atelier');
  elsif p_service = 'costume' then
    r := public.staff_place_order(
      p_customer => (p_args->>'p_customer')::uuid, p_items => p_args->'p_items', p_payment_method => p_args->>'p_payment_method',
      p_notes => p_args->>'p_notes', p_locale => p_args->>'p_locale', p_delivery_method => p_args->>'p_delivery_method',
      p_delivery_address => p_args->>'p_delivery_address', p_delivery_city => p_args->>'p_delivery_city',
      p_fitting_at => (p_args->>'p_fitting_at')::timestamptz, p_due_at => (p_args->>'p_due_at')::timestamptz,
      p_advance => 0);
  else raise exception 'invalid_service' using errcode = '22023'; end if;
  v_order := (r->>'order_id')::uuid;
  select total into v_total from public.orders where id = v_order;
  perform public.record_payment(v_order, case when round(p_advance * p_rate, 2) >= v_total then 'full' else 'deposit' end,
                                p_args->>'p_payment_method', p_advance, null, 'Avance à la commande', p_currency, p_rate);
  return r;
end $$;
revoke execute on function public.staff_place_with_foreign_advance(text, jsonb, numeric, text, numeric) from public, anon;
grant execute on function public.staff_place_with_foreign_advance(text, jsonb, numeric, text, numeric) to authenticated;

-- advance added or corrected later: same as 20261223000200, + currency and rate (back to MAD clears them)
drop function if exists public.staff_save_advance(uuid, numeric, text, date, uuid);
create or replace function public.staff_save_advance(p_order uuid, p_amount numeric, p_method text, p_day date default null, p_payment uuid default null,
                                                     p_currency text default null, p_rate numeric default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  o public.orders; p public.payments; s public.payments;
  c_settled constant text := 'Reste payé à la livraison';   -- note written by settle_on_delivery
  v_today date := (now() at time zone 'Africa/Casablanca')::date;
  v_amount numeric := round(p_amount, 2); v_old numeric := 0; v_at timestamptz; v_rest numeric; v_others boolean;
  v_foreign boolean := public.is_foreign_currency(p_currency); v_room numeric;
begin
  if auth.uid() is null then raise exception 'auth_required' using errcode = '42501'; end if;
  if not public.has_permission('payments.manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if v_amount is null or v_amount < 0 or v_amount > 1000000 or (v_amount = 0 and p_payment is null) then
    raise exception 'invalid_amount' using errcode = '22023';
  end if;
  if p_day is not null and (p_day > v_today or p_day < date '2015-01-01') then raise exception 'invalid_date' using errcode = '22023'; end if;

  if p_payment is not null then
    select * into p from public.payments where id = p_payment and order_id = o.id for update;
    if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
    -- refunds, online payments and the automatic line of the delivery are not advances
    if p.kind = 'refund' or p.status <> 'succeeded' or p.provider is distinct from 'manual' or p.note is not distinct from c_settled then
      raise exception 'not_allowed' using errcode = '42501';
    end if;
    v_old := p.amount;
  end if;
  if v_foreign and v_amount > 0 then
    -- what is still owed without this payment (the line written at the delivery gives way to it)
    v_room := o.total + o.amount_refunded - coalesce((select sum(x.amount) from public.payments x
      where x.order_id = o.id and x.status = 'succeeded' and x.kind <> 'refund' and x.id is distinct from p_payment
        and not (o.status = 'delivered' and x.note is not distinct from c_settled)), 0);
    v_amount := public.foreign_to_mad(v_amount, p_rate, v_room);
  end if;
  if p_method is null or (p_method not in ('cash','card_terminal','bank_transfer','cheque','cash_on_delivery','in_store') and p_method is distinct from p.method) then
    raise exception 'payment_method_unavailable' using errcode = '22023';
  end if;
  -- the hour is kept while the day does not change
  v_at := case when p_day is null or p_day = (coalesce(p.created_at, now()) at time zone 'Africa/Casablanca')::date then coalesce(p.created_at, now())
               else (p_day + time '12:00') at time zone 'Africa/Casablanca' end;

  if o.status = 'delivered' and v_amount <> v_old then
    select * into s from public.payments where order_id = o.id and note = c_settled and status = 'succeeded' and kind <> 'refund'
     order by created_at desc limit 1 for update;
    v_rest := coalesce(s.amount, 0) - (v_amount - v_old);
    if s.id is not null and v_rest <= 0 then
      delete from public.payments where id = s.id;
    elsif s.id is not null then
      update public.payments set amount = v_rest where id = s.id;
    elsif v_rest > 0 then
      insert into public.payments(order_id, kind, method, amount, status, provider, recorded_by, note, created_at)
      values (o.id, 'balance', 'in_store', v_rest, 'succeeded', 'manual', auth.uid(), c_settled,
              coalesce((select max(h.created_at) from public.production_status_history h where h.order_id = o.id and h.to_status = 'delivered'), now()));
    end if;
  end if;

  if v_amount = 0 then
    delete from public.payments where id = p.id;
  elsif p.id is not null then
    update public.payments set amount = v_amount, method = p_method, created_at = v_at,
      received_currency = case when v_foreign then p_currency end, received_amount = case when v_foreign then round(p_amount, 2) end,
      fx_rate = case when v_foreign then p_rate end where id = p.id;
  else
    insert into public.payments(order_id, kind, method, amount, status, provider, recorded_by, note, created_at, received_currency, received_amount, fx_rate)
    values (o.id, 'deposit', p_method, v_amount, 'succeeded', 'manual', auth.uid(), 'Avance', v_at,
            case when v_foreign then p_currency end, case when v_foreign then round(p_amount, 2) end, case when v_foreign then p_rate end)
    returning * into p;
  end if;

  -- "full" only when this one payment covers everything
  if v_amount > 0 and p.kind in ('deposit','full') then
    v_others := exists (select 1 from public.payments where order_id = o.id and id <> p.id and status = 'succeeded' and kind <> 'refund');
    update public.payments set kind = case when v_amount >= o.total and not v_others then 'full' else 'deposit' end where id = p.id;
  end if;
  update public.payments x set kind = case when exists (select 1 from public.payments y where y.order_id = o.id and y.id <> x.id and y.status = 'succeeded' and y.kind <> 'refund')
                                           then 'balance' else 'full' end
   where x.order_id = o.id and x.note = c_settled and x.kind <> 'refund';

  select * into o from public.orders where id = o.id;
  if o.amount_paid - o.amount_refunded > o.total then raise exception 'amount_exceeds_balance' using errcode = '22023'; end if;
  if o.amount_paid < o.amount_refunded then raise exception 'refund_exceeds_paid' using errcode = '22023'; end if;
  return jsonb_build_object('order_id', o.id, 'paid', o.amount_paid - o.amount_refunded, 'rest', greatest(0, o.total - (o.amount_paid - o.amount_refunded)));
end $$;
revoke execute on function public.staff_save_advance(uuid, numeric, text, date, uuid, text, numeric) from public, anon;
grant execute on function public.staff_save_advance(uuid, numeric, text, date, uuid, text, numeric) to authenticated;

-- cash desk: euro and dollar notes are counted apart, never in the dirhams expected in the till
create or replace function public.cash_summary(p_atelier text, p_day date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare res jsonb;
begin
  if not (public.has_permission('payments.view') or public.has_permission('payments.manage')) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_atelier is null or p_atelier not in ('casablanca', 'agadir') then raise exception 'invalid_atelier' using errcode = '22023'; end if;
  with pay as (
    select case when p.method in ('cash', 'in_store', 'cash_on_delivery') then 'cash'
                when p.method in ('card_terminal', 'bank_transfer', 'cheque') then p.method else 'other' end m,
           case when p.kind = 'refund' then -p.amount else p.amount end amt, p.kind,
           p.received_currency cur, case when p.kind = 'refund' then -p.received_amount else p.received_amount end got
      from public.payments p join public.orders o on o.id = p.order_id
     where p.status = 'succeeded' and o.atelier = p_atelier
       and (p.created_at at time zone 'Africa/Casablanca')::date = p_day
  ), ex as (
    select e.method m, e.amount from public.expenses e where e.atelier = p_atelier and e.spent_on = p_day
  )
  select jsonb_build_object(
    'in', coalesce((select jsonb_object_agg(m, s) from (select m, sum(amt) s from pay group by m) x), '{}'::jsonb),
    'in_total', coalesce((select sum(amt) from pay), 0),
    'refunds', coalesce((select sum(-amt) from pay where kind = 'refund'), 0),
    'payments', (select count(*) from pay where kind <> 'refund'),
    'out', coalesce((select jsonb_object_agg(m, s) from (select m, sum(amount) s from ex group by m) x), '{}'::jsonb),
    'out_total', coalesce((select sum(amount) from ex), 0),
    'expected_cash', coalesce((select sum(amt) from pay where m = 'cash' and cur is null), 0) - coalesce((select sum(amount) from ex where m = 'cash'), 0),
    'foreign_cash', coalesce((select jsonb_object_agg(cur, s) from (select cur, sum(got) s from pay where m = 'cash' and cur is not null group by cur having sum(got) <> 0) x), '{}'::jsonb)
  ) into res;
  return res;
end $$;

-- receipt data: same as 20261223000100, + what was received on each payment
create or replace function public.order_receipt(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'order', jsonb_build_object('id', o.id, 'order_number', o.order_number, 'created_at', o.created_at, 'fitting_at', o.fitting_at,
      'due_at', o.due_at, 'estimated_completion', o.estimated_completion, 'subtotal', o.subtotal, 'discount', o.discount,
      'delivery_fee', o.delivery_fee, 'total', o.total, 'paid', o.amount_paid - o.amount_refunded,
      'payment_method', o.payment_method, 'delivery_method', o.delivery_method, 'delivery_address', o.delivery_address,
      'customer_notes', o.customer_notes, 'status', o.status, 'token', o.receipt_token,
      'atelier', o.atelier, 'service', o.service, 'make', o.make, 'retouche_lines', o.retouche_lines, 'group_label', o.group_label),
    'customer', jsonb_build_object('full_name', p.full_name, 'phone', p.phone, 'email', p.email,
      'claim_code', case when p.is_walk_in then p.claim_code end),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'product', i.product_snapshot->'name', 'parts', i.product_snapshot->'parts', 'fabric', i.fabric_snapshot->'name',
        'sku', i.fabric_snapshot->>'sku', 'quantity', i.quantity, 'line_total', i.line_total, 'catalog_model', i.catalog_model,
        'profile', (select s.profile_name from public.order_measurement_snapshots s where s.order_item_id = i.id limit 1),
        'details', coalesce((select jsonb_agg(jsonb_build_object('part', coalesce(co.part, 'extras'), 'option', c.option_name,
              'value', c.value_name, 'text', c.text_value) order by coalesce(co.sort, 999))
            from public.order_customizations c left join public.customization_options co on co.code = c.option_code
           where c.order_item_id = i.id), '[]'::jsonb)) order by i.created_at)
      from public.order_items i where i.order_id = o.id), '[]'::jsonb),
    'taken_by', (select s.full_name from public.profiles s join public.roles r on r.code = s.role
                  where s.id = o.created_by and r.is_staff),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('amount', pm.amount, 'method', pm.method, 'kind', pm.kind, 'at', pm.created_at,
                  'received_currency', pm.received_currency, 'received_amount', pm.received_amount)
                  order by pm.created_at)
               from public.payments pm where pm.order_id = o.id and pm.status = 'succeeded' and pm.kind <> 'refund'), '[]'::jsonb),
    'atelier_contact', coalesce(public.setting('atelier_contacts') -> o.atelier, '{}'::jsonb),
    'company', coalesce(public.setting('company'), '{}'::jsonb),
    'contact', coalesce(public.setting('contact'), '{}'::jsonb))
  from public.orders o join public.profiles p on p.id = o.customer_id
  where o.receipt_token = p_token and length(p_token) >= 32;
$$;
revoke execute on function public.order_receipt(text) from public;
grant execute on function public.order_receipt(text) to anon, authenticated;
