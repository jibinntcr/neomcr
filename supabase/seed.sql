-- ============================================================================
-- NEOM FLEET — Clean Production Initialization Script (NEOM PANELS)
-- Clears any sample records and configures Muneer K H as Administrator.
-- ============================================================================

truncate table
  public.audit_logs,
  public.collections,
  public.freight_settlements,
  public.vouchers,
  public.dispatch_items,
  public.dispatches,
  public.vehicles,
  public.drivers,
  public.transport_agencies,
  public.customers,
  public.locations,
  public.products
restart identity cascade;

-- Promote Muneer K H's Supabase Auth account to Administrator once registered:
update public.profiles
set
  full_name = 'Muneer K H',
  employee_code = 'EMP-001',
  role = 'administrator',
  designation = 'Administrator — NEOM PANELS',
  is_active = true
where lower(email) = 'muneer@neompanels.in';
