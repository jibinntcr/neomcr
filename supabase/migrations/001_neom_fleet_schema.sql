-- ============================================================================
-- LORRYFLEET — Production PostgreSQL Schema & Row Level Security (Supabase)
-- Business: Engineered Wood Panels Trading & Interstate Distribution, Kerala
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. PROFILES (Employees & Role-Based Access Control)
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  employee_code text unique,
  full_name text not null,
  email text unique not null,
  phone text,
  role text not null default 'viewer'
    check (role in ('administrator', 'dispatch_operator', 'accounts', 'viewer')),
  designation text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_role on public.profiles(role);
create index if not exists idx_profiles_active on public.profiles(is_active);

-- Helper functions for RLS
create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select role from public.profiles where id = auth.uid() and is_active = true),
    'viewer'
  );
$$;

create or replace function public.can_access_internal_finance()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.current_user_role() in ('administrator', 'accounts');
$$;

create or replace function public.can_manage_dispatches()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.current_user_role() in ('administrator', 'dispatch_operator');
$$;

-- Trigger to auto-create profile on Supabase signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    new.email,
    coalesce(new.raw_user_meta_data->>'role', 'dispatch_operator')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Updated_at trigger helper
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 2. CUSTOMERS
-- ----------------------------------------------------------------------------
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  code text unique,
  name text not null,
  contact_person text,
  phone text,
  email text,
  gstin text,
  city text,
  state text,
  default_destination text,
  billing_address text,
  notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_customers_name on public.customers(name);
create index if not exists idx_customers_state on public.customers(state);

