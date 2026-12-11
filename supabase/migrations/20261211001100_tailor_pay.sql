-- Lot 4 (2026-12-11): tailors paid by the piece. Pieces of an order are assigned to tailors; when a task is done
-- (or the order becomes ready) the tailor earns the piece rate of the time (machine or hand made); advances and
-- payouts are recorded and paid out of the till as salary expenses.

-- ---------- rates ----------
create table if not exists public.tailor_rates (
  piece text primary key check (piece in ('jacket', 'trousers', 'waistcoat', 'shirt')),
  machine numeric(10,2) not null default 0 check (machine >= 0),
  handmade numeric(10,2) not null default 0 check (handmade >= 0),
  updated_at timestamptz not null default now()
);
insert into public.tailor_rates(piece) values ('jacket'), ('trousers'), ('waistcoat'), ('shirt') on conflict do nothing;
insert into public.settings(key, value, is_public) values ('retouche_tailor_percent', '{"percent":0}', false) on conflict (key) do nothing;
alter table public.tailor_rates enable row level security;
create policy tailor_rates_read on public.tailor_rates for select to authenticated using (public.is_staff());
create policy tailor_rates_write on public.tailor_rates for update to authenticated
  using (public.has_permission('payments.manage') or public.has_permission('employees.manage'))
  with check (public.has_permission('payments.manage') or public.has_permission('employees.manage'));
revoke all on public.tailor_rates from anon, authenticated;
grant select on public.tailor_rates to authenticated;
grant update (machine, handmade) on public.tailor_rates to authenticated;
create trigger audit_tailor_rates after insert or update or delete on public.tailor_rates for each row execute function public.audit_trigger();

-- ---------- which pieces a task covers (null = the whole order) ----------
alter table public.production_tasks add column if not exists pieces text[];
alter table public.production_tasks add column if not exists done_at timestamptz;

