-- Lot 7: reminders sent from the shop (WhatsApp click-to-send, logged), client birthday, Google review link
-- per workshop, appointments per workshop.

-- ---------- client birthday (optional, entered by staff) ----------
alter table public.profiles add column if not exists birthday date
  check (birthday is null or (birthday > date '1900-01-01' and birthday < date '2100-01-01'));

create or replace function public.set_client_birthday(p_customer uuid, p_birthday date) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'auth_required' using errcode = '42501'; end if;
  if not (public.has_permission('customers.view') and (public.has_permission('orders.manage') or public.has_permission('measurements.manage'))) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_birthday is not null and (p_birthday > current_date or p_birthday < date '1900-01-01') then raise exception 'invalid_date' using errcode = '22023'; end if;
  update public.profiles set birthday = p_birthday where id = p_customer and role = 'customer';
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
end $$;
revoke execute on function public.set_client_birthday(uuid, date) from public, anon;
grant execute on function public.set_client_birthday(uuid, date) to authenticated;

-- ---------- reminders: what was sent to whom (so nobody sends the same message twice) ----------
create table if not exists public.reminder_log (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id) on delete cascade,
  order_id uuid references public.orders(id) on delete cascade,
  kind text not null check (kind in ('fitting','ready','deposit','birthday','review','campaign')),
  channel text not null default 'whatsapp' check (channel in ('whatsapp','email','phone')),
  sent_by uuid references public.profiles(id) on delete set null default auth.uid(),
  sent_at timestamptz not null default now()
);
create index if not exists reminder_log_lookup_idx on public.reminder_log(kind, customer_id, sent_at desc);
create index if not exists reminder_log_order_idx on public.reminder_log(order_id, kind);
alter table public.reminder_log enable row level security;
create policy reminder_log_read on public.reminder_log for select to authenticated
  using (public.has_permission('customers.view') or public.has_permission('orders.view_all'));
revoke all on public.reminder_log from anon, authenticated;
grant select on public.reminder_log to authenticated;

create or replace function public.log_reminder(p_customer uuid, p_order uuid, p_kind text, p_channel text default 'whatsapp') returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'auth_required' using errcode = '42501'; end if;
  if not (public.has_permission('customers.view') or public.has_permission('orders.view_all')) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_kind not in ('fitting','ready','deposit','birthday','review','campaign') or p_channel not in ('whatsapp','email','phone') then
    raise exception 'invalid_items' using errcode = '22023';
  end if;
  -- promotional messages only to clients who agreed to receive them (Law 09-08)
  if p_kind in ('birthday','campaign') and not exists (select 1 from public.profiles where id = p_customer and marketing_consent) then
    raise exception 'consent_required' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles where id = p_customer and role = 'customer') then raise exception 'not_found' using errcode = 'P0002'; end if;
  if p_order is not null and not exists (select 1 from public.orders where id = p_order and customer_id = p_customer) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  insert into public.reminder_log(customer_id, order_id, kind, channel) values (p_customer, p_order, p_kind, p_channel) returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.log_reminder(uuid, uuid, text, text) from public, anon;
grant execute on function public.log_reminder(uuid, uuid, text, text) to authenticated;

-- ---------- Google review link per workshop (Réglages) ----------
insert into public.settings(key, value, is_public) values ('review_links', '{"casablanca": "", "agadir": ""}', false) on conflict (key) do nothing;

-- ---------- appointments belong to a workshop: the same hour can be booked in Casablanca and in Agadir ----------
alter table public.appointments add column if not exists atelier text check (atelier is null or atelier in ('casablanca','agadir'));
create or replace function public.appointment_atelier() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.atelier is null then
    new.atelier := coalesce((select o.atelier from public.orders o where o.id = new.order_id),
                            (select p.atelier from public.profiles p where p.id = new.customer_id));
  end if;
  return new;
end $$;
drop trigger if exists appointments_atelier on public.appointments;
create trigger appointments_atelier before insert or update of order_id on public.appointments
  for each row execute function public.appointment_atelier();
update public.appointments a set atelier = coalesce((select o.atelier from public.orders o where o.id = a.order_id),
                                                    (select p.atelier from public.profiles p where p.id = a.customer_id))
 where a.atelier is null;
drop index if exists public.appointments_slot_uidx;
create unique index if not exists appointments_slot_uidx on public.appointments(coalesce(atelier, '-'), starts_at) where status in ('booked','confirmed');
create index if not exists appointments_atelier_idx on public.appointments(atelier, starts_at);

-- ---------- staff record the client's answer to "may we send you news and offers?" ----------
alter table public.profiles add column if not exists marketing_consent_at timestamptz;
create or replace function public.set_client_consent(p_customer uuid, p_consent boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'auth_required' using errcode = '42501'; end if;
  if not (public.has_permission('customers.view') and (public.has_permission('orders.manage') or public.has_permission('measurements.manage'))) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update public.profiles set marketing_consent = coalesce(p_consent, false),
         marketing_consent_at = case when coalesce(p_consent, false) then now() else null end
   where id = p_customer and role = 'customer';
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
end $$;
revoke execute on function public.set_client_consent(uuid, boolean) from public, anon;
grant execute on function public.set_client_consent(uuid, boolean) to authenticated;
-- consent changes appear in the activity log
drop trigger if exists audit_profiles_consent on public.profiles;
create trigger audit_profiles_consent after update of marketing_consent on public.profiles for each row
  when (old.marketing_consent is distinct from new.marketing_consent) execute function public.audit_trigger();
