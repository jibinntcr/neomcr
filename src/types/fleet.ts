export type UserRole =
  | "administrator"
  | "dispatch_operator"
  | "accounts"
  | "viewer";

export type DataMode = "postgres" | "supabase" | "demo";

export type DispatchStatus =
  | "draft"
  | "generated"
  | "released"
  | "dispatched"
  | "cancelled";

export type ReleaseStatus = "PENDING" | "RELEASED";

export type VoucherStatus =
  | "Draft"
  | "Generated"
  | "Shared"
  | "Printed"
  | "Dispatched"
  | "Cancelled";

export type CollectionStatus =
  | "Pending"
  | "Partially collected"
  | "Fully collected"
  | "Reconciled"
  | "Disputed";

export type CollectionMethod =
  | "Cash"
  | "Bank Transfer"
  | "UPI"
  | "Cheque"
  | "Agency Adjustment"
  | "Other";

export type VehicleCapacityPreset =
  | "10 MT"
  | "19 MT"
  | "25 MT"
  | "30 MT"
  | "36 MT"
  | "Custom";

export interface Profile {
  id: string;
  employee_code: string;
  full_name: string;
  email: string;
  phone: string;
  role: UserRole;
  designation: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Customer {
  id: string;
  code: string;
  name: string;
  contact_person: string;
  phone: string;
  email: string;
  gstin: string;
  city: string;
  state: string;
  default_destination: string;
  billing_address: string;
  notes: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface TransportAgency {
  id: string;
  code: string;
  name: string;
  contact_person: string;
  phone: string;
  alternate_phone?: string;
  gstin: string;
  pan: string;
  city: string;
  state: string;
  bank_account_info: string;
  notes?: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Driver {
  id: string;
  full_name: string;
  mobile: string;
  alternate_mobile?: string;
  license_number: string;
  transport_agency_id?: string | null;
  notes?: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Vehicle {
  id: string;
  registration_number: string;
  capacity_label: string;
  capacity_mt: number;
  vehicle_type: string;
  transport_agency_id?: string | null;
  default_driver_id?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface LocationRecord {
  id: string;
  name: string;
  location_type: "loading" | "destination" | "both";
  city: string;
  state: string;
  distance_km?: number | null;
  standard_customer_rate?: number | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Product {
  id: string;
  category: string;
  name: string;
  description: string;
  thickness_mm?: number | null;
  standard_size: string;
  approx_sheet_weight_kg?: number | null;
  hsn_code?: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface DispatchItemInput {
  id?: string;
  product_id?: string | null;
  product_category: string;
  material_description: string;
  sheets: number;
  weight_mt: number;
  remarks?: string;
  sort_order?: number;
}

export interface DispatchItem extends DispatchItemInput {
  id: string;
  dispatch_id: string;
  sort_order: number;
  created_at: string;
}

export interface DispatchRecord {
  id: string;
  dispatch_number: string;
  voucher_number: string;
  dispatch_date: string; // YYYY-MM-DD
  status: DispatchStatus;
  release_status: ReleaseStatus;

  // Booking details
  customer_id?: string | null;
  customer_name: string;
  sourcing_company: string;
  loading_location_id?: string | null;
  loading_location: string;
  destination_id?: string | null;
  destination: string;
  transport_agency_id?: string | null;
  transport_agency_name: string;

  // Vehicle details
  vehicle_id?: string | null;
  vehicle_number: string;
  vehicle_capacity: string;
  vehicle_capacity_mt: number;
  driver_id?: string | null;
  driver_name: string;
  driver_mobile: string;

  // Material summary & Customer-facing freight
  material_summary: string;
  total_sheets: number;
  total_weight_mt: number;
  customer_freight: number;
  remarks: string;

  // 7-point Dispatch Control Checklist
  chk_vehicle_entered: boolean;
  chk_weight_confirmed: boolean;
  chk_freight_confirmed: boolean;
  chk_voucher_generated: boolean;
  chk_voucher_shared: boolean;
  chk_collection_settled: boolean;
  chk_release_approved: boolean;

  // Exception Authorization
  exception_approved: boolean;
  exception_reason?: string | null;
  exception_approved_by?: string | null;
  exception_approved_by_name?: string | null;
  exception_approved_at?: string | null;

  released_by?: string | null;
  released_by_name?: string | null;
  released_at?: string | null;
  created_by?: string | null;
  created_by_name?: string | null;
  created_at: string;
  updated_at: string;

  items: DispatchItem[];
}

/**
 * STRICTLY PRIVATE INTERNAL FINANCIAL SETTLEMENT
 * Never passed to voucher PDF generator or unauthorized roles.
 */
export interface FreightSettlement {
  id: string;
  dispatch_id: string;
  customer_freight: number;
  actual_transport_cost: number;
  manual_adjustment: number;
  expected_margin: number; // (customer_freight - actual_transport_cost) + manual_adjustment
  amount_collected: number;
  pending_balance: number; // max(expected_margin - amount_collected, 0)
  collection_status: CollectionStatus;
  adjustment_reason?: string | null;
  adjusted_by?: string | null;
  adjusted_by_name?: string | null;
  adjusted_at?: string | null;
  last_collection_date?: string | null;
  last_collection_method?: string | null;
  last_collected_by_name?: string | null;
  notes?: string | null;
  created_at: string;
  updated_at: string;
}

export interface CollectionRecord {
  id: string;
  settlement_id: string;
  dispatch_id: string;
  amount: number;
  collection_date: string;
  collection_method: CollectionMethod;
  reference_number?: string;
  collected_by?: string | null;
  collected_by_name: string;
  remarks?: string;
  created_at: string;
}

export interface VoucherItemSnapshot {
  product_category: string;
  material_description: string;
  sheets: number;
  weight_mt: number;
  remarks?: string;
}

/**
 * CUSTOMER-FACING LORRY HIRE VOUCHER RECORD
 * Structurally excludes actual_transport_cost, expected_margin, and collections.
 */
export interface VoucherRecord {
  id: string;
  dispatch_id: string;
  voucher_number: string;
  version: number;
  is_latest: boolean;
  voucher_date: string;
  status: VoucherStatus;
  customer_name: string;
  sourcing_company: string;
  loading_location: string;
  destination: string;
  vehicle_number: string;
  vehicle_capacity: string;
  driver_name: string;
  driver_mobile: string;
  material_description: string;
  items_snapshot: VoucherItemSnapshot[];
  total_sheets: number;
  total_weight_mt: number;
  lorry_hire_amount: number;
  amount_in_words: string;
  remarks?: string;
  change_note?: string;
  generated_by?: string | null;
  generated_by_name?: string;
  generated_at: string;
  created_at: string;
}

export interface AuditLogRecord {
  id: string;
  entity_type:
    | "dispatch"
    | "voucher"
    | "freight_settlement"
    | "collection"
    | "release_exception"
    | "master_data";
  entity_id: string;
  reference_code: string;
  action: string;
  actor_id?: string | null;
  actor_name: string;
  actor_role: UserRole;
  reason?: string;
  previous_values?: Record<string, unknown> | null;
  new_values?: Record<string, unknown> | null;
  is_financial: boolean;
  created_at: string;
}

export interface CreateDispatchPayload {
  id?: string;
  dispatch_number?: string;
  voucher_number?: string;
  dispatch_date: string;
  status: DispatchStatus;
  customer_id?: string | null;
  customer_name: string;
  sourcing_company: string;
  loading_location_id?: string | null;
  loading_location: string;
  destination_id?: string | null;
  destination: string;
  transport_agency_id?: string | null;
  transport_agency_name: string;
  vehicle_id?: string | null;
  vehicle_number: string;
  vehicle_capacity: string;
  vehicle_capacity_mt: number;
  driver_id?: string | null;
  driver_name: string;
  driver_mobile: string;
  items: DispatchItemInput[];
  remarks: string;
  customer_freight: number;
  actual_transport_cost: number;
  manual_adjustment?: number;
  adjustment_reason?: string;
  generate_voucher_now?: boolean;
  change_note?: string;
}

export interface OfflineQueuedDispatch {
  queue_id: string;
  queued_at: string;
  payload: CreateDispatchPayload;
}

export interface DashboardMetrics {
  todayDate: string;
  todaysTrucksBooked: number;
  trucksDispatched: number;
  vouchersGenerated: number;
  vouchersPending: number;
  totalCustomerFreight: number;
  // Null when current user role is not authorized for internal financials
  totalActualTransportCost: number | null;
  totalFreightMargin: number | null;
  marginCollected: number | null;
  marginPendingCollection: number | null;
}

export interface RouteRateHistoryItem {
  dispatch_id: string;
  dispatch_date: string;
  voucher_number: string;
  loading_location: string;
  destination: string;
  vehicle_capacity: string;
  transport_agency_name: string;
  customer_freight: number;
  actual_transport_cost?: number | null;
  expected_margin?: number | null;
}
