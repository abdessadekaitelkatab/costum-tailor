-- Client accounts created by the shop after an order: the shop signs the client up (email + temporary password,
-- through Supabase Auth with the public key, never the secret key) and the new account takes over the walk-in record
-- whose claim code it carries. The same merge is used when a client types their code in "My account".

create or replace function public.merge_walk_in(p_user uuid, p_walk_in uuid) returns int
language plpgsql security definer set search_path = public as $$
declare w public.profiles; fk record; n_orders int;
begin
  select * into w from public.profiles where id = p_walk_in and is_walk_in for update;
  if not found then return 0; end if;
  select count(*) into n_orders from public.orders where customer_id = w.id;
  -- one-to-one row: keep the walk-in's notes/gender if the account has none
  update public.customer_profiles c set
    gender = coalesce(c.gender, x.gender),
    notes = coalesce(c.notes, x.notes)
  from public.customer_profiles x where c.user_id = p_user and x.user_id = w.id;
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
    execute format('update public.%I set %I = $1 where %I = $2', fk.tbl, fk.col, fk.col) using p_user, w.id;
  end loop;

  update public.profiles p set
    full_name = coalesce(p.full_name, w.full_name),
    phone = coalesce(p.phone, w.phone)
  where p.id = p_user;
  delete from public.profiles where id = w.id;
  return n_orders;
end $$;
revoke execute on function public.merge_walk_in(uuid, uuid) from public, anon, authenticated;

create or replace function public.claim_walk_in_profile(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); w uuid;
begin
  if me is null then raise exception 'auth_required' using errcode = '42501'; end if;
  if (select role from public.profiles where id = me) <> 'customer' then raise exception 'not_allowed' using errcode = '42501'; end if;
  select id into w from public.profiles where is_walk_in and claim_code = upper(btrim(coalesce(p_code, ''))) for update;
  if w is null then raise exception 'invalid_code' using errcode = '22023'; end if;
  return jsonb_build_object('orders', public.merge_walk_in(me, w));
end $$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare w uuid;
begin
  insert into public.profiles(id, email, full_name, phone, locale, privacy_consent_at, marketing_consent)
  values (new.id, new.email,
          new.raw_user_meta_data->>'full_name',
          new.raw_user_meta_data->>'phone',
          coalesce(nullif(new.raw_user_meta_data->>'locale',''), 'fr'),
          case when (new.raw_user_meta_data->>'privacy_consent')::boolean then now() end,
          coalesce((new.raw_user_meta_data->>'marketing_consent')::boolean, false))
  on conflict (id) do nothing;
  insert into public.customer_profiles(user_id) values (new.id) on conflict do nothing;
  -- account opened by the shop for a walk-in client: take over that record (orders, measurements, appointments)
  if nullif(new.raw_user_meta_data->>'claim_code', '') is not null then
    select id into w from public.profiles
     where is_walk_in and claim_code = upper(btrim(new.raw_user_meta_data->>'claim_code'))
       and lower(coalesce(email, '')) = lower(coalesce(new.email, ''));
    if w is not null then
      update public.profiles set privacy_consent_at = coalesce(privacy_consent_at, now()) where id = new.id;
      perform public.merge_walk_in(new.id, w);
    end if;
  end if;
  return new;
end $$;