-- ----------------------------------------------------------------------------
-- 3. TRANSPORT AGENCIES
-- ----------------------------------------------------------------------------
create table if not exists public.transport_agencies (
  id uuid primary key default gen_random_uuid(),
  code text unique,
  name text not null,
  contact_person text,
  phone text,
  alternate_phone text,
  gstin text,
  pan text,
  city text,
  state text,
  bank_account_info text,
  notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_transport_agencies_name on public.transport_agencies(name);

-- ----------------------------------------------------------------------------
-- 4. DRIVERS
-- ----------------------------------------------------------------------------
create table if not exists public.drivers (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  mobile text not null,
  alternate_mobile text,
  license_number text,
  transport_agency_id uuid references public.transport_agencies(id) on delete set null,
  notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_drivers_name on public.drivers(full_name);
create index if not exists idx_drivers_mobile on public.drivers(mobile);
create index if not exists idx_drivers_agency on public.drivers(transport_agency_id);

-- ----------------------------------------------------------------------------
-- 5. VEHICLES
-- ----------------------------------------------------------------------------
create table if not exists public.vehicles (
  id uuid primary key default gen_random_uuid(),
  registration_number text not null unique,
  capacity_label text not null default '19 MT',
  capacity_mt numeric(10,2) not null default 19.00,
  vehicle_type text default 'Open Body Taurus',
  transport_agency_id uuid references public.transport_agencies(id) on delete set null,
  default_driver_id uuid references public.drivers(id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_vehicles_reg on public.vehicles(registration_number);
create index if not exists idx_vehicles_agency on public.vehicles(transport_agency_id);

-- ----------------------------------------------------------------------------
-- 6. LOCATIONS (Loading Warehouses & Interstate Destinations)
-- ----------------------------------------------------------------------------
create table if not exists public.locations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  location_type text not null check (location_type in ('loading', 'destination', 'both')),
  city text,
  state text not null,
  distance_km integer,
  standard_customer_rate numeric(12,2),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_locations_type on public.locations(location_type);

-- ----------------------------------------------------------------------------
-- 7. PRODUCTS (Engineered Wood Panel Categories & SKUs)
-- ----------------------------------------------------------------------------
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  category text not null,
  name text not null,
  description text,
  thickness_mm numeric(6,2),
  standard_size text default '8x4 ft',
  approx_sheet_weight_kg numeric(8,3),
  hsn_code text default '4412',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_products_category on public.products(category);

-- ----------------------------------------------------------------------------
-- 8. DISPATCHES (Customer-safe operational booking & dispatch release control)
-- ----------------------------------------------------------------------------
create table if not exists public.dispatches (
  id uuid primary key default gen_random_uuid(),
  dispatch_number text not null unique,
  voucher_number text not null,
  dispatch_date date not null default current_date,
  status text not null default 'draft'
    check (status in ('draft', 'generated', 'released', 'dispatched', 'cancelled')),
  release_status text not null default 'PENDING'
    check (release_status in ('PENDING', 'RELEASED')),

  -- Booking & Route
  customer_id uuid references public.customers(id) on delete set null,
  customer_name text not null,
  sourcing_company text not null default 'LORRYFLEET LOGISTICS',
  loading_location_id uuid references public.locations(id) on delete set null,
  loading_location text not null,
  destination_id uuid references public.locations(id) on delete set null,
  destination text not null,
  transport_agency_id uuid references public.transport_agencies(id) on delete set null,
  transport_agency_name text,

  -- Vehicle & Driver
  vehicle_id uuid references public.vehicles(id) on delete set null,
  vehicle_number text not null,
  vehicle_capacity text not null default '19 MT',
  vehicle_capacity_mt numeric(10,2),
  driver_id uuid references public.drivers(id) on delete set null,
  driver_name text not null,
  driver_mobile text not null,

  -- Aggregated Cargo & Customer Freight (Safe for customer-facing voucher)
  material_summary text not null default '',
  total_sheets integer not null default 0 check (total_sheets >= 0),
  total_weight_mt numeric(10,3) not null default 0 check (total_weight_mt >= 0),
  customer_freight numeric(12,2) not null default 0 check (customer_freight >= 0),
  remarks text,

  -- Dispatch Control Checklist (7 required checks)
  chk_vehicle_entered boolean not null default false,
  chk_weight_confirmed boolean not null default false,
  chk_freight_confirmed boolean not null default false,
  chk_voucher_generated boolean not null default false,
  chk_voucher_shared boolean not null default false,
  chk_collection_settled boolean not null default false,
  chk_release_approved boolean not null default false,

  -- Exception Governance
  exception_approved boolean not null default false,
  exception_reason text,
  exception_approved_by uuid references public.profiles(id) on delete set null,
  exception_approved_by_name text,
  exception_approved_at timestamptz,

  released_by uuid references public.profiles(id) on delete set null,
  released_by_name text,
  released_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_dispatches_date on public.dispatches(dispatch_date desc);
create index if not exists idx_dispatches_voucher on public.dispatches(voucher_number);
create index if not exists idx_dispatches_vehicle on public.dispatches(vehicle_number);
create index if not exists idx_dispatches_customer on public.dispatches(customer_name);
create index if not exists idx_dispatches_release_status on public.dispatches(release_status);

-- ----------------------------------------------------------------------------
-- 9. DISPATCH ITEMS (Multiple product lines per truck dispatch)
-- ----------------------------------------------------------------------------
create table if not exists public.dispatch_items (
  id uuid primary key default gen_random_uuid(),
  dispatch_id uuid not null references public.dispatches(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_category text not null,
  material_description text not null,
  sheets integer not null default 0 check (sheets >= 0),
  weight_mt numeric(10,3) not null default 0 check (weight_mt >= 0),
  remarks text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_dispatch_items_dispatch on public.dispatch_items(dispatch_id);

-- ----------------------------------------------------------------------------
-- 10. FREIGHT SETTLEMENTS (STRICTLY PRIVATE INTERNAL COST & MARGIN)
-- Never exposed in customer vouchers or unauthorized roles.
-- ----------------------------------------------------------------------------
create table if not exists public.freight_settlements (
  id uuid primary key default gen_random_uuid(),
  dispatch_id uuid not null unique references public.dispatches(id) on delete cascade,
  customer_freight numeric(12,2) not null default 0,
  actual_transport_cost numeric(12,2) not null default 0,
  manual_adjustment numeric(12,2) not null default 0,
  expected_margin numeric(12,2) generated always as (
    (customer_freight - actual_transport_cost) + manual_adjustment
  ) stored,
  amount_collected numeric(12,2) not null default 0 check (amount_collected >= 0),
  pending_balance numeric(12,2) generated always as (
    greatest(((customer_freight - actual_transport_cost) + manual_adjustment) - amount_collected, 0)
  ) stored,
  collection_status text not null default 'Pending'
    check (collection_status in ('Pending', 'Partially collected', 'Fully collected', 'Reconciled', 'Disputed')),
  adjustment_reason text,
  adjusted_by uuid references public.profiles(id) on delete set null,
  adjusted_by_name text,
  adjusted_at timestamptz,
  last_collection_date date,
  last_collection_method text,
  last_collected_by_name text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_freight_settlements_status on public.freight_settlements(collection_status);
create index if not exists idx_freight_settlements_dispatch on public.freight_settlements(dispatch_id);

-- ----------------------------------------------------------------------------
-- 11. COLLECTIONS (Individual Margin Collection Receipts — Never auto-collected)
-- ----------------------------------------------------------------------------
create table if not exists public.collections (
  id uuid primary key default gen_random_uuid(),
  settlement_id uuid not null references public.freight_settlements(id) on delete cascade,
  dispatch_id uuid not null references public.dispatches(id) on delete cascade,
  amount numeric(12,2) not null check (amount > 0),
  collection_date date not null default current_date,
  collection_method text not null
    check (collection_method in ('Cash', 'Bank Transfer', 'UPI', 'Cheque', 'Agency Adjustment', 'Other')),
  reference_number text,
  collected_by uuid references public.profiles(id) on delete set null,
  collected_by_name text not null,
  remarks text,
  created_at timestamptz not null default now()
);

create index if not exists idx_collections_dispatch on public.collections(dispatch_id);
create index if not exists idx_collections_date on public.collections(collection_date desc);

-- ----------------------------------------------------------------------------
-- 12. VOUCHERS (Customer-Facing Versioned Voucher Ledger — Never silently overwritten)
-- ----------------------------------------------------------------------------
create table if not exists public.vouchers (
  id uuid primary key default gen_random_uuid(),
  dispatch_id uuid not null references public.dispatches(id) on delete cascade,
  voucher_number text not null,
  version integer not null default 1,
  is_latest boolean not null default true,
  voucher_date date not null,
  status text not null default 'Draft'
    check (status in ('Draft', 'Generated', 'Shared', 'Printed', 'Dispatched', 'Cancelled')),
  -- Customer-safe snapshot ONLY (NO actual_transport_cost, NO margin)
  customer_name text not null,
  sourcing_company text not null default 'LORRYFLEET LOGISTICS',
  loading_location text not null,
  destination text not null,
  vehicle_number text not null,
  vehicle_capacity text,
  driver_name text not null,
  driver_mobile text not null,
  material_description text not null,
  items_snapshot jsonb not null default '[]'::jsonb,
  total_sheets integer not null default 0,
  total_weight_mt numeric(10,3) not null default 0,
  lorry_hire_amount numeric(12,2) not null default 0,
  amount_in_words text not null,
  remarks text,
  change_note text,
  generated_by uuid references public.profiles(id) on delete set null,
  generated_by_name text,
  generated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (voucher_number, version)
);

create index if not exists idx_vouchers_number on public.vouchers(voucher_number);
create index if not exists idx_vouchers_dispatch on public.vouchers(dispatch_id);
create index if not exists idx_vouchers_date on public.vouchers(voucher_date desc);
create index if not exists idx_vouchers_status on public.vouchers(status);

-- ----------------------------------------------------------------------------
-- 13. AUDIT LOGS (Immutable operational & financial settlement audit trail)
-- ----------------------------------------------------------------------------
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null
    check (entity_type in ('dispatch', 'voucher', 'freight_settlement', 'collection', 'release_exception', 'master_data')),
  entity_id uuid not null,
  reference_code text,
  action text not null,
  actor_id uuid references public.profiles(id) on delete set null,
  actor_name text not null,
  actor_role text not null,
  reason text,
  previous_values jsonb,
  new_values jsonb,
  is_financial boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_entity on public.audit_logs(entity_type, entity_id);
create index if not exists idx_audit_logs_created on public.audit_logs(created_at desc);

-- Attach updated_at triggers
drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at before update on public.profiles for each row execute function public.set_updated_at();

drop trigger if exists trg_customers_updated_at on public.customers;
create trigger trg_customers_updated_at before update on public.customers for each row execute function public.set_updated_at();

drop trigger if exists trg_agencies_updated_at on public.transport_agencies;
create trigger trg_agencies_updated_at before update on public.transport_agencies for each row execute function public.set_updated_at();

drop trigger if exists trg_drivers_updated_at on public.drivers;
create trigger trg_drivers_updated_at before update on public.drivers for each row execute function public.set_updated_at();

drop trigger if exists trg_vehicles_updated_at on public.vehicles;
create trigger trg_vehicles_updated_at before update on public.vehicles for each row execute function public.set_updated_at();

drop trigger if exists trg_locations_updated_at on public.locations;
create trigger trg_locations_updated_at before update on public.locations for each row execute function public.set_updated_at();

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at before update on public.products for each row execute function public.set_updated_at();

drop trigger if exists trg_dispatches_updated_at on public.dispatches;
create trigger trg_dispatches_updated_at before update on public.dispatches for each row execute function public.set_updated_at();

drop trigger if exists trg_settlements_updated_at on public.freight_settlements;
create trigger trg_settlements_updated_at before update on public.freight_settlements for each row execute function public.set_updated_at();

-- ============================================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.customers enable row level security;
alter table public.transport_agencies enable row level security;
alter table public.drivers enable row level security;
alter table public.vehicles enable row level security;
alter table public.locations enable row level security;
alter table public.products enable row level security;
alter table public.dispatches enable row level security;
alter table public.dispatch_items enable row level security;
alter table public.freight_settlements enable row level security;
alter table public.collections enable row level security;
alter table public.vouchers enable row level security;
alter table public.audit_logs enable row level security;

-- Profiles: All authenticated users can view profiles; only administrators can modify roles
create policy "profiles_select_authenticated" on public.profiles
  for select to authenticated using (true);

create policy "profiles_update_self_or_admin" on public.profiles
  for update to authenticated
  using (id = auth.uid() or public.current_user_role() = 'administrator')
  with check (id = auth.uid() or public.current_user_role() = 'administrator');

create policy "profiles_insert_admin" on public.profiles
  for insert to authenticated
  with check (id = auth.uid() or public.current_user_role() = 'administrator');

-- Master tables: All authenticated users can read; Admin, Dispatch Operator & Accounts can write
create policy "customers_select" on public.customers for select to authenticated using (true);
create policy "customers_modify" on public.customers for all to authenticated
  using (public.current_user_role() in ('administrator', 'dispatch_operator', 'accounts'))
  with check (public.current_user_role() in ('administrator', 'dispatch_operator', 'accounts'));

create policy "agencies_select" on public.transport_agencies for select to authenticated using (true);
create policy "agencies_modify" on public.transport_agencies for all to authenticated
  using (public.current_user_role() in ('administrator', 'dispatch_operator', 'accounts'))
  with check (public.current_user_role() in ('administrator', 'dispatch_operator', 'accounts'));

create policy "drivers_select" on public.drivers for select to authenticated using (true);
create policy "drivers_modify" on public.drivers for all to authenticated
  using (public.current_user_role() in ('administrator', 'dispatch_operator'))
  with check (public.current_user_role() in ('administrator', 'dispatch_operator'));

create policy "vehicles_select" on public.vehicles for select to authenticated using (true);
create policy "vehicles_modify" on public.vehicles for all to authenticated
  using (public.current_user_role() in ('administrator', 'dispatch_operator'))
  with check (public.current_user_role() in ('administrator', 'dispatch_operator'));

create policy "locations_select" on public.locations for select to authenticated using (true);
create policy "locations_modify" on public.locations for all to authenticated
  using (public.current_user_role() in ('administrator', 'dispatch_operator'))
  with check (public.current_user_role() in ('administrator', 'dispatch_operator'));

create policy "products_select" on public.products for select to authenticated using (true);
create policy "products_modify" on public.products for all to authenticated
  using (public.current_user_role() in ('administrator', 'dispatch_operator'))
  with check (public.current_user_role() in ('administrator', 'dispatch_operator'));

-- Dispatches & Dispatch Items & Vouchers:
-- Readable by all authenticated roles; writable by Administrator & Dispatch Operator (and Accounts for settlement status flags)
create policy "dispatches_select" on public.dispatches for select to authenticated using (true);
create policy "dispatches_insert" on public.dispatches for insert to authenticated
  with check (public.can_manage_dispatches());
create policy "dispatches_update" on public.dispatches for update to authenticated
  using (public.current_user_role() in ('administrator', 'dispatch_operator', 'accounts'))
  with check (public.current_user_role() in ('administrator', 'dispatch_operator', 'accounts'));
create policy "dispatches_delete" on public.dispatches for delete to authenticated
  using (public.current_user_role() = 'administrator');

create policy "dispatch_items_select" on public.dispatch_items for select to authenticated using (true);
create policy "dispatch_items_modify" on public.dispatch_items for all to authenticated
  using (public.can_manage_dispatches())
  with check (public.can_manage_dispatches());

create policy "vouchers_select" on public.vouchers for select to authenticated using (true);
create policy "vouchers_insert" on public.vouchers for insert to authenticated
  with check (public.can_manage_dispatches());
create policy "vouchers_update" on public.vouchers for update to authenticated
  using (public.can_manage_dispatches())
  with check (public.can_manage_dispatches());

-- CONFIDENTIAL INTERNAL FINANCIAL TABLES: freight_settlements & collections
-- Strictly accessible ONLY to 'administrator' and 'accounts'
create policy "settlements_finance_only_select" on public.freight_settlements
  for select to authenticated
  using (public.can_access_internal_finance());

create policy "settlements_finance_only_modify" on public.freight_settlements
  for all to authenticated
  using (public.can_access_internal_finance())
  with check (public.can_access_internal_finance());

create policy "collections_finance_only_select" on public.collections
  for select to authenticated
  using (public.can_access_internal_finance());

create policy "collections_finance_only_modify" on public.collections
  for all to authenticated
  using (public.can_access_internal_finance())
  with check (public.can_access_internal_finance());

-- Secure RPC so a Dispatch Operator creating a booking can initialize the settlement row
-- without gaining SELECT access to freight_settlements
create or replace function public.initialize_dispatch_settlement(
  p_dispatch_id uuid,
  p_customer_freight numeric,
  p_actual_transport_cost numeric
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_user_role() not in ('administrator', 'dispatch_operator', 'accounts') then
    raise exception 'Unauthorized role for initializing settlement';
  end if;

  insert into public.freight_settlements (
    dispatch_id,
    customer_freight,
    actual_transport_cost,
    collection_status
  )
  values (
    p_dispatch_id,
    coalesce(p_customer_freight, 0),
    coalesce(p_actual_transport_cost, 0),
    'Pending'
  )
  on conflict (dispatch_id) do update
    set customer_freight = excluded.customer_freight
    where public.can_access_internal_finance();
end;
$$;

-- Audit Logs: Financial audit rows visible only to Administrator & Accounts; operational audit rows visible to all authenticated
create policy "audit_logs_select" on public.audit_logs
  for select to authenticated
  using (not is_financial or public.can_access_internal_finance());

create policy "audit_logs_insert" on public.audit_logs
  for insert to authenticated
  with check (public.current_user_role() in ('administrator', 'dispatch_operator', 'accounts'));
