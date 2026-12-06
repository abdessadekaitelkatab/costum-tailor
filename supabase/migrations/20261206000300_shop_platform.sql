-- COSTUM TAILOR · shop platform: client link codes, in-shop delivery orders

-- 1. every walk-in client gets a link code, printed on their receipt.
--    With it the client creates an online account and finds their orders and measurements.
alter table public.profiles add column if not exists claim_code text unique;

create or replace function public.new_claim_code() returns text
language sql volatile set search_path = public as $$
  select upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))
$$;

create or replace function public.walk_in_claim_code() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.is_walk_in and new.claim_code is null then new.claim_code := public.new_claim_code(); end if;
  if not new.is_walk_in then new.claim_code := null; end if;
  return new;
end $$;
drop trigger if exists profiles_walk_in_claim_code on public.profiles;
create trigger profiles_walk_in_claim_code before insert or update of is_walk_in on public.profiles
  for each row execute function public.walk_in_claim_code();
update public.profiles set claim_code = public.new_claim_code() where is_walk_in and claim_code is null;

-- signed-in customer links a walk-in record to their own account: everything that pointed
-- at the walk-in profile (orders, measurements, appointments, ...) is moved, then it is removed.
create or replace function public.claim_walk_in_profile(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  w public.profiles;
  fk record;
  n_orders int;
begin
  if me is null then raise exception 'auth_required' using errcode = '42501'; end if;
  if (select role from public.profiles where id = me) <> 'customer' then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into w from public.profiles
   where is_walk_in and claim_code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then raise exception 'invalid_code' using errcode = '22023'; end if;

  select count(*) into n_orders from public.orders where customer_id = w.id;

  -- one-to-one row: keep the walk-in's notes/gender if the account has none
  update public.customer_profiles c set
    gender = coalesce(c.gender, x.gender),
    notes = coalesce(c.notes, x.notes)
  from public.customer_profiles x where c.user_id = me and x.user_id = w.id;
  delete from public.customer_profiles where user_id = w.id;

  -- repoint every other foreign key that references profiles(id)
  for fk in
    select cl.relname as tbl, a.attname as col
      from pg_constraint con
      join pg_class cl on cl.oid = con.conrelid
      join pg_namespace ns on ns.oid = cl.relnamespace and ns.nspname = 'public'
      join pg_attribute a on a.attrelid = con.conrelid and a.attnum = con.conkey[1]
     where con.contype = 'f' and con.confrelid = 'public.profiles'::regclass
       and array_length(con.conkey, 1) = 1 and cl.relname <> 'customer_profiles'
  loop
    execute format('update public.%I set %I = $1 where %I = $2', fk.tbl, fk.col, fk.col) using me, w.id;
  end loop;

  update public.profiles p set
    full_name = coalesce(p.full_name, w.full_name),
    phone = coalesce(p.phone, w.phone)
  where p.id = me;
  delete from public.profiles where id = w.id;
  return jsonb_build_object('orders', n_orders);
end $$;

-- 2. in-shop orders can be delivered: staff type the address (walk-in clients have no saved address)
drop function if exists public.staff_place_order(uuid, jsonb, text, text, text);
create or replace function public.staff_place_order(
  p_customer uuid,
  p_items jsonb,
  p_payment_method text default 'in_store',
  p_notes text default null,
  p_locale text default 'fr',
  p_delivery_method text default 'pickup',
  p_delivery_address text default null,
  p_delivery_city text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb; v_order uuid; v_fee numeric; v_total numeric; v_pct numeric;
begin
  if auth.uid() is null then raise exception 'auth_required' using errcode = '42501'; end if;
  if not public.has_permission('orders.manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles where id = p_customer and role = 'customer') then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_delivery_method not in ('pickup','delivery') then raise exception 'invalid_delivery' using errcode = '22023'; end if;
  if p_delivery_method = 'delivery' and (nullif(btrim(coalesce(p_delivery_address, '')), '') is null or nullif(btrim(coalesce(p_delivery_city, '')), '') is null) then
    raise exception 'invalid_address' using errcode = '22023';
  end if;
  r := public.place_order_for(p_customer, p_items, 'pickup', null, p_payment_method, p_notes, p_locale);
  v_order := (r->>'order_id')::uuid;
  update public.production_status_history set changed_by = auth.uid() where order_id = v_order and from_status is null;
  if p_delivery_method = 'delivery' then
    v_fee := coalesce((public.setting('delivery_fee')->>'amount')::numeric, 0);
    v_pct := coalesce((public.setting('deposit')->>'percent')::numeric, 50);
    update public.orders set
      delivery_method = 'delivery',
      delivery_address = jsonb_build_object('recipient', (select full_name from public.profiles where id = p_customer),
                                            'phone', (select phone from public.profiles where id = p_customer),
                                            'line1', left(btrim(p_delivery_address), 300), 'city', left(btrim(p_delivery_city), 80), 'country', 'MA'),
      delivery_fee = v_fee, total = subtotal + v_fee, deposit_required = round((subtotal + v_fee) * v_pct / 100, 2)
    where id = v_order returning total into v_total;
    r := r || jsonb_build_object('total', v_total, 'deposit_required', round(v_total * v_pct / 100, 2));
  end if;
  return r;
end $$;

revoke execute on function public.new_claim_code() from public, anon, authenticated;
revoke execute on function public.walk_in_claim_code() from public, anon, authenticated;
revoke execute on function public.claim_walk_in_profile(text) from public, anon;
revoke execute on function public.staff_place_order(uuid, jsonb, text, text, text, text, text, text) from public, anon;
grant execute on function public.claim_walk_in_profile(text) to authenticated;
grant execute on function public.staff_place_order(uuid, jsonb, text, text, text, text, text, text) to authenticated;
