-- The advance (avance) of any order can be added or corrected later, old orders included
-- (person, 2026-12-23: "option dial avance momkin n3dlouha f all orders l9dam w jdad").
--   * p_payment null: a new advance; otherwise that payment is corrected (amount, method, day). Amount 0 removes it.
--   * Works in every status and with an invoice (an invoice never depends on what was paid).
--   * A delivered order stays fully paid: the "rest paid on delivery" line moves by the same amount.
--   * The client can never have paid more than the total, nor less than what was refunded.
-- Every change is in the journal (audit_payments).
create or replace function public.staff_save_advance(p_order uuid, p_amount numeric, p_method text, p_day date default null, p_payment uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  o public.orders; p public.payments; s public.payments;
  c_settled constant text := 'Reste payé à la livraison';   -- note written by settle_on_delivery
  v_today date := (now() at time zone 'Africa/Casablanca')::date;
  v_amount numeric := round(p_amount, 2); v_old numeric := 0; v_at timestamptz; v_rest numeric; v_others boolean;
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
    update public.payments set amount = v_amount, method = p_method, created_at = v_at where id = p.id;
  else
    insert into public.payments(order_id, kind, method, amount, status, provider, recorded_by, note, created_at)
    values (o.id, 'deposit', p_method, v_amount, 'succeeded', 'manual', auth.uid(), 'Avance', v_at)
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
revoke execute on function public.staff_save_advance(uuid, numeric, text, date, uuid) from public, anon;
grant execute on function public.staff_save_advance(uuid, numeric, text, date, uuid) to authenticated;
