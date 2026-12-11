-- Lot 3 (2026-12-11): daily cash per workshop, expenses, cash closing, month result.
-- Cash-like payment methods: cash, in_store (paid at the counter), cash_on_delivery.

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  atelier text not null check (atelier in ('casablanca', 'agadir')),
  category text not null check (category in ('rent', 'salaries', 'fabric', 'supplies', 'utilities', 'transport', 'marketing', 'equipment', 'taxes', 'other')),
  label text not null check (length(btrim(label)) between 1 and 200),
  amount numeric(12,2) not null check (amount > 0 and amount < 10000000),
  method text not null default 'cash' check (method in ('cash', 'card_terminal', 'bank_transfer', 'cheque')),
  spent_on date not null default ((now() at time zone 'Africa/Casablanca')::date),
  note text check (note is null or length(note) <= 1000),
  receipt_path text check (receipt_path is null or length(receipt_path) <= 300),
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists expenses_day_idx on public.expenses(atelier, spent_on);
alter table public.expenses enable row level security;
create policy expenses_read on public.expenses for select to authenticated
  using (public.has_permission('payments.view') or public.has_permission('payments.manage'));
create policy expenses_insert on public.expenses for insert to authenticated
  with check (public.has_permission('payments.manage') and created_by = auth.uid());
create policy expenses_delete on public.expenses for delete to authenticated
  using (public.has_permission('payments.manage'));
revoke all on public.expenses from anon, authenticated;
grant select, delete on public.expenses to authenticated;
grant insert (atelier, category, label, amount, method, spent_on, note, receipt_path) on public.expenses to authenticated;
create trigger audit_expenses after insert or update or delete on public.expenses for each row execute function public.audit_trigger();

create table if not exists public.cash_closings (
  id uuid primary key default gen_random_uuid(),
  atelier text not null check (atelier in ('casablanca', 'agadir')),
  day date not null,
  expected_cash numeric(12,2) not null,
  counted_cash numeric(12,2) not null check (counted_cash >= 0),
  difference numeric(12,2) generated always as (counted_cash - expected_cash) stored,
  totals jsonb not null default '{}'::jsonb,
  note text check (note is null or length(note) <= 1000),
  closed_by uuid references public.profiles(id) on delete set null,
  closed_at timestamptz not null default now(),
  unique (atelier, day)
);
alter table public.cash_closings enable row level security;
create policy cash_closings_read on public.cash_closings for select to authenticated
  using (public.has_permission('payments.view') or public.has_permission('payments.manage'));
revoke all on public.cash_closings from anon, authenticated;
grant select on public.cash_closings to authenticated;
create trigger audit_cash_closings after insert or update or delete on public.cash_closings for each row execute function public.audit_trigger();

-- what came in and went out of one workshop on one (Casablanca) day
create or replace function public.cash_summary(p_atelier text, p_day date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare res jsonb;
begin
  if not (public.has_permission('payments.view') or public.has_permission('payments.manage')) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_atelier is null or p_atelier not in ('casablanca', 'agadir') then raise exception 'invalid_atelier' using errcode = '22023'; end if;
  with pay as (
    select case when p.method in ('cash', 'in_store', 'cash_on_delivery') then 'cash'
                when p.method in ('card_terminal', 'bank_transfer', 'cheque') then p.method else 'other' end m,
           case when p.kind = 'refund' then -p.amount else p.amount end amt, p.kind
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
    'expected_cash', coalesce((select sum(amt) from pay where m = 'cash'), 0) - coalesce((select sum(amount) from ex where m = 'cash'), 0)
  ) into res;
  return res;
end $$;
revoke execute on function public.cash_summary(text, date) from public, anon;
grant execute on function public.cash_summary(text, date) to authenticated;

-- close (or re-close) the day: the expected cash is computed here, never sent by the page
create or replace function public.close_cash(p_atelier text, p_day date, p_counted numeric, p_note text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare s jsonb; v_id uuid;
begin
  if not public.has_permission('payments.manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_counted is null or p_counted < 0 or p_counted >= 10000000 then raise exception 'invalid_amount' using errcode = '22023'; end if;
  if p_day is null or p_day > (now() at time zone 'Africa/Casablanca')::date then raise exception 'invalid_date' using errcode = '22023'; end if;
  s := public.cash_summary(p_atelier, p_day);
  insert into public.cash_closings(atelier, day, expected_cash, counted_cash, totals, note, closed_by)
  values (p_atelier, p_day, (s->>'expected_cash')::numeric, round(p_counted, 2), s, nullif(left(btrim(coalesce(p_note, '')), 1000), ''), auth.uid())
  on conflict (atelier, day) do update set expected_cash = excluded.expected_cash, counted_cash = excluded.counted_cash,
    totals = excluded.totals, note = excluded.note, closed_by = excluded.closed_by, closed_at = now()
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.close_cash(text, date, numeric, text) from public, anon;
grant execute on function public.close_cash(text, date, numeric, text) to authenticated;

-- money in (payments net of refunds) and out (expenses) over a period, one or both workshops
create or replace function public.finance_summary(p_from date, p_to date, p_atelier text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare res jsonb;
begin
  if not (public.has_permission('payments.view') or public.has_permission('payments.manage')) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_atelier is not null and p_atelier not in ('casablanca', 'agadir') then raise exception 'invalid_atelier' using errcode = '22023'; end if;
  with pay as (
    select case when p.kind = 'refund' then -p.amount else p.amount end amt
      from public.payments p join public.orders o on o.id = p.order_id
     where p.status = 'succeeded' and (p_atelier is null or o.atelier = p_atelier)
       and (p.created_at at time zone 'Africa/Casablanca')::date between p_from and p_to
  ), ex as (
    select e.category, e.amount from public.expenses e
     where e.spent_on between p_from and p_to and (p_atelier is null or e.atelier = p_atelier)
  )
  select jsonb_build_object(
    'income', coalesce((select sum(amt) from pay), 0),
    'expenses', coalesce((select sum(amount) from ex), 0),
    'profit', coalesce((select sum(amt) from pay), 0) - coalesce((select sum(amount) from ex), 0),
    'by_category', coalesce((select jsonb_object_agg(category, s) from (select category, sum(amount) s from ex group by category) x), '{}'::jsonb)
  ) into res;
  return res;
end $$;
revoke execute on function public.finance_summary(date, date, text) from public, anon;
grant execute on function public.finance_summary(date, date, text) to authenticated;
