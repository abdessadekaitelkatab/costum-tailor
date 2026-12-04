-- COSTUM TAILOR · core: extensions, roles & permissions, profiles, addresses, settings, audit
create extension if not exists pgcrypto;

-- ---------- generic helpers ----------
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------- roles & permissions ----------
create table public.roles (
  code text primary key,
  name jsonb not null,               -- {"fr":..,"ar":..,"en":..}
  is_staff boolean not null default false,
  rank int not null default 0,        -- higher = more power; used to stop privilege escalation
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.permissions (
  code text primary key,
  description text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.role_permissions (
  role text not null references public.roles(code) on delete cascade,
  permission text not null references public.permissions(code) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (role, permission)
);

-- ---------- users ----------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'customer' references public.roles(code),
  full_name text,
  email text,
  phone text,
  country text not null default 'MA',
  locale text not null default 'fr' check (locale in ('fr','ar','en')),
  unit_pref text not null default 'cm' check (unit_pref in ('cm','in')),
  marketing_consent boolean not null default false,
  privacy_consent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_role_idx on public.profiles(role);

create table public.customer_profiles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  gender text check (gender in ('men','women')),
  birth_date date,
  preferred_contact text check (preferred_contact in ('email','phone','whatsapp')),
  notes text,                         -- customer's own notes
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.employee_profiles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  job_title text,
  active boolean not null default true,
  hired_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  label text,
  recipient text not null,
  phone text,
  line1 text not null,
  line2 text,
  city text not null,
  postal_code text,
  country text not null default 'MA',
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index addresses_user_idx on public.addresses(user_id);

-- ---------- settings (business configuration) ----------
create table public.settings (
  key text primary key,
  value jsonb not null,
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- audit ----------
create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid,
  action text not null,
  table_name text not null,
  record_id text,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_table_idx on public.audit_logs(table_name, created_at desc);

-- ---------- access helpers (security definer: read profile without recursion) ----------
create or replace function public.current_role_code() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid()
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select r.is_staff from public.profiles p join public.roles r on r.code = p.role
                   where p.id = auth.uid()), false)
$$;

create or replace function public.has_permission(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles pr
    join public.role_permissions rp on rp.role = pr.role
    left join public.employee_profiles ep on ep.user_id = pr.id
    where pr.id = auth.uid() and rp.permission = p
      and (pr.role = 'customer' or coalesce(ep.active, true))
  )
$$;

create or replace function public.role_rank(r text) returns int
language sql stable security definer set search_path = public as $$
  select coalesce((select rank from public.roles where code = r), 0)
$$;

create or replace function public.audit_trigger() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_logs(actor_id, action, table_name, record_id, old_data, new_data)
  values (auth.uid(), tg_op, tg_table_name,
          coalesce((case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end)->>'id',
                   (case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end)->>'key'),
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;

-- Only someone holding employees.manage may change a role, and never to a rank above their own.
create or replace function public.guard_profile_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role then
    if auth.uid() is null then
      return new; -- service role / migrations
    end if;
    if not public.has_permission('employees.manage') then
      raise exception 'not_allowed: role change' using errcode = '42501';
    end if;
    if public.role_rank(new.role) > public.role_rank(public.current_role_code())
       or public.role_rank(old.role) > public.role_rank(public.current_role_code()) then
      raise exception 'not_allowed: role rank' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

create trigger profiles_guard_role before update on public.profiles
  for each row execute function public.guard_profile_role();

-- New auth user -> profile + customer profile
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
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
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Only one default address per user
create or replace function public.single_default_address() returns trigger
language plpgsql as $$
begin
  if new.is_default then
    update public.addresses set is_default = false where user_id = new.user_id and id <> new.id and is_default;
  end if;
  return new;
end $$;
create trigger addresses_single_default after insert or update of is_default on public.addresses
  for each row when (new.is_default) execute function public.single_default_address();

create trigger t_roles_upd before update on public.roles for each row execute function public.set_updated_at();
create trigger t_permissions_upd before update on public.permissions for each row execute function public.set_updated_at();
create trigger t_profiles_upd before update on public.profiles for each row execute function public.set_updated_at();
create trigger t_customer_profiles_upd before update on public.customer_profiles for each row execute function public.set_updated_at();
create trigger t_employee_profiles_upd before update on public.employee_profiles for each row execute function public.set_updated_at();
create trigger t_addresses_upd before update on public.addresses for each row execute function public.set_updated_at();
create trigger t_settings_upd before update on public.settings for each row execute function public.set_updated_at();

create trigger audit_profiles after update of role on public.profiles for each row execute function public.audit_trigger();
create trigger audit_role_permissions after insert or delete on public.role_permissions for each row execute function public.audit_trigger();
create trigger audit_settings after insert or update or delete on public.settings for each row execute function public.audit_trigger();
