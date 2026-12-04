-- COSTUM TAILOR · catalogue: categories, products, fabrics, customization options

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  gender text not null check (gender in ('men','women')),
  name jsonb not null,
  description jsonb not null default '{}'::jsonb,
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index categories_gender_idx on public.categories(gender, sort);

-- garment parts drive which measurements and options apply: jacket, trousers, waistcoat, shirt
create table public.products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  category_id uuid not null references public.categories(id) on delete restrict,
  gender text not null check (gender in ('men','women')),
  parts text[] not null check (parts <@ array['jacket','trousers','waistcoat','shirt']::text[] and cardinality(parts) > 0),
  name jsonb not null,
  description jsonb not null default '{}'::jsonb,
  base_price numeric(12,2) not null check (base_price >= 0),
  currency text not null default 'MAD',
  production_days int not null default 21 check (production_days > 0),
  active boolean not null default false,
  featured boolean not null default false,
  is_demo boolean not null default false,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index products_category_idx on public.products(category_id);
create index products_gender_active_idx on public.products(gender, active);

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  storage_path text,                  -- path in "catalog" bucket
  external_url text,                  -- optional https URL (placeholder photography)
  alt jsonb not null default '{}'::jsonb,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (storage_path is not null or external_url is not null)
);
create index product_images_product_idx on public.product_images(product_id, sort);

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  country text,
  contact_name text,
  email text,
  phone text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.fabrics (
  id uuid primary key default gen_random_uuid(),
  sku text not null unique,
  name jsonb not null,
  composition text not null,
  weight_gsm int check (weight_gsm > 0),
  color_name jsonb not null default '{}'::jsonb,
  color_hex text check (color_hex ~ '^#[0-9A-Fa-f]{6}$'),
  texture text,
  pattern text,
  season text,
  supplier_id uuid references public.suppliers(id) on delete set null,
  price_supplement numeric(12,2) not null default 0 check (price_supplement >= 0),
  image_path text,
  image_url text,
  available boolean not null default true,
  active boolean not null default true,
  is_demo boolean not null default false,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index fabrics_active_idx on public.fabrics(active, available);

create table public.fabric_inventory (
  fabric_id uuid primary key references public.fabrics(id) on delete cascade,
  meters_in_stock numeric(10,2) not null default 0,
  reorder_level numeric(10,2) not null default 0,
  cost_per_meter numeric(12,2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- which fabrics a product can be made in (no rows = all active fabrics)
create table public.product_fabrics (
  product_id uuid not null references public.products(id) on delete cascade,
  fabric_id uuid not null references public.fabrics(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (product_id, fabric_id)
);
create index product_fabrics_fabric_idx on public.product_fabrics(fabric_id);

create table public.customization_options (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  part text not null check (part in ('jacket','trousers','waistcoat','shirt','extras')),
  name jsonb not null,
  help jsonb not null default '{}'::jsonb,
  input_type text not null default 'single' check (input_type in ('single','multi','text')),
  required boolean not null default true,
  max_length int,                       -- for text options (monogram)
  price_supplement numeric(12,2) not null default 0 check (price_supplement >= 0), -- text options only
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.customization_values (
  id uuid primary key default gen_random_uuid(),
  option_id uuid not null references public.customization_options(id) on delete cascade,
  code text not null,
  name jsonb not null,
  price_supplement numeric(12,2) not null default 0 check (price_supplement >= 0),
  is_default boolean not null default false,
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (option_id, code)
);
create index customization_values_option_idx on public.customization_values(option_id, sort);

create table public.product_customization_options (
  product_id uuid not null references public.products(id) on delete cascade,
  option_id uuid not null references public.customization_options(id) on delete cascade,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  primary key (product_id, option_id)
);
create index pco_option_idx on public.product_customization_options(option_id);

create trigger t_categories_upd before update on public.categories for each row execute function public.set_updated_at();
create trigger t_products_upd before update on public.products for each row execute function public.set_updated_at();
create trigger t_product_images_upd before update on public.product_images for each row execute function public.set_updated_at();
create trigger t_suppliers_upd before update on public.suppliers for each row execute function public.set_updated_at();
create trigger t_fabrics_upd before update on public.fabrics for each row execute function public.set_updated_at();
create trigger t_fabric_inventory_upd before update on public.fabric_inventory for each row execute function public.set_updated_at();
create trigger t_options_upd before update on public.customization_options for each row execute function public.set_updated_at();
create trigger t_values_upd before update on public.customization_values for each row execute function public.set_updated_at();

create trigger audit_products after insert or update or delete on public.products for each row execute function public.audit_trigger();
create trigger audit_fabrics after insert or update or delete on public.fabrics for each row execute function public.audit_trigger();
create trigger audit_values after insert or update or delete on public.customization_values for each row execute function public.audit_trigger();
create trigger audit_options after insert or update or delete on public.customization_options for each row execute function public.audit_trigger();
