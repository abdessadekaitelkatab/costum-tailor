-- COSTUM TAILOR · measurements, designs, orders, payments, production, appointments, notifications

-- ---------- measurements ----------
create table public.measurement_definitions (
  code text primary key,
  genders text[] not null check (genders <@ array['men','women']::text[]),
  parts text[] not null check (parts <@ array['jacket','trousers','waistcoat','shirt']::text[]),
  name jsonb not null,
  instructions jsonb not null default '{}'::jsonb,
  illustration text,                  -- key of the illustration drawn by the apps
  video_url text,                     -- instructional video (optional, https)
  min_cm numeric(6,1) not null,       -- hard validation
  max_cm numeric(6,1) not null,
  typical_min_cm numeric(6,1),        -- "unusual value" warning band
  typical_max_cm numeric(6,1),
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (min_cm < max_cm)
);

create table public.measurement_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  gender text not null check (gender in ('men','women')),
  height_cm numeric(5,1),
  weight_kg numeric(5,1),
  fit_preference text check (fit_preference in ('slim','regular','relaxed')),
  notes text,
  is_verified boolean not null default false,
  verified_by uuid references public.profiles(id),
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index measurement_profiles_user_idx on public.measurement_profiles(user_id);

create table public.measurement_values (
  profile_id uuid not null references public.measurement_profiles(id) on delete cascade,
  definition_code text not null references public.measurement_definitions(code),
  value_cm numeric(6,1) not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (profile_id, definition_code)
);

create table public.measurement_history (
  id bigint generated always as identity primary key,
  profile_id uuid not null references public.measurement_profiles(id) on delete cascade,
  definition_code text not null,
  old_value_cm numeric(6,1),
  new_value_cm numeric(6,1),
  changed_by uuid,
  changed_at timestamptz not null default now()
);
create index measurement_history_profile_idx on public.measurement_history(profile_id, changed_at desc);

-- ---------- saved designs ----------
create table public.designs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  fabric_id uuid references public.fabrics(id) on delete set null,
  name text,
  selections jsonb not null default '{"values":[],"texts":{}}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index designs_user_idx on public.designs(user_id);

