-- COSTUM TAILOR · shop (walk-in) clients
-- Staff can register a client who has no online account, take their measurements in the shop
-- and place an order for them. Such clients are ordinary rows of public.profiles with
-- is_walk_in = true and no matching auth.users row.

-- 1. profiles no longer require an auth user
alter table public.profiles drop constraint if exists profiles_id_fkey;
alter table public.profiles alter column id set default gen_random_uuid();
alter table public.profiles add column if not exists is_walk_in boolean not null default false;
alter table public.profiles add column if not exists created_by uuid references public.profiles(id) on delete set null;
create index if not exists profiles_walk_in_idx on public.profiles(is_walk_in) where is_walk_in;

-- keep the old "delete auth user -> delete profile" behaviour
create or replace function public.handle_deleted_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.profiles where id = old.id;
  return old;
end $$;
drop trigger if exists on_auth_user_deleted on auth.users;
create trigger on_auth_user_deleted after delete on auth.users
  for each row execute function public.handle_deleted_user();

-- 2. register a walk-in client (staff with measurements.manage)
create or replace function public.create_walk_in_client(
  p_full_name text,
  p_phone text default null,
  p_email text default null,
  p_gender text default null,
  p_notes text default null,
  p_consent boolean default false,
  p_locale text default 'fr',
  p_unit text default 'cm'
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_name text := nullif(btrim(coalesce(p_full_name, '')), '');
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
begin
  if auth.uid() is null then raise exception 'auth_required' using errcode = '42501'; end if;
  if not public.has_permission('measurements.manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if v_name is null or length(v_name) > 120 then raise exception 'invalid_name' using errcode = '22023'; end if;
  if not coalesce(p_consent, false) then raise exception 'consent_required' using errcode = '22023'; end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'invalid_email' using errcode = '22023'; end if;
  if p_gender is not null and p_gender not in ('men','women') then raise exception 'invalid_gender' using errcode = '22023'; end if;

  insert into public.profiles(full_name, email, phone, locale, unit_pref, privacy_consent_at, is_walk_in, created_by)
  values (v_name, v_email, left(nullif(btrim(coalesce(p_phone, '')), ''), 40),
          case when p_locale in ('fr','ar','en') then p_locale else 'fr' end,
          case when p_unit in ('cm','in') then p_unit else 'cm' end,
          now(), true, auth.uid())
  returning id into v_id;
  insert into public.customer_profiles(user_id, gender, notes) values (v_id, p_gender, left(p_notes, 2000));
  return v_id;
end $$;

-- staff may correct a walk-in client's contact details (online customers edit their own)
create or replace function public.update_walk_in_client(p_id uuid, p_full_name text, p_phone text default null, p_email text default null, p_notes text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_name text := nullif(btrim(coalesce(p_full_name, '')), '');
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
begin
  if not public.has_permission('measurements.manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if v_name is null or length(v_name) > 120 then raise exception 'invalid_name' using errcode = '22023'; end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'invalid_email' using errcode = '22023'; end if;
  update public.profiles set full_name = v_name, email = v_email, phone = left(nullif(btrim(coalesce(p_phone, '')), ''), 40)
   where id = p_id and is_walk_in;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  update public.customer_profiles set notes = left(p_notes, 2000) where user_id = p_id;
end $$;

-- 3. orders: one implementation, two entry points
create or replace function public.place_order_for(
  p_customer uuid,
  p_items jsonb,
  p_delivery_method text,
  p_address_id uuid default null,
  p_payment_method text default 'in_store',
  p_notes text default null,
  p_locale text default 'fr'
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := p_customer;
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

create or replace function public.place_order(
  p_items jsonb,
  p_delivery_method text,
  p_address_id uuid default null,
  p_payment_method text default 'in_store',
  p_notes text default null,
  p_locale text default 'fr'
) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'auth_required' using errcode = '42501'; end if;
  return public.place_order_for(auth.uid(), p_items, p_delivery_method, p_address_id, p_payment_method, p_notes, p_locale);
end $$;

-- in-shop order for a client (walk-in or online), placed by staff with orders.manage; pickup only
create or replace function public.staff_place_order(
  p_customer uuid,
  p_items jsonb,
  p_payment_method text default 'in_store',
  p_notes text default null,
  p_locale text default 'fr'
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  if auth.uid() is null then raise exception 'auth_required' using errcode = '42501'; end if;
  if not public.has_permission('orders.manage') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles where id = p_customer and role = 'customer') then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  r := public.place_order_for(p_customer, p_items, 'pickup', null, p_payment_method, p_notes, p_locale);
  update public.production_status_history set changed_by = auth.uid()
   where order_id = (r->>'order_id')::uuid and from_status is null;
  return r;
end $$;

-- exposure: the core is internal only
revoke execute on function public.place_order_for(uuid, jsonb, text, uuid, text, text, text) from public, anon, authenticated;
revoke execute on function public.handle_deleted_user() from public, anon, authenticated;
revoke execute on function public.create_walk_in_client(text, text, text, text, text, boolean, text, text) from public, anon;
revoke execute on function public.update_walk_in_client(uuid, text, text, text, text) from public, anon;
revoke execute on function public.staff_place_order(uuid, jsonb, text, text, text) from public, anon;
grant execute on function public.create_walk_in_client(text, text, text, text, text, boolean, text, text) to authenticated;
grant execute on function public.update_walk_in_client(uuid, text, text, text, text) to authenticated;
grant execute on function public.staff_place_order(uuid, jsonb, text, text, text) to authenticated;
grant execute on function public.place_order(jsonb, text, uuid, text, text, text) to authenticated;