-- ---------- earnings, advances, payouts ----------
create table if not exists public.tailor_payouts (
  id uuid primary key default gen_random_uuid(),
  tailor_id uuid not null references public.profiles(id) on delete restrict,
  upto date not null,
  gross numeric(12,2) not null,
  advances numeric(12,2) not null,
  net numeric(12,2) not null,
  method text not null check (method in ('cash', 'card_terminal', 'bank_transfer', 'cheque')),
  atelier text not null check (atelier in ('casablanca', 'agadir')),
  expense_id uuid references public.expenses(id) on delete set null,
  note text,
  created_by uuid references public.profiles(id) on delete set null,
  paid_at timestamptz not null default now()
);
create table if not exists public.tailor_earnings (
  id uuid primary key default gen_random_uuid(),
  tailor_id uuid not null references public.profiles(id) on delete restrict,
  task_id uuid unique references public.production_tasks(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null,
  order_number text,
  lines jsonb not null default '[]'::jsonb,   -- [{piece, qty, rate, amount}]
  amount numeric(12,2) not null,
  earned_on date not null default ((now() at time zone 'Africa/Casablanca')::date),
  payout_id uuid references public.tailor_payouts(id) on delete restrict,
  created_at timestamptz not null default now()
);
create index if not exists tailor_earnings_open_idx on public.tailor_earnings(tailor_id) where payout_id is null;
create table if not exists public.tailor_advances (
  id uuid primary key default gen_random_uuid(),
  tailor_id uuid not null references public.profiles(id) on delete restrict,
  amount numeric(12,2) not null check (amount > 0),
  given_on date not null default ((now() at time zone 'Africa/Casablanca')::date),
  method text not null default 'cash' check (method in ('cash', 'card_terminal', 'bank_transfer', 'cheque')),
  atelier text not null check (atelier in ('casablanca', 'agadir')),
  expense_id uuid references public.expenses(id) on delete set null,
  note text,
  payout_id uuid references public.tailor_payouts(id) on delete restrict,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
do $$ declare t text; begin
  foreach t in array array['tailor_payouts', 'tailor_earnings', 'tailor_advances'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (tailor_id = auth.uid() or public.has_permission(''payments.manage'') or public.has_permission(''employees.manage''))', t || '_read', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_trigger()', 'audit_' || t, t);
  end loop;
end $$;

-- ---------- earning computed when a task is done ----------
create or replace function public.compute_task_earning(p_task uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare k public.production_tasks; o public.orders; lines jsonb := '[]'::jsonb; it record; pc text; r public.tailor_rates; rate numeric; pct numeric;
begin
  select * into k from public.production_tasks where id = p_task;
  select * into o from public.orders where id = k.order_id;
  if o.service = 'retouche' then
    pct := coalesce((public.setting('retouche_tailor_percent')->>'percent')::numeric, 0);
    if k.pieces is null or 'retouche' = any(k.pieces) then
      lines := jsonb_build_array(jsonb_build_object('piece', 'retouche', 'qty', 1, 'rate', pct, 'amount', round(o.subtotal * pct / 100, 2)));
    end if;
  else
    for it in select i.quantity, i.product_snapshot->'parts' parts from public.order_items i where i.order_id = o.id loop
      for pc in select jsonb_array_elements_text(coalesce(it.parts, '[]'::jsonb)) loop
        if k.pieces is null or pc = any(k.pieces) then
          select * into r from public.tailor_rates where piece = pc;
          rate := case when o.make = 'handmade' then coalesce(r.handmade, 0) else coalesce(r.machine, 0) end;
          lines := lines || jsonb_build_object('piece', pc, 'qty', it.quantity, 'rate', rate, 'amount', rate * it.quantity);
        end if;
      end loop;
    end loop;
  end if;
  return jsonb_build_object('lines', lines, 'amount', coalesce((select sum((x->>'amount')::numeric) from jsonb_array_elements(lines) x), 0));
end $$;
revoke execute on function public.compute_task_earning(uuid) from public, anon, authenticated;

create or replace function public.task_done_earning() returns trigger
language plpgsql security definer set search_path = public as $$
declare e jsonb;
begin
  if new.status = 'done' and (tg_op = 'INSERT' or old.status is distinct from 'done') then
    new.done_at := now();
  elsif new.status <> 'done' then
    new.done_at := null;
  end if;
  return new;
end $$;
drop trigger if exists task_done_stamp on public.production_tasks;
create trigger task_done_stamp before insert or update of status on public.production_tasks
  for each row execute function public.task_done_earning();

create or replace function public.task_done_after() returns trigger
language plpgsql security definer set search_path = public as $$
declare e jsonb;
begin
  if new.status = 'done' and new.assigned_to is not null and (tg_op = 'INSERT' or old.status is distinct from 'done' or old.assigned_to is distinct from new.assigned_to) then
    delete from public.tailor_earnings where task_id = new.id and payout_id is null;
    if not exists (select 1 from public.tailor_earnings where task_id = new.id) then
      e := public.compute_task_earning(new.id);
      insert into public.tailor_earnings(tailor_id, task_id, order_id, order_number, lines, amount)
      select new.assigned_to, new.id, new.order_id, o.order_number, e->'lines', (e->>'amount')::numeric from public.orders o where o.id = new.order_id;
    end if;
  elsif tg_op = 'UPDATE' and new.status <> 'done' and old.status = 'done' then
    delete from public.tailor_earnings where task_id = new.id and payout_id is null; -- reopened: not earned (yet)
  end if;
  return new;
end $$;
drop trigger if exists task_done_earn on public.production_tasks;
create trigger task_done_earn after insert or update of status, assigned_to on public.production_tasks
  for each row execute function public.task_done_after();

-- an order that reaches "ready" closes its open tasks (the tailors' pieces are finished)
create or replace function public.order_ready_tasks() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('ready', 'shipped', 'delivered') and old.status not in ('ready', 'shipped', 'delivered') then
    update public.production_tasks set status = 'done' where order_id = new.id and status <> 'done' and assigned_to is not null;
  end if;
  return new;
end $$;
drop trigger if exists order_ready_tasks on public.orders;
create trigger order_ready_tasks after update of status on public.orders for each row execute function public.order_ready_tasks();

-- ---------- assign pieces of an order to a tailor (one task per tailor and order) ----------
create or replace function public.assign_pieces(p_order uuid, p_tailor uuid, p_pieces text[] default null, p_due date default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_pieces text[]; v_all text[];
begin
  if not public.has_permission('orders.assign') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.orders where id = p_order) then raise exception 'not_found' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.profiles p join public.role_permissions rp on rp.role = p.role
                  where p.id = p_tailor and rp.permission = 'workshop.access') then
    raise exception 'invalid_assignee' using errcode = '22023';
  end if;
  v_pieces := case when p_pieces is null or cardinality(p_pieces) = 0 then null else (select array_agg(distinct x) from unnest(p_pieces) x) end;
  if v_pieces is not null and not v_pieces <@ array['jacket', 'trousers', 'waistcoat', 'shirt', 'retouche'] then
    raise exception 'invalid_items' using errcode = '22023';
  end if;
  -- the old single "whole order" task becomes this tailor's task when it had nobody or the same tailor
  select id into v_id from public.production_tasks where order_id = p_order and assigned_to = p_tailor and status <> 'done' limit 1;
  if v_id is null then
    select id into v_id from public.production_tasks where order_id = p_order and assigned_to is null and status <> 'done' limit 1;
  end if;
  -- a piece belongs to one tailor: take it away from the other open tasks of the order
  if v_pieces is not null then
    select case when o.service = 'retouche' then array['retouche'] else coalesce((select array_agg(distinct p) from public.order_items i,
             jsonb_array_elements_text(i.product_snapshot->'parts') p where i.order_id = p_order), '{}') end
      into v_all from public.orders o where o.id = p_order;
    update public.production_tasks t set pieces = coalesce((select array_agg(x) from unnest(coalesce(t.pieces, v_all)) x where not x = any(v_pieces)), '{}')
     where t.order_id = p_order and t.status <> 'done' and t.id is distinct from v_id;
  else
    delete from public.production_tasks t where t.order_id = p_order and t.status <> 'done' and t.id is distinct from v_id
      and not exists (select 1 from public.tailor_earnings e where e.task_id = t.id);
  end if;
  delete from public.production_tasks t where t.order_id = p_order and t.status <> 'done' and t.id is distinct from v_id
    and t.pieces is not null and cardinality(t.pieces) = 0;
  if v_id is null then
    insert into public.production_tasks(order_id, assigned_to, assigned_by, due_date, pieces)
    values (p_order, p_tailor, auth.uid(), coalesce(p_due, (select estimated_completion from public.orders where id = p_order)), v_pieces)
    returning id into v_id;
  else
    update public.production_tasks set assigned_to = p_tailor, assigned_by = auth.uid(), due_date = coalesce(p_due, due_date), pieces = v_pieces where id = v_id;
  end if;
  return v_id;
end $$;
revoke execute on function public.assign_pieces(uuid, uuid, text[], date) from public, anon;
grant execute on function public.assign_pieces(uuid, uuid, text[], date) to authenticated;

-- ---------- money: advance, payout ----------
create or replace function public.give_tailor_advance(p_tailor uuid, p_amount numeric, p_atelier text, p_method text default 'cash', p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_exp uuid; v_name text;
begin
  if not public.has_permission('payments.manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_amount is null or p_amount <= 0 or p_amount >= 1000000 then raise exception 'invalid_amount' using errcode = '22023'; end if;
  if p_atelier is null or p_atelier not in ('casablanca', 'agadir') then raise exception 'invalid_atelier' using errcode = '22023'; end if;
  if p_method not in ('cash', 'card_terminal', 'bank_transfer', 'cheque') then raise exception 'invalid_amount' using errcode = '22023'; end if;
  select coalesce(full_name, email, '') into v_name from public.profiles where id = p_tailor;
  if not found then raise exception 'invalid_assignee' using errcode = '22023'; end if;
  insert into public.expenses(atelier, category, label, amount, method, note, created_by)
  values (p_atelier, 'salaries', left('Avance · ' || v_name, 200), round(p_amount, 2), p_method, nullif(left(btrim(coalesce(p_note, '')), 1000), ''), auth.uid())
  returning id into v_exp;
  insert into public.tailor_advances(tailor_id, amount, method, atelier, expense_id, note, created_by)
  values (p_tailor, round(p_amount, 2), p_method, p_atelier, v_exp, nullif(left(btrim(coalesce(p_note, '')), 1000), ''), auth.uid())
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.give_tailor_advance(uuid, numeric, text, text, text) from public, anon;
grant execute on function public.give_tailor_advance(uuid, numeric, text, text, text) to authenticated;

create or replace function public.pay_tailor(p_tailor uuid, p_upto date, p_atelier text, p_method text default 'cash', p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_gross numeric; v_adv numeric; v_exp uuid; v_name text;
begin
  if not public.has_permission('payments.manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_atelier is null or p_atelier not in ('casablanca', 'agadir') then raise exception 'invalid_atelier' using errcode = '22023'; end if;
  if p_method not in ('cash', 'card_terminal', 'bank_transfer', 'cheque') then raise exception 'invalid_amount' using errcode = '22023'; end if;
  if p_upto is null or p_upto > (now() at time zone 'Africa/Casablanca')::date then raise exception 'invalid_date' using errcode = '22023'; end if;
  select coalesce(full_name, email, '') into v_name from public.profiles where id = p_tailor;
  if not found then raise exception 'invalid_assignee' using errcode = '22023'; end if;
  select coalesce(sum(amount), 0) into v_gross from public.tailor_earnings where tailor_id = p_tailor and payout_id is null and earned_on <= p_upto;
  select coalesce(sum(amount), 0) into v_adv from public.tailor_advances where tailor_id = p_tailor and payout_id is null and given_on <= p_upto;
  if v_gross <= 0 then raise exception 'invalid_amount' using errcode = '22023'; end if;
  if v_adv > v_gross then raise exception 'amount_exceeds_balance' using errcode = '22023'; end if;
  insert into public.tailor_payouts(tailor_id, upto, gross, advances, net, method, atelier, note, created_by)
  values (p_tailor, p_upto, v_gross, v_adv, v_gross - v_adv, p_method, p_atelier, nullif(left(btrim(coalesce(p_note, '')), 1000), ''), auth.uid())
  returning id into v_id;
  update public.tailor_earnings set payout_id = v_id where tailor_id = p_tailor and payout_id is null and earned_on <= p_upto;
  update public.tailor_advances set payout_id = v_id where tailor_id = p_tailor and payout_id is null and given_on <= p_upto;
  if v_gross - v_adv > 0 then
    insert into public.expenses(atelier, category, label, amount, method, note, created_by)
    values (p_atelier, 'salaries', left('Paie · ' || v_name, 200), v_gross - v_adv, p_method, nullif(left(btrim(coalesce(p_note, '')), 1000), ''), auth.uid())
    returning id into v_exp;
    update public.tailor_payouts set expense_id = v_exp where id = v_id;
  end if;
  return v_id;
end $$;
revoke execute on function public.pay_tailor(uuid, date, text, text, text) from public, anon;
grant execute on function public.pay_tailor(uuid, date, text, text, text) to authenticated;