-- ---------- order workflow configuration ----------
create table public.order_statuses (
  code text primary key,
  name jsonb not null,
  description jsonb not null default '{}'::jsonb,
  sort int not null,
  is_terminal boolean not null default false,
  notify_customer boolean not null default true,
  customer_visible boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.order_status_transitions (
  from_status text not null references public.order_statuses(code) on delete cascade,
  to_status text not null references public.order_statuses(code) on delete cascade,
  allowed_roles text[] not null default array['super_admin','admin']::text[],
  created_at timestamptz not null default now(),
  primary key (from_status, to_status)
);

-- ---------- orders ----------
create sequence public.order_number_seq start 1001;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  customer_id uuid not null references public.profiles(id) on delete restrict,
  status text not null default 'received' references public.order_statuses(code),
  currency text not null default 'MAD',
  subtotal numeric(12,2) not null,
  discount numeric(12,2) not null default 0,
  delivery_fee numeric(12,2) not null default 0,
  total numeric(12,2) not null,
  deposit_required numeric(12,2) not null default 0,
  amount_paid numeric(12,2) not null default 0,
  amount_refunded numeric(12,2) not null default 0,
  payment_method text not null,
  delivery_method text not null check (delivery_method in ('pickup','delivery')),
  delivery_address jsonb,
  customer_notes text,
  internal_notes text,
  locale text not null default 'fr',
  estimated_completion date,
  cancelled_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index orders_customer_idx on public.orders(customer_id, created_at desc);
create index orders_status_idx on public.orders(status);
create index orders_created_idx on public.orders(created_at desc);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_snapshot jsonb not null,    -- name, slug, gender, parts, base_price, production_days
  fabric_id uuid references public.fabrics(id) on delete set null,
  fabric_snapshot jsonb not null,     -- sku, name, composition, weight, color, supplement
  quantity int not null default 1 check (quantity between 1 and 20),
  unit_price numeric(12,2) not null,
  line_total numeric(12,2) not null,
  price_breakdown jsonb not null,
  design_id uuid references public.designs(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index order_items_order_idx on public.order_items(order_id);
create index order_items_product_idx on public.order_items(product_id);
create index order_items_fabric_idx on public.order_items(fabric_id);

create table public.order_customizations (
  id uuid primary key default gen_random_uuid(),
  order_item_id uuid not null references public.order_items(id) on delete cascade,
  option_code text not null,
  option_name jsonb not null,
  value_code text,
  value_name jsonb,
  text_value text,
  price_supplement numeric(12,2) not null default 0,
  created_at timestamptz not null default now()
);
create index order_customizations_item_idx on public.order_customizations(order_item_id);

create table public.order_measurement_snapshots (
  id uuid primary key default gen_random_uuid(),
  order_item_id uuid not null unique references public.order_items(id) on delete cascade,
  source_profile_id uuid references public.measurement_profiles(id) on delete set null,
  profile_name text,
  gender text not null,
  values_cm jsonb not null,           -- {"chest": 102.0, ...} as entered by the customer
  corrected_values_cm jsonb,          -- tailor corrections, original kept untouched
  height_cm numeric(5,1),
  fit_preference text,
  status text not null default 'pending' check (status in ('pending','approved','needs_review')),
  verified_by uuid references public.profiles(id),
  verified_at timestamptz,
  review_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- payments & invoices ----------
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  kind text not null check (kind in ('deposit','balance','full','refund')),
  method text not null,
  amount numeric(12,2) not null check (amount > 0),
  currency text not null default 'MAD',
  status text not null default 'pending' check (status in ('pending','succeeded','failed','cancelled')),
  provider text,
  provider_reference text,
  recorded_by uuid references public.profiles(id),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index payments_order_idx on public.payments(order_id);
create unique index payments_provider_ref_uidx on public.payments(provider, provider_reference) where provider_reference is not null;

create sequence public.invoice_number_seq start 1;
create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  invoice_number text not null unique,
  issued_at timestamptz not null default now(),
  subtotal numeric(12,2) not null,
  tax_amount numeric(12,2) not null default 0,
  total numeric(12,2) not null,
  currency text not null default 'MAD',
  billing jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index invoices_order_idx on public.invoices(order_id);

-- ---------- production ----------
create table public.production_tasks (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  order_item_id uuid references public.order_items(id) on delete cascade,
  assigned_to uuid references public.profiles(id) on delete set null,
  assigned_by uuid references public.profiles(id) on delete set null,
  stage text not null default 'production',
  status text not null default 'todo' check (status in ('todo','in_progress','blocked','done')),
  due_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index production_tasks_assignee_idx on public.production_tasks(assigned_to, status);
create index production_tasks_order_idx on public.production_tasks(order_id);

create table public.production_status_history (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  from_status text,
  to_status text not null,
  changed_by uuid,
  note text,
  created_at timestamptz not null default now()
);
create index psh_order_idx on public.production_status_history(order_id, created_at);

create table public.production_notes (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  order_item_id uuid references public.order_items(id) on delete cascade,
  author_id uuid references public.profiles(id) on delete set null,
  kind text not null default 'note' check (kind in ('note','issue','measurement_issue','fitting_result')),
  body text not null check (length(body) between 1 and 4000),
  resolved boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index production_notes_order_idx on public.production_notes(order_id, created_at);

create table public.alterations (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  order_item_id uuid references public.order_items(id) on delete cascade,
  requested_by uuid references public.profiles(id) on delete set null,
  source text not null check (source in ('customer','workshop','fitting')),
  description text not null check (length(description) between 3 and 4000),
  status text not null default 'requested' check (status in ('requested','accepted','in_progress','done','rejected')),
  response text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index alterations_order_idx on public.alterations(order_id);

-- ---------- appointments ----------
create table public.business_hours (
  weekday int primary key check (weekday between 0 and 6),   -- 0 = Sunday
  opens time,
  closes time,
  slot_minutes int not null default 60 check (slot_minutes between 15 and 240),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id) on delete cascade,
  order_id uuid references public.orders(id) on delete set null,
  kind text not null check (kind in ('consultation','measurement','fitting','pickup')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'booked' check (status in ('booked','confirmed','completed','cancelled','no_show')),
  staff_id uuid references public.profiles(id) on delete set null,
  customer_note text,
  staff_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index appointments_starts_idx on public.appointments(starts_at);
create index appointments_customer_idx on public.appointments(customer_id);
create unique index appointments_slot_uidx on public.appointments(starts_at) where status in ('booked','confirmed');

-- ---------- notifications & newsletter ----------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null,
  title jsonb not null,
  body jsonb not null default '{}'::jsonb,
  data jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications(user_id, created_at desc);

create table public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email) <= 254),
  locale text not null default 'fr',
  consent_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- ---------- triggers ----------
create trigger t_mdef_upd before update on public.measurement_definitions for each row execute function public.set_updated_at();
create trigger t_mprof_upd before update on public.measurement_profiles for each row execute function public.set_updated_at();
create trigger t_mval_upd before update on public.measurement_values for each row execute function public.set_updated_at();
create trigger t_designs_upd before update on public.designs for each row execute function public.set_updated_at();
create trigger t_statuses_upd before update on public.order_statuses for each row execute function public.set_updated_at();
create trigger t_orders_upd before update on public.orders for each row execute function public.set_updated_at();
create trigger t_order_items_upd before update on public.order_items for each row execute function public.set_updated_at();
create trigger t_snap_upd before update on public.order_measurement_snapshots for each row execute function public.set_updated_at();
create trigger t_payments_upd before update on public.payments for each row execute function public.set_updated_at();
create trigger t_invoices_upd before update on public.invoices for each row execute function public.set_updated_at();
create trigger t_tasks_upd before update on public.production_tasks for each row execute function public.set_updated_at();
create trigger t_pnotes_upd before update on public.production_notes for each row execute function public.set_updated_at();
create trigger t_alter_upd before update on public.alterations for each row execute function public.set_updated_at();
create trigger t_hours_upd before update on public.business_hours for each row execute function public.set_updated_at();
create trigger t_appts_upd before update on public.appointments for each row execute function public.set_updated_at();

-- measurement history: every change to a value is kept
create or replace function public.log_measurement_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    insert into public.measurement_history(profile_id, definition_code, old_value_cm, new_value_cm, changed_by)
    values (old.profile_id, old.definition_code, old.value_cm, null, auth.uid());
    return old;
  elsif tg_op = 'UPDATE' and new.value_cm is not distinct from old.value_cm then
    return new;
  end if;
  insert into public.measurement_history(profile_id, definition_code, old_value_cm, new_value_cm, changed_by)
  values (new.profile_id, new.definition_code, case when tg_op = 'UPDATE' then old.value_cm end, new.value_cm, auth.uid());
  return new;
end $$;
create trigger measurement_values_history after insert or update or delete on public.measurement_values
  for each row execute function public.log_measurement_change();

-- validate a measurement against its definition; a customer edit un-verifies the profile
create or replace function public.validate_measurement() returns trigger
language plpgsql security definer set search_path = public as $$
declare d public.measurement_definitions;
        g text;
begin
  select * into d from public.measurement_definitions where code = new.definition_code;
  select gender into g from public.measurement_profiles where id = new.profile_id;
  if not (g = any(d.genders)) then
    raise exception 'invalid_measurement: % does not apply to %', new.definition_code, g using errcode = '22023';
  end if;
  if new.value_cm < d.min_cm or new.value_cm > d.max_cm then
    raise exception 'invalid_measurement: % out of range (% - % cm)', new.definition_code, d.min_cm, d.max_cm using errcode = '22023';
  end if;
  if not public.has_permission('measurements.manage') then
    update public.measurement_profiles set is_verified = false, verified_by = null, verified_at = null
     where id = new.profile_id and is_verified;
  end if;
  return new;
end $$;
create trigger measurement_values_validate before insert or update on public.measurement_values
  for each row execute function public.validate_measurement();

create trigger audit_orders after update on public.orders for each row execute function public.audit_trigger();
create trigger audit_payments after insert or update or delete on public.payments for each row execute function public.audit_trigger();
create trigger audit_snapshots after update on public.order_measurement_snapshots for each row execute function public.audit_trigger();
create trigger audit_statuses after insert or update or delete on public.order_statuses for each row execute function public.audit_trigger();
