import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

let _sql: NeonQueryFunction<false, false> | null = null;
let _initialized = false;

export function isNeonConfigured(): boolean {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  return Boolean(url && url.startsWith("postgres"));
}

export function getSql(): NeonQueryFunction<false, false> {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not configured");
  }
  if (!_sql) {
    _sql = neon(url);
  }
  return _sql;
}

/**
 * Idempotently initializes all 13 LorryFleet PostgreSQL tables,
 * pg_trgm fuzzy trigram GIN indexes, weighted tsvector full-text GIN indexes,
 * and ensures Administrator Muneer K H exists.
 */
export async function ensureFleetDatabaseSchema(): Promise<void> {
  if (_initialized) return;
  const sql = getSql();

  await sql`CREATE EXTENSION IF NOT EXISTS "pgcrypto"`;
  await sql`CREATE EXTENSION IF NOT EXISTS "pg_trgm"`;

  await sql`
    CREATE TABLE IF NOT EXISTS profiles (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      employee_code text UNIQUE,
      full_name text NOT NULL,
      email text UNIQUE NOT NULL,
      phone text DEFAULT '',
      role text NOT NULL DEFAULT 'viewer'
        CHECK (role IN ('administrator', 'dispatch_operator', 'accounts', 'viewer')),
      designation text DEFAULT '',
      is_active boolean NOT NULL DEFAULT true,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS customers (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      code text,
      name text NOT NULL,
      contact_person text DEFAULT '',
      phone text DEFAULT '',
      email text DEFAULT '',
      gstin text DEFAULT '',
      city text DEFAULT '',
      state text DEFAULT '',
      default_destination text DEFAULT '',
      billing_address text DEFAULT '',
      notes text DEFAULT '',
      is_active boolean NOT NULL DEFAULT true,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS transport_agencies (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      code text,
      name text NOT NULL,
      contact_person text DEFAULT '',
      phone text DEFAULT '',
      alternate_phone text DEFAULT '',
      gstin text DEFAULT '',
      pan text DEFAULT '',
      city text DEFAULT '',
      state text DEFAULT '',
      bank_account_info text DEFAULT '',
      notes text DEFAULT '',
      is_active boolean NOT NULL DEFAULT true,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS drivers (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      full_name text NOT NULL,
      mobile text NOT NULL,
      alternate_mobile text DEFAULT '',
      license_number text DEFAULT '',
      transport_agency_id uuid REFERENCES transport_agencies(id) ON DELETE SET NULL,
      notes text DEFAULT '',
      is_active boolean NOT NULL DEFAULT true,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS vehicles (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      registration_number text NOT NULL UNIQUE,
      capacity_label text NOT NULL DEFAULT '19 MT',
      capacity_mt numeric(10,2) NOT NULL DEFAULT 19.00,
      vehicle_type text DEFAULT 'Open Body Taurus',
      transport_agency_id uuid REFERENCES transport_agencies(id) ON DELETE SET NULL,
      default_driver_id uuid REFERENCES drivers(id) ON DELETE SET NULL,
      is_active boolean NOT NULL DEFAULT true,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS locations (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      name text NOT NULL,
      location_type text NOT NULL CHECK (location_type IN ('loading', 'destination', 'both')),
      city text DEFAULT '',
      state text NOT NULL DEFAULT '',
      distance_km integer,
      standard_customer_rate numeric(12,2),
      is_active boolean NOT NULL DEFAULT true,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS products (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      category text NOT NULL,
      name text NOT NULL,
      description text DEFAULT '',
      thickness_mm numeric(6,2),
      standard_size text DEFAULT '8x4 ft',
      approx_sheet_weight_kg numeric(8,3),
      hsn_code text DEFAULT '4412',
      is_active boolean NOT NULL DEFAULT true,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS dispatches (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      dispatch_number text NOT NULL UNIQUE,
      voucher_number text NOT NULL,
      dispatch_date text NOT NULL,
      status text NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'generated', 'released', 'dispatched', 'cancelled')),
      release_status text NOT NULL DEFAULT 'PENDING'
        CHECK (release_status IN ('PENDING', 'RELEASED')),
      customer_id uuid REFERENCES customers(id) ON DELETE SET NULL,
      customer_name text NOT NULL,
      sourcing_company text NOT NULL DEFAULT 'LORRYFLEET LOGISTICS',
      loading_location_id uuid REFERENCES locations(id) ON DELETE SET NULL,
      loading_location text NOT NULL,
      destination_id uuid REFERENCES locations(id) ON DELETE SET NULL,
      destination text NOT NULL,
      transport_agency_id uuid REFERENCES transport_agencies(id) ON DELETE SET NULL,
      transport_agency_name text DEFAULT '',
      vehicle_id uuid REFERENCES vehicles(id) ON DELETE SET NULL,
      vehicle_number text NOT NULL,
      vehicle_capacity text NOT NULL DEFAULT '19 MT',
      vehicle_capacity_mt numeric(10,2) DEFAULT 19,
      driver_id uuid REFERENCES drivers(id) ON DELETE SET NULL,
      driver_name text NOT NULL,
      driver_mobile text NOT NULL,
      material_summary text NOT NULL DEFAULT '',
      total_sheets integer NOT NULL DEFAULT 0,
      total_weight_mt numeric(10,3) NOT NULL DEFAULT 0,
      customer_freight numeric(12,2) NOT NULL DEFAULT 0,
      remarks text DEFAULT '',
      chk_vehicle_entered boolean NOT NULL DEFAULT false,
      chk_weight_confirmed boolean NOT NULL DEFAULT false,
      chk_freight_confirmed boolean NOT NULL DEFAULT false,
      chk_voucher_generated boolean NOT NULL DEFAULT false,
      chk_voucher_shared boolean NOT NULL DEFAULT false,
      chk_collection_settled boolean NOT NULL DEFAULT false,
      chk_release_approved boolean NOT NULL DEFAULT false,
      exception_approved boolean NOT NULL DEFAULT false,
      exception_reason text,
      exception_approved_by uuid,
      exception_approved_by_name text,
      exception_approved_at timestamptz,
      released_by uuid,
      released_by_name text,
      released_at timestamptz,
      created_by uuid,
      created_by_name text,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS dispatch_items (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      dispatch_id uuid NOT NULL REFERENCES dispatches(id) ON DELETE CASCADE,
      product_id uuid REFERENCES products(id) ON DELETE SET NULL,
      product_category text NOT NULL,
      material_description text NOT NULL,
      sheets integer NOT NULL DEFAULT 0,
      weight_mt numeric(10,3) NOT NULL DEFAULT 0,
      remarks text DEFAULT '',
      sort_order integer NOT NULL DEFAULT 0,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS freight_settlements (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      dispatch_id uuid NOT NULL UNIQUE REFERENCES dispatches(id) ON DELETE CASCADE,
      customer_freight numeric(12,2) NOT NULL DEFAULT 0,
      actual_transport_cost numeric(12,2) NOT NULL DEFAULT 0,
      manual_adjustment numeric(12,2) NOT NULL DEFAULT 0,
      expected_margin numeric(12,2) NOT NULL DEFAULT 0,
      amount_collected numeric(12,2) NOT NULL DEFAULT 0,
      pending_balance numeric(12,2) NOT NULL DEFAULT 0,
      collection_status text NOT NULL DEFAULT 'Pending'
        CHECK (collection_status IN ('Pending', 'Partially collected', 'Fully collected', 'Reconciled', 'Disputed')),
      adjustment_reason text,
      adjusted_by uuid,
      adjusted_by_name text,
      adjusted_at timestamptz,
      last_collection_date text,
      last_collection_method text,
      last_collected_by_name text,
      notes text,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS collections (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      settlement_id uuid NOT NULL REFERENCES freight_settlements(id) ON DELETE CASCADE,
      dispatch_id uuid NOT NULL REFERENCES dispatches(id) ON DELETE CASCADE,
      amount numeric(12,2) NOT NULL,
      collection_date text NOT NULL,
      collection_method text NOT NULL,
      reference_number text DEFAULT '',
      collected_by uuid,
      collected_by_name text NOT NULL,
      remarks text DEFAULT '',
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS vouchers (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      dispatch_id uuid NOT NULL REFERENCES dispatches(id) ON DELETE CASCADE,
      voucher_number text NOT NULL,
      version integer NOT NULL DEFAULT 1,
      is_latest boolean NOT NULL DEFAULT true,
      voucher_date text NOT NULL,
      status text NOT NULL DEFAULT 'Draft'
        CHECK (status IN ('Draft', 'Generated', 'Shared', 'Printed', 'Dispatched', 'Cancelled')),
      customer_name text NOT NULL,
      sourcing_company text NOT NULL DEFAULT 'LORRYFLEET LOGISTICS',
      loading_location text NOT NULL,
      destination text NOT NULL,
      vehicle_number text NOT NULL,
      vehicle_capacity text DEFAULT '19 MT',
      driver_name text NOT NULL,
      driver_mobile text NOT NULL,
      material_description text NOT NULL,
      items_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb,
      total_sheets integer NOT NULL DEFAULT 0,
      total_weight_mt numeric(10,3) NOT NULL DEFAULT 0,
      lorry_hire_amount numeric(12,2) NOT NULL DEFAULT 0,
      amount_in_words text NOT NULL,
      remarks text DEFAULT '',
      change_note text DEFAULT '',
      generated_by uuid,
      generated_by_name text DEFAULT '',
      generated_at timestamptz NOT NULL DEFAULT now(),
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (voucher_number, version)
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS audit_logs (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      entity_type text NOT NULL,
      entity_id uuid NOT NULL,
      reference_code text DEFAULT '',
      action text NOT NULL,
      actor_id uuid,
      actor_name text NOT NULL,
      actor_role text NOT NULL,
      reason text,
      previous_values jsonb,
      new_values jsonb,
      is_financial boolean NOT NULL DEFAULT false,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `;

  // PostgreSQL Full-Text (GIN tsvector) & Fuzzy Trigram (pg_trgm GIN) Search Indexes
  await sql`
    CREATE INDEX IF NOT EXISTS idx_vouchers_trgm_search ON vouchers
    USING GIN ((
      voucher_number || ' ' ||
      regexp_replace(vehicle_number, '[^A-Za-z0-9]', '', 'g') || ' ' ||
      vehicle_number || ' ' ||
      customer_name || ' ' ||
      destination || ' ' ||
      driver_name || ' ' ||
      driver_mobile || ' ' ||
      material_description
    ) gin_trgm_ops)
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_vouchers_fts_search ON vouchers
    USING GIN (
      to_tsvector(
        'simple',
        coalesce(voucher_number, '') || ' ' ||
        coalesce(vehicle_number, '') || ' ' ||
        coalesce(customer_name, '') || ' ' ||
        coalesce(destination, '') || ' ' ||
        coalesce(driver_name, '') || ' ' ||
        coalesce(material_description, '')
      )
    )
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_dispatches_trgm_search ON dispatches
    USING GIN ((
      dispatch_number || ' ' ||
      voucher_number || ' ' ||
      regexp_replace(vehicle_number, '[^A-Za-z0-9]', '', 'g') || ' ' ||
      vehicle_number || ' ' ||
      customer_name || ' ' ||
      destination || ' ' ||
      coalesce(transport_agency_name, '') || ' ' ||
      driver_name
    ) gin_trgm_ops)
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_customers_trgm ON customers
    USING GIN ((name || ' ' || coalesce(city, '') || ' ' || coalesce(phone, '')) gin_trgm_ops)
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_vehicles_trgm ON vehicles
    USING GIN ((registration_number || ' ' || regexp_replace(registration_number, '[^A-Za-z0-9]', '', 'g')) gin_trgm_ops)
  `;

  // Ensure Administrator Muneer K H exists
  await sql`
    INSERT INTO profiles (id, employee_code, full_name, email, phone, role, designation, is_active)
    VALUES (
      '00000000-0000-4000-8000-000000000001',
      'EMP-001',
      'Muneer K H',
      'muneerkh786@gmail.com',
      '',
      'administrator',
      'Managing Administrator',
      true
    )
    ON CONFLICT (id) DO NOTHING
  `;

  _initialized = true;
}
