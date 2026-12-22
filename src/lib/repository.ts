import { createInitialDemoDatabase, type DemoDatabaseState } from "@/lib/demo-seed";
import {
  amountToIndianWords,
  calculateFreightMargin,
  canApproveReleaseException,
  canCreateOrEditDispatch,
  canEditMasterData,
  canManageCollections,
  canViewInternalFinancials,
  generateNextCode,
  getTodayISO,
  normalizeVehicleRegistration,
} from "@/lib/format";
import {
  getActiveDataMode,
  getSupabaseBrowserClient,
} from "@/lib/supabase/client";
import type {
  AuditLogRecord,
  CollectionMethod,
  CollectionRecord,
  CollectionStatus,
  CreateDispatchPayload,
  Customer,
  DashboardMetrics,
  DispatchItem,
  DispatchRecord,
  Driver,
  FreightSettlement,
  LocationRecord,
  OfflineQueuedDispatch,
  Product,
  Profile,
  RouteRateHistoryItem,
  TransportAgency,
  Vehicle,
  VoucherRecord,
  VoucherStatus,
} from "@/types/fleet";

// Strictly isolated local storage keys (v3 LorryFleet clean slate)
const DEMO_DB_KEY = "lorryfleet_clean_db_v3";
const DEMO_ACTIVE_PROFILE_KEY = "lorryfleet_active_profile_v3";
const DISPATCH_AUTODRAFT_KEY = "lorryfleet_dispatch_autodraft_v3";
const OFFLINE_QUEUE_KEY = "lorryfleet_offline_queue_v3";
const SIMULATED_OFFLINE_KEY = "lorryfleet_simulated_offline_v3";

function uuid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// ============================================================================
// LOCAL DEMO DATABASE STORE (Isolated from Production)
// ============================================================================

export function loadDemoDb(): DemoDatabaseState {
  if (typeof window === "undefined") {
    return createInitialDemoDatabase();
  }
  try {
    const raw = window.localStorage.getItem(DEMO_DB_KEY);
    if (!raw) {
      const seed = createInitialDemoDatabase();
      window.localStorage.setItem(DEMO_DB_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw) as DemoDatabaseState;
    if (!parsed || parsed.version !== 3 || !Array.isArray(parsed.dispatches)) {
      const seed = createInitialDemoDatabase();
      window.localStorage.setItem(DEMO_DB_KEY, JSON.stringify(seed));
      return seed;
    }
    return parsed;
  } catch {
    return createInitialDemoDatabase();
  }
}

export function saveDemoDb(db: DemoDatabaseState): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(DEMO_DB_KEY, JSON.stringify(db));
  window.dispatchEvent(new CustomEvent("lorryfleet-db-updated"));
}

export function resetDemoDatabase(): DemoDatabaseState {
  const seed = createInitialDemoDatabase();
  if (typeof window !== "undefined") {
    window.localStorage.setItem(DEMO_DB_KEY, JSON.stringify(seed));
    window.dispatchEvent(new CustomEvent("lorryfleet-db-updated"));
  }
  return seed;
}

export function getDemoActiveProfileId(): string {
  if (typeof window === "undefined") {
    return "00000000-0000-4000-8000-000000000001";
  }
  return (
    window.localStorage.getItem(DEMO_ACTIVE_PROFILE_KEY) ||
    "00000000-0000-4000-8000-000000000001"
  );
}

export function setDemoActiveProfileId(profileId: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(DEMO_ACTIVE_PROFILE_KEY, profileId);
  window.dispatchEvent(new CustomEvent("lorryfleet-auth-updated"));
}

// ============================================================================
// OFFLINE DRAFT & BACKGROUND SYNC QUEUE
// ============================================================================

export function saveDispatchAutoDraft(
  draft: Partial<CreateDispatchPayload> & { updatedAt?: string }
): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(
    DISPATCH_AUTODRAFT_KEY,
    JSON.stringify({ ...draft, updatedAt: new Date().toISOString() })
  );
}

export function loadDispatchAutoDraft():
  | (Partial<CreateDispatchPayload> & { updatedAt?: string })
  | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(DISPATCH_AUTODRAFT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearDispatchAutoDraft(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(DISPATCH_AUTODRAFT_KEY);
}

export function getSimulatedOffline(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(SIMULATED_OFFLINE_KEY) === "true";
}

export function setSimulatedOffline(offline: boolean): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(SIMULATED_OFFLINE_KEY, offline ? "true" : "false");
  window.dispatchEvent(new CustomEvent("lorryfleet-network-updated"));
}

export function isCurrentlyOffline(): boolean {
  if (typeof window === "undefined") return false;
  return !window.navigator.onLine || getSimulatedOffline();
}

export function getOfflineQueue(): OfflineQueuedDispatch[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(OFFLINE_QUEUE_KEY);
    return raw ? (JSON.parse(raw) as OfflineQueuedDispatch[]) : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineDispatch(
  payload: CreateDispatchPayload
): OfflineQueuedDispatch {
  const queue = getOfflineQueue();
  const entry: OfflineQueuedDispatch = {
    queue_id: uuid(),
    queued_at: new Date().toISOString(),
    payload,
  };
  queue.push(entry);
  if (typeof window !== "undefined") {
    window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
    window.dispatchEvent(new CustomEvent("lorryfleet-network-updated"));
  }
  return entry;
}

export async function syncOfflineQueue(actor: Profile): Promise<number> {
  if (isCurrentlyOffline()) return 0;
  const queue = getOfflineQueue();
  if (queue.length === 0) return 0;

  let synced = 0;
  const remaining: OfflineQueuedDispatch[] = [];
  for (const item of queue) {
    try {
      await createOrUpdateDispatch(item.payload, actor, { bypassOfflineCheck: true });
      synced++;
    } catch {
      remaining.push(item);
    }
  }
  if (typeof window !== "undefined") {
    window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(remaining));
    window.dispatchEvent(new CustomEvent("lorryfleet-network-updated"));
  }
  return synced;
}

// ============================================================================
// CUSTOMER-SAFE VOUCHER BUILDER (Strict Data Sanitization)
// ============================================================================

function buildMaterialSummary(items: DispatchItem[]): string {
  if (items.length === 0) return "Engineered Wood Panels";
  if (items.length === 1) {
    return items[0].material_description || items[0].product_category;
  }
  return items
    .map(
      (it) =>
        `${it.material_description || it.product_category} (${it.sheets} sh)`
    )
    .join(" + ");
}

function buildCustomerSafeVoucher(params: {
  id: string;
  dispatch: DispatchRecord;
  version: number;
  status: VoucherStatus;
  changeNote?: string;
  actor: Profile;
}): VoucherRecord {
  const { id, dispatch, version, status, changeNote, actor } = params;
  const now = new Date().toISOString();
  // Explicitly construct ONLY customer-facing fields (zero cost/margin leakage)
  return {
    id,
    dispatch_id: dispatch.id,
    voucher_number: dispatch.voucher_number,
    version,
    is_latest: true,
    voucher_date: dispatch.dispatch_date,
    status,
    customer_name: dispatch.customer_name,
    sourcing_company: dispatch.sourcing_company || "LORRYFLEET LOGISTICS",
    loading_location: dispatch.loading_location,
    destination: dispatch.destination,
    vehicle_number: dispatch.vehicle_number,
    vehicle_capacity: dispatch.vehicle_capacity,
    driver_name: dispatch.driver_name,
    driver_mobile: dispatch.driver_mobile,
    material_description: dispatch.material_summary,
    items_snapshot: dispatch.items.map((it) => ({
      product_category: it.product_category,
      material_description: it.material_description,
      sheets: it.sheets,
      weight_mt: it.weight_mt,
      remarks: it.remarks,
    })),
    total_sheets: dispatch.total_sheets,
    total_weight_mt: dispatch.total_weight_mt,
    lorry_hire_amount: dispatch.customer_freight,
    amount_in_words: amountToIndianWords(dispatch.customer_freight),
    remarks: dispatch.remarks,
    change_note: changeNote || (version === 1 ? "Initial voucher" : `Revision v${version}`),
    generated_by: actor.id,
    generated_by_name: actor.full_name,
    generated_at: now,
    created_at: now,
  };
}

// ============================================================================
// REPOSITORY QUERIES & OPERATIONS
// ============================================================================

let detectedCloudPostgres = false;

export function isCloudPostgresActive(): boolean {
  return detectedCloudPostgres;
}

export async function fetchAllFleetData(actor: Profile): Promise<{
  dataMode?: "postgres" | "supabase" | "demo";
  dispatches: DispatchRecord[];
  vouchers: VoucherRecord[];
  settlements: FreightSettlement[];
  collections: CollectionRecord[];
  auditLogs: AuditLogRecord[];
  customers: Customer[];
  agencies: TransportAgency[];
  drivers: Driver[];
  vehicles: Vehicle[];
  locations: LocationRecord[];
  products: Product[];
  employees: Profile[];
}> {
  // 1. Try Managed Cloud PostgreSQL API (/api/fleet -> Neon PostgreSQL lorryfleet-db) when running in browser
  if (typeof window !== "undefined" && typeof window.fetch === "function") {
    try {
      const res = await window.fetch(
        `/api/fleet?role=${encodeURIComponent(actor.role)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const json = await res.json();
        if (json && json.configured === true) {
          detectedCloudPostgres = true;
          return {
            dataMode: "postgres",
            dispatches: json.dispatches || [],
            vouchers: json.vouchers || [],
            settlements: json.settlements || [],
            collections: json.collections || [],
            auditLogs: json.auditLogs || [],
            customers: json.customers || [],
            agencies: json.agencies || [],
            drivers: json.drivers || [],
            vehicles: json.vehicles || [],
            locations: json.locations || [],
            products: json.products || [],
            employees: json.employees || [],
          };
        }
      }
    } catch {
      // Fall through to offline / local store if network unreachable
    }
  }

  const mode = getActiveDataMode();
  const financeAllowed = canViewInternalFinancials(actor.role);

  if (mode === "supabase") {
    const supabase = getSupabaseBrowserClient()!;
    const [
      dispatchesRes,
      itemsRes,
      vouchersRes,
      customersRes,
      agenciesRes,
      driversRes,
      vehiclesRes,
      locationsRes,
      productsRes,
      profilesRes,
      auditRes,
    ] = await Promise.all([
      supabase
        .from("dispatches")
        .select("*")
        .order("dispatch_date", { ascending: false })
        .order("created_at", { ascending: false }),
      supabase
        .from("dispatch_items")
        .select("*")
        .order("sort_order", { ascending: true }),
      supabase
        .from("vouchers")
        .select("*")
        .order("voucher_date", { ascending: false })
        .order("version", { ascending: false }),
      supabase.from("customers").select("*").order("name"),
      supabase.from("transport_agencies").select("*").order("name"),
      supabase.from("drivers").select("*").order("full_name"),
      supabase.from("vehicles").select("*").order("registration_number"),
      supabase.from("locations").select("*").order("name"),
      supabase.from("products").select("*").order("category"),
      supabase.from("profiles").select("*").order("full_name"),
      supabase
        .from("audit_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200),
    ]);

    const itemsByDispatch = new Map<string, DispatchItem[]>();
    for (const rawItem of (itemsRes.data || []) as DispatchItem[]) {
      const arr = itemsByDispatch.get(rawItem.dispatch_id) || [];
      arr.push({
        ...rawItem,
        sheets: Number(rawItem.sheets || 0),
        weight_mt: Number(rawItem.weight_mt || 0),
      });
      itemsByDispatch.set(rawItem.dispatch_id, arr);
    }

    const dispatches: DispatchRecord[] = ((dispatchesRes.data || []) as DispatchRecord[]).map(
      (d) => ({
        ...d,
        total_sheets: Number(d.total_sheets || 0),
        total_weight_mt: Number(d.total_weight_mt || 0),
        customer_freight: Number(d.customer_freight || 0),
        vehicle_capacity_mt: Number(d.vehicle_capacity_mt || 0),
        items: itemsByDispatch.get(d.id) || [],
      })
    );

    let settlements: FreightSettlement[] = [];
    let collections: CollectionRecord[] = [];
    if (financeAllowed) {
      const [sRes, cRes] = await Promise.all([
        supabase
          .from("freight_settlements")
          .select("*")
          .order("created_at", { ascending: false }),
        supabase
          .from("collections")
          .select("*")
          .order("collection_date", { ascending: false }),
      ]);
      settlements = ((sRes.data || []) as FreightSettlement[]).map((s) => ({
        ...s,
        customer_freight: Number(s.customer_freight || 0),
        actual_transport_cost: Number(s.actual_transport_cost || 0),
        manual_adjustment: Number(s.manual_adjustment || 0),
        expected_margin: Number(s.expected_margin || 0),
        amount_collected: Number(s.amount_collected || 0),
        pending_balance: Number(s.pending_balance || 0),
      }));
      collections = ((cRes.data || []) as CollectionRecord[]).map((c) => ({
        ...c,
        amount: Number(c.amount || 0),
      }));
    }

    const vouchers: VoucherRecord[] = ((vouchersRes.data || []) as VoucherRecord[]).map(
      (v) => ({
        ...v,
        total_sheets: Number(v.total_sheets || 0),
        total_weight_mt: Number(v.total_weight_mt || 0),
        lorry_hire_amount: Number(v.lorry_hire_amount || 0),
      })
    );

    return {
      dispatches,
      vouchers,
      settlements,
      collections,
      auditLogs: (auditRes.data || []) as AuditLogRecord[],
      customers: (customersRes.data || []) as Customer[],
      agencies: (agenciesRes.data || []) as TransportAgency[],
      drivers: (driversRes.data || []) as Driver[],
      vehicles: (vehiclesRes.data || []) as Vehicle[],
      locations: (locationsRes.data || []) as LocationRecord[],
      products: (productsRes.data || []) as Product[],
      employees: (profilesRes.data || []) as Profile[],
    };
  }

  // Local Demo Mode (strictly enforced RBAC filtering matching Supabase RLS)
  const db = loadDemoDb();
  const sortedDispatches = [...db.dispatches].sort((a, b) =>
    `${b.dispatch_date}_${b.created_at}`.localeCompare(
      `${a.dispatch_date}_${a.created_at}`
    )
  );
  const sortedVouchers = [...db.vouchers].sort((a, b) =>
    `${b.voucher_date}_${String(b.version).padStart(4, "0")}_${b.created_at}`.localeCompare(
      `${a.voucher_date}_${String(a.version).padStart(4, "0")}_${a.created_at}`
    )
  );

  return {
    dispatches: sortedDispatches,
    vouchers: sortedVouchers,
    settlements: financeAllowed ? [...db.freight_settlements] : [],
    collections: financeAllowed
      ? [...db.collections].sort((a, b) =>
          b.collection_date.localeCompare(a.collection_date)
        )
      : [],
    auditLogs: db.audit_logs
      .filter((log) => !log.is_financial || financeAllowed)
      .sort((a, b) => b.created_at.localeCompare(a.created_at)),
    customers: [...db.customers],
    agencies: [...db.transport_agencies],
    drivers: [...db.drivers],
    vehicles: [...db.vehicles],
    locations: [...db.locations],
    products: [...db.products],
    employees: [...db.profiles],
  };
}

export function computeDashboardMetrics(params: {
  dispatches: DispatchRecord[];
  vouchers: VoucherRecord[];
  settlements: FreightSettlement[];
  actor: Profile;
  referenceDate?: string;
}): DashboardMetrics {
  const { dispatches, vouchers, settlements, actor } = params;
  const todayDate = params.referenceDate || getTodayISO();
  const activeDispatches = dispatches.filter((d) => d.status !== "cancelled");

  const todaysTrucksBooked = activeDispatches.filter(
    (d) => d.dispatch_date === todayDate
  ).length;

  const trucksDispatched = activeDispatches.filter(
    (d) => d.status === "dispatched" || d.release_status === "RELEASED"
  ).length;

  const latestVouchersByDispatch = new Map<string, VoucherRecord>();
  for (const v of vouchers) {
    if (v.is_latest) {
      latestVouchersByDispatch.set(v.dispatch_id, v);
    }
  }

  let vouchersGenerated = 0;
  let vouchersPending = 0;
  for (const d of activeDispatches) {
    const lv = latestVouchersByDispatch.get(d.id);
    if (
      lv &&
      lv.status !== "Draft" &&
      lv.status !== "Cancelled"
    ) {
      vouchersGenerated++;
    } else {
      vouchersPending++;
    }
  }

  const totalCustomerFreight = activeDispatches.reduce(
    (acc, d) => acc + Number(d.customer_freight || 0),
    0
  );

  if (!canViewInternalFinancials(actor.role)) {
    return {
      todayDate,
      todaysTrucksBooked,
      trucksDispatched,
      vouchersGenerated,
      vouchersPending,
      totalCustomerFreight,
      totalActualTransportCost: null,
      totalFreightMargin: null,
      marginCollected: null,
      marginPendingCollection: null,
    };
  }

  const activeIds = new Set(activeDispatches.map((d) => d.id));
  const activeSettlements = settlements.filter((s) =>
    activeIds.has(s.dispatch_id)
  );

  const totalActualTransportCost = activeSettlements.reduce(
    (acc, s) => acc + Number(s.actual_transport_cost || 0),
    0
  );
  const totalFreightMargin = activeSettlements.reduce(
    (acc, s) => acc + Number(s.expected_margin || 0),
    0
  );
  const marginCollected = activeSettlements.reduce(
    (acc, s) => acc + Number(s.amount_collected || 0),
    0
  );
  const marginPendingCollection = activeSettlements.reduce(
    (acc, s) => acc + Number(s.pending_balance || 0),
    0
  );

  return {
    todayDate,
    todaysTrucksBooked,
    trucksDispatched,
    vouchersGenerated,
    vouchersPending,
    totalCustomerFreight,
    totalActualTransportCost,
    totalFreightMargin,
    marginCollected,
    marginPendingCollection,
  };
}

export function getRouteRateHistory(params: {
  dispatches: DispatchRecord[];
  settlements: FreightSettlement[];
  actor: Profile;
  loadingLocation?: string;
  destination?: string;
}): RouteRateHistoryItem[] {
  const { dispatches, settlements, actor, loadingLocation, destination } =
    params;
  const financeAllowed = canViewInternalFinancials(actor.role);
  const settlementMap = new Map(settlements.map((s) => [s.dispatch_id, s]));

  return dispatches
    .filter((d) => {
      if (d.status === "cancelled") return false;
      if (
        destination &&
        !d.destination.toLowerCase().includes(destination.toLowerCase())
      ) {
        return false;
      }
      if (
        loadingLocation &&
        !d.loading_location
          .toLowerCase()
          .includes(loadingLocation.toLowerCase())
      ) {
        return false;
      }
      return true;
    })
    .map((d) => {
      const s = settlementMap.get(d.id);
      return {
        dispatch_id: d.id,
        dispatch_date: d.dispatch_date,
        voucher_number: d.voucher_number,
        loading_location: d.loading_location,
        destination: d.destination,
        vehicle_capacity: d.vehicle_capacity,
        transport_agency_name: d.transport_agency_name,
        customer_freight: d.customer_freight,
        actual_transport_cost: financeAllowed
          ? s?.actual_transport_cost ?? null
          : null,
        expected_margin: financeAllowed ? s?.expected_margin ?? null : null,
      };
    });
}

// ============================================================================
// CREATE OR UPDATE DISPATCH + VOUCHER VERSIONING + PRIVATE SETTLEMENT
// ============================================================================

export async function createOrUpdateDispatch(
  payload: CreateDispatchPayload,
  actor: Profile,
  options?: { bypassOfflineCheck?: boolean }
): Promise<{
  queuedOffline: boolean;
  dispatch?: DispatchRecord;
  voucher?: VoucherRecord;
}> {
  if (!canCreateOrEditDispatch(actor.role)) {
    throw new Error("Your role does not have permission to create or edit dispatches.");
  }

  if (!options?.bypassOfflineCheck && isCurrentlyOffline()) {
    enqueueOfflineDispatch(payload);
    clearDispatchAutoDraft();
    return { queuedOffline: true };
  }

  if (detectedCloudPostgres && typeof window !== "undefined" && typeof window.fetch === "function") {
    const res = await window.fetch("/api/fleet", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "save_dispatch", payload, actor }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || "Failed to save dispatch to database");
    clearDispatchAutoDraft();
    window.dispatchEvent(new CustomEvent("lorryfleet-db-updated"));
    return {
      queuedOffline: false,
      dispatch: json.dispatch,
      voucher: json.voucher,
    };
  }

  const mode = getActiveDataMode();
  const now = new Date().toISOString();
  const normalizedVehicle = normalizeVehicleRegistration(payload.vehicle_number);
  const totalSheets = payload.items.reduce(
    (sum, item) => sum + (Number(item.sheets) || 0),
    0
  );
  const totalWeight =
    Math.round(
      payload.items.reduce(
        (sum, item) => sum + (Number(item.weight_mt) || 0),
        0
      ) * 1000
    ) / 1000;

  const generateVoucherNow = Boolean(payload.generate_voucher_now);

  if (mode === "supabase") {
    const supabase = getSupabaseBrowserClient()!;
    const existingRes = await supabase
      .from("dispatches")
      .select("dispatch_number, voucher_number");
    const existingDispatches = existingRes.data || [];

    const isUpdate = Boolean(payload.id);
    const dispatchId = payload.id || uuid();
    const dispatchNumber =
      payload.dispatch_number ||
      generateNextCode(
        "DSP",
        existingDispatches.map((r) => r.dispatch_number),
        payload.dispatch_date
      );
    const voucherNumber =
      payload.voucher_number ||
      generateNextCode(
        "LF",
        existingDispatches.map((r) => r.voucher_number),
        payload.dispatch_date
      );

    const items: DispatchItem[] = payload.items.map((it, idx) => ({
      id: it.id || uuid(),
      dispatch_id: dispatchId,
      product_id: it.product_id || null,
      product_category: it.product_category,
      material_description: it.material_description || it.product_category,
      sheets: Number(it.sheets) || 0,
      weight_mt: Number(it.weight_mt) || 0,
      remarks: it.remarks || "",
      sort_order: idx + 1,
      created_at: now,
    }));

    const materialSummary = buildMaterialSummary(items);
    const dispatchRow = {
      id: dispatchId,
      dispatch_number: dispatchNumber,
      voucher_number: voucherNumber,
      dispatch_date: payload.dispatch_date,
      status: generateVoucherNow && payload.status === "draft" ? "generated" : payload.status,
      customer_id: payload.customer_id || null,
      customer_name: payload.customer_name,
      sourcing_company: payload.sourcing_company || "LORRYFLEET LOGISTICS",
      loading_location_id: payload.loading_location_id || null,
      loading_location: payload.loading_location,
      destination_id: payload.destination_id || null,
      destination: payload.destination,
      transport_agency_id: payload.transport_agency_id || null,
      transport_agency_name: payload.transport_agency_name,
      vehicle_id: payload.vehicle_id || null,
      vehicle_number: normalizedVehicle,
      vehicle_capacity: payload.vehicle_capacity,
      vehicle_capacity_mt: Number(payload.vehicle_capacity_mt) || 19,
      driver_id: payload.driver_id || null,
      driver_name: payload.driver_name,
      driver_mobile: payload.driver_mobile,
      material_summary: materialSummary,
      total_sheets: totalSheets,
      total_weight_mt: totalWeight,
      customer_freight: Number(payload.customer_freight) || 0,
      remarks: payload.remarks || "",
      chk_vehicle_entered: Boolean(normalizedVehicle && payload.driver_name),
      chk_weight_confirmed: totalWeight > 0,
      chk_freight_confirmed: Number(payload.customer_freight) > 0,
      chk_voucher_generated: generateVoucherNow,
      created_by: actor.id,
      created_by_name: actor.full_name,
    };

    const { error: dErr } = await supabase
      .from("dispatches")
      .upsert(dispatchRow);
    if (dErr) throw new Error(dErr.message);

    if (isUpdate) {
      await supabase.from("dispatch_items").delete().eq("dispatch_id", dispatchId);
    }
    if (items.length > 0) {
      const { error: iErr } = await supabase.from("dispatch_items").insert(items);
      if (iErr) throw new Error(iErr.message);
    }

    await supabase.rpc("initialize_dispatch_settlement", {
      p_dispatch_id: dispatchId,
      p_customer_freight: Number(payload.customer_freight) || 0,
      p_actual_transport_cost: Number(payload.actual_transport_cost) || 0,
    });

    // Versioned voucher handling (never overwrite issued vouchers silently)
    const prevVouchersRes = await supabase
      .from("vouchers")
      .select("*")
      .eq("dispatch_id", dispatchId)
      .order("version", { ascending: false });
    const prevLatest = (prevVouchersRes.data || [])[0] as VoucherRecord | undefined;

    const fullDispatch: DispatchRecord = {
      ...dispatchRow,
      release_status: "PENDING",
      chk_voucher_shared: false,
      chk_collection_settled: false,
      chk_release_approved: false,
      exception_approved: false,
      created_at: now,
      updated_at: now,
      items,
    };

    let voucher: VoucherRecord;
    if (prevLatest && prevLatest.status !== "Draft") {
      await supabase
        .from("vouchers")
        .update({ is_latest: false })
        .eq("dispatch_id", dispatchId);
      voucher = buildCustomerSafeVoucher({
        id: uuid(),
        dispatch: fullDispatch,
        version: prevLatest.version + 1,
        status: generateVoucherNow ? "Generated" : prevLatest.status,
        changeNote: payload.change_note || `Updated voucher revision v${prevLatest.version + 1}`,
        actor,
      });
      await supabase.from("vouchers").insert(voucher);
    } else if (prevLatest) {
      voucher = buildCustomerSafeVoucher({
        id: prevLatest.id,
        dispatch: fullDispatch,
        version: prevLatest.version,
        status: generateVoucherNow ? "Generated" : "Draft",
        changeNote: payload.change_note || "Draft updated",
        actor,
      });
      await supabase.from("vouchers").upsert(voucher);
    } else {
      voucher = buildCustomerSafeVoucher({
        id: uuid(),
        dispatch: fullDispatch,
        version: 1,
        status: generateVoucherNow ? "Generated" : "Draft",
        changeNote: "Initial voucher created",
        actor,
      });
      await supabase.from("vouchers").insert(voucher);
    }

    await supabase.from("audit_logs").insert({
      entity_type: "dispatch",
      entity_id: dispatchId,
      reference_code: voucherNumber,
      action: isUpdate
        ? `Dispatch ${dispatchNumber} updated (Voucher v${voucher.version})`
        : `New dispatch ${dispatchNumber} created (${normalizedVehicle})`,
      actor_id: actor.id,
      actor_name: actor.full_name,
      actor_role: actor.role,
      new_values: {
        customer: payload.customer_name,
        destination: payload.destination,
        customer_freight: payload.customer_freight,
      },
      is_financial: false,
    });

    clearDispatchAutoDraft();
    return { queuedOffline: false, dispatch: fullDispatch, voucher };
  }

  // =========================================================================
  // LOCAL DEMO MODE EXECUTION
  // =========================================================================
  const db = loadDemoDb();
  const isUpdate = Boolean(
    payload.id && db.dispatches.some((d) => d.id === payload.id)
  );
  const existingDispatch = isUpdate
    ? db.dispatches.find((d) => d.id === payload.id)
    : undefined;

  const dispatchId = existingDispatch?.id || payload.id || uuid();
  const dispatchNumber =
    existingDispatch?.dispatch_number ||
    payload.dispatch_number ||
    generateNextCode(
      "DSP",
      db.dispatches.map((d) => d.dispatch_number),
      payload.dispatch_date
    );
  const voucherNumber =
    existingDispatch?.voucher_number ||
    payload.voucher_number ||
    generateNextCode(
      "LF",
      db.dispatches.map((d) => d.voucher_number),
      payload.dispatch_date
    );

  const items: DispatchItem[] = payload.items.map((it, idx) => ({
    id: it.id || uuid(),
    dispatch_id: dispatchId,
    product_id: it.product_id || null,
    product_category: it.product_category || "Commercial Plywood",
    material_description:
      it.material_description || it.product_category || "Commercial Plywood",
    sheets: Number(it.sheets) || 0,
    weight_mt: Number(it.weight_mt) || 0,
    remarks: it.remarks || "",
    sort_order: idx + 1,
    created_at: now,
  }));

  const materialSummary = buildMaterialSummary(items);
  const nextStatus =
    generateVoucherNow && payload.status === "draft"
      ? "generated"
      : payload.status;

  // =========================================================================
  // AUTO-SYNC RELEVANT ENTITIES INTO MASTER DATABASE (Local / Offline Mode)
  // =========================================================================
  const parseLoc = (raw: string, fallbackState = "") => {
    const parts = raw
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length >= 2) {
      return { city: parts[parts.length - 2], state: parts[parts.length - 1] };
    }
    return { city: parts[0] || "", state: fallbackState };
  };

  const custName = payload.customer_name.trim();
  const agencyName = (payload.transport_agency_name || "").trim();
  const drvName = payload.driver_name.trim();
  const drvMobile = payload.driver_mobile.trim();
  const cleanMobile = drvMobile.replace(/\D/g, "");
  const loadingName = payload.loading_location.trim();
  const destName = payload.destination.trim();
  const destParts = parseLoc(destName, "");
  const loadingParts = parseLoc(loadingName, "Kerala");
  const capMt = Number(payload.vehicle_capacity_mt) || 19;
  const custFreightNum = Number(payload.customer_freight) || 0;

  // 1. Customer Master
  let resolvedCustomerId: string | null = payload.customer_id || null;
  if (custName) {
    const existingCust = db.customers.find(
      (c) => c.name.trim().toLowerCase() === custName.toLowerCase()
    );
    if (existingCust) {
      resolvedCustomerId = existingCust.id;
      if (!existingCust.default_destination && destName) {
        existingCust.default_destination = destName;
        if (!existingCust.city) existingCust.city = destParts.city;
        if (!existingCust.state) existingCust.state = destParts.state;
        existingCust.updated_at = now;
      }
    } else {
      resolvedCustomerId = uuid();
      db.customers.unshift({
        id: resolvedCustomerId,
        code: `CUST-${String(db.customers.length + 1).padStart(3, "0")}`,
        name: custName,
        contact_person: "",
        phone: "",
        email: "",
        gstin: "",
        city: destParts.city,
        state: destParts.state,
        default_destination: destName,
        billing_address: "",
        notes: "",
        is_active: true,
        created_at: now,
        updated_at: now,
      });
    }
  }

  // 2. Transport Agency Master
  let resolvedAgencyId: string | null = payload.transport_agency_id || null;
  if (agencyName) {
    const existingAg = db.transport_agencies.find(
      (a) => a.name.trim().toLowerCase() === agencyName.toLowerCase()
    );
    if (existingAg) {
      resolvedAgencyId = existingAg.id;
    } else {
      resolvedAgencyId = uuid();
      db.transport_agencies.unshift({
        id: resolvedAgencyId,
        code: `TRN-${String(db.transport_agencies.length + 1).padStart(3, "0")}`,
        name: agencyName,
        contact_person: "",
        phone: "",
        gstin: "",
        pan: "",
        city: "",
        state: "Kerala",
        bank_account_info: "",
        is_active: true,
        created_at: now,
        updated_at: now,
      });
    }
  }

  // 3. Driver Master
  let resolvedDriverId: string | null = payload.driver_id || null;
  if (drvName) {
    const existingDrv = db.drivers.find(
      (d) =>
        d.full_name.trim().toLowerCase() === drvName.toLowerCase() ||
        (cleanMobile !== "" && d.mobile.replace(/\D/g, "") === cleanMobile)
    );
    if (existingDrv) {
      resolvedDriverId = existingDrv.id;
      existingDrv.full_name = drvName;
      if (drvMobile) existingDrv.mobile = drvMobile;
      if (resolvedAgencyId) existingDrv.transport_agency_id = resolvedAgencyId;
      existingDrv.updated_at = now;
    } else {
      resolvedDriverId = uuid();
      db.drivers.unshift({
        id: resolvedDriverId,
        full_name: drvName,
        mobile: drvMobile,
        license_number: "",
        transport_agency_id: resolvedAgencyId,
        is_active: true,
        created_at: now,
        updated_at: now,
      });
    }
  }

  // 4. Vehicle / Lorry Master
  let resolvedVehicleId: string | null = payload.vehicle_id || null;
  if (normalizedVehicle) {
    const compactReg = normalizedVehicle.replace(/[^A-Z0-9]/g, "");
    const existingVeh = db.vehicles.find(
      (v) =>
        v.registration_number.toUpperCase().replace(/[^A-Z0-9]/g, "") ===
        compactReg
    );
    if (existingVeh) {
      resolvedVehicleId = existingVeh.id;
      existingVeh.capacity_label = payload.vehicle_capacity;
      existingVeh.capacity_mt = capMt;
      if (resolvedAgencyId) existingVeh.transport_agency_id = resolvedAgencyId;
      if (resolvedDriverId) existingVeh.default_driver_id = resolvedDriverId;
      existingVeh.updated_at = now;
    } else {
      resolvedVehicleId = uuid();
      db.vehicles.unshift({
        id: resolvedVehicleId,
        registration_number: normalizedVehicle,
        capacity_label: payload.vehicle_capacity,
        capacity_mt: capMt,
        vehicle_type: "Interstate Lorry",
        transport_agency_id: resolvedAgencyId,
        default_driver_id: resolvedDriverId,
        is_active: true,
        created_at: now,
        updated_at: now,
      });
    }
  }

  // 5. Loading & Destination Locations Master
  let resolvedLoadingId: string | null = payload.loading_location_id || null;
  if (loadingName) {
    const existingLoad = db.locations.find(
      (l) => l.name.trim().toLowerCase() === loadingName.toLowerCase()
    );
    if (existingLoad) {
      resolvedLoadingId = existingLoad.id;
      if (existingLoad.location_type === "destination") {
        existingLoad.location_type = "both";
      }
      existingLoad.updated_at = now;
    } else {
      resolvedLoadingId = uuid();
      db.locations.unshift({
        id: resolvedLoadingId,
        name: loadingName,
        location_type: "loading",
        city: loadingParts.city,
        state: loadingParts.state,
        is_active: true,
        created_at: now,
        updated_at: now,
      });
    }
  }

  let resolvedDestId: string | null = payload.destination_id || null;
  if (destName) {
    const existingDest = db.locations.find(
      (l) => l.name.trim().toLowerCase() === destName.toLowerCase()
    );
    if (existingDest) {
      resolvedDestId = existingDest.id;
      if (existingDest.location_type === "loading") {
        existingDest.location_type = "both";
      }
      if (custFreightNum > 0) {
        existingDest.standard_customer_rate = custFreightNum;
      }
      existingDest.updated_at = now;
    } else {
      resolvedDestId = uuid();
      db.locations.unshift({
        id: resolvedDestId,
        name: destName,
        location_type: "destination",
        city: destParts.city,
        state: destParts.state,
        standard_customer_rate: custFreightNum > 0 ? custFreightNum : null,
        is_active: true,
        created_at: now,
        updated_at: now,
      });
    }
  }

  // 6. Products Master
  for (const item of items) {
    const prodName = item.material_description.trim();
    const prodCat = item.product_category.trim();
    if (!prodName && !prodCat) continue;
    const existingProd = db.products.find(
      (p) =>
        p.name.trim().toLowerCase() === (prodName || prodCat).toLowerCase() &&
        p.category.trim().toLowerCase() === (prodCat || prodName).toLowerCase()
    );
    if (existingProd) {
      item.product_id = existingProd.id;
    } else {
      const newProdId = uuid();
      const approxKg =
        item.sheets > 0 && item.weight_mt > 0
          ? Math.round(((item.weight_mt * 1000) / item.sheets) * 1000) / 1000
          : null;
      db.products.unshift({
        id: newProdId,
        category: prodCat || "Commercial Plywood",
        name: prodName || prodCat,
        description: prodName || prodCat,
        standard_size: "8x4 ft",
        approx_sheet_weight_kg: approxKg,
        is_active: true,
        created_at: now,
        updated_at: now,
      });
      item.product_id = newProdId;
    }
  }

  const dispatchRecord: DispatchRecord = {
    id: dispatchId,
    dispatch_number: dispatchNumber,
    voucher_number: voucherNumber,
    dispatch_date: payload.dispatch_date,
    status: nextStatus,
    release_status: existingDispatch?.release_status || "PENDING",
    customer_id: resolvedCustomerId,
    customer_name: custName,
    sourcing_company: payload.sourcing_company.trim() || "LORRYFLEET LOGISTICS",
    loading_location_id: resolvedLoadingId,
    loading_location: loadingName,
    destination_id: resolvedDestId,
    destination: destName,
    transport_agency_id: resolvedAgencyId,
    transport_agency_name: agencyName,
    vehicle_id: resolvedVehicleId,
    vehicle_number: normalizedVehicle,
    vehicle_capacity: payload.vehicle_capacity,
    vehicle_capacity_mt: capMt,
    driver_id: resolvedDriverId,
    driver_name: drvName,
    driver_mobile: drvMobile,
    material_summary: materialSummary,
    total_sheets: totalSheets,
    total_weight_mt: totalWeight,
    customer_freight: Number(payload.customer_freight) || 0,
    remarks: payload.remarks || "",
    chk_vehicle_entered: Boolean(
      normalizedVehicle && payload.driver_name.trim()
    ),
    chk_weight_confirmed: existingDispatch?.chk_weight_confirmed ?? totalWeight > 0,
    chk_freight_confirmed:
      existingDispatch?.chk_freight_confirmed ??
      Number(payload.customer_freight) > 0,
    chk_voucher_generated:
      Boolean(existingDispatch?.chk_voucher_generated) || generateVoucherNow,
    chk_voucher_shared: existingDispatch?.chk_voucher_shared ?? false,
    chk_collection_settled: existingDispatch?.chk_collection_settled ?? false,
    chk_release_approved: existingDispatch?.chk_release_approved ?? false,
    exception_approved: existingDispatch?.exception_approved ?? false,
    exception_reason: existingDispatch?.exception_reason ?? null,
    exception_approved_by: existingDispatch?.exception_approved_by ?? null,
    exception_approved_by_name:
      existingDispatch?.exception_approved_by_name ?? null,
    exception_approved_at: existingDispatch?.exception_approved_at ?? null,
    released_by: existingDispatch?.released_by ?? null,
    released_by_name: existingDispatch?.released_by_name ?? null,
    released_at: existingDispatch?.released_at ?? null,
    created_by: existingDispatch?.created_by || actor.id,
    created_by_name: existingDispatch?.created_by_name || actor.full_name,
    created_at: existingDispatch?.created_at || now,
    updated_at: now,
    items,
  };

  if (isUpdate) {
    db.dispatches = db.dispatches.map((d) =>
      d.id === dispatchId ? dispatchRecord : d
    );
  } else {
    db.dispatches.unshift(dispatchRecord);
  }

  // Private Freight Settlement (NEVER auto-collected!)
  const existingSettlement = db.freight_settlements.find(
    (s) => s.dispatch_id === dispatchId
  );
  const custFreight = Number(payload.customer_freight) || 0;
  const actualCost =
    existingSettlement && !canViewInternalFinancials(actor.role)
      ? existingSettlement.actual_transport_cost
      : Number(payload.actual_transport_cost) || 0;
  const manualAdj =
    canViewInternalFinancials(actor.role) &&
    payload.manual_adjustment !== undefined
      ? Number(payload.manual_adjustment) || 0
      : existingSettlement?.manual_adjustment || 0;

  const expectedMargin = calculateFreightMargin(
    custFreight,
    actualCost,
    manualAdj
  );
  const collected = existingSettlement?.amount_collected || 0;
  const pending = Math.max(Math.round((expectedMargin - collected) * 100) / 100, 0);

  if (existingSettlement) {
    const prevSnapshot = {
      customer_freight: existingSettlement.customer_freight,
      actual_transport_cost: existingSettlement.actual_transport_cost,
      manual_adjustment: existingSettlement.manual_adjustment,
      expected_margin: existingSettlement.expected_margin,
    };
    existingSettlement.customer_freight = custFreight;
    existingSettlement.actual_transport_cost = actualCost;
    existingSettlement.manual_adjustment = manualAdj;
    existingSettlement.expected_margin = expectedMargin;
    existingSettlement.pending_balance = pending;
    if (payload.adjustment_reason) {
      existingSettlement.adjustment_reason = payload.adjustment_reason;
      existingSettlement.adjusted_by = actor.id;
      existingSettlement.adjusted_by_name = actor.full_name;
      existingSettlement.adjusted_at = now;
    }
    existingSettlement.updated_at = now;

    if (
      prevSnapshot.customer_freight !== custFreight ||
      prevSnapshot.actual_transport_cost !== actualCost ||
      prevSnapshot.manual_adjustment !== manualAdj
    ) {
      db.audit_logs.unshift({
        id: uuid(),
        entity_type: "freight_settlement",
        entity_id: existingSettlement.id,
        reference_code: dispatchNumber,
        action: "Freight settlement figures updated",
        actor_id: actor.id,
        actor_name: actor.full_name,
        actor_role: actor.role,
        reason: payload.adjustment_reason || "Dispatch edit",
        previous_values: prevSnapshot,
        new_values: {
          customer_freight: custFreight,
          actual_transport_cost: actualCost,
          manual_adjustment: manualAdj,
          expected_margin: expectedMargin,
        },
        is_financial: true,
        created_at: now,
      });
    }
  } else {
    db.freight_settlements.unshift({
      id: uuid(),
      dispatch_id: dispatchId,
      customer_freight: custFreight,
      actual_transport_cost: actualCost,
      manual_adjustment: manualAdj,
      expected_margin: expectedMargin,
      amount_collected: 0, // Strictly 0 initially — never auto-collected
      pending_balance: Math.max(expectedMargin, 0),
      collection_status: "Pending",
      adjustment_reason: payload.adjustment_reason || null,
      adjusted_by: payload.adjustment_reason ? actor.id : null,
      adjusted_by_name: payload.adjustment_reason ? actor.full_name : null,
      adjusted_at: payload.adjustment_reason ? now : null,
      notes: "Awaiting margin settlement collection.",
      created_at: now,
      updated_at: now,
    });
  }

  // Versioned Voucher Record (Never silently overwrite an issued voucher!)
  const dispatchVouchers = db.vouchers
    .filter((v) => v.dispatch_id === dispatchId)
    .sort((a, b) => b.version - a.version);
  const prevLatest = dispatchVouchers[0];

  let activeVoucher: VoucherRecord;
  if (prevLatest && prevLatest.status !== "Draft") {
    // Preserve previous issued version in history!
    for (const v of db.vouchers) {
      if (v.dispatch_id === dispatchId) v.is_latest = false;
    }
    activeVoucher = buildCustomerSafeVoucher({
      id: uuid(),
      dispatch: dispatchRecord,
      version: prevLatest.version + 1,
      status: generateVoucherNow ? "Generated" : prevLatest.status,
      changeNote:
        payload.change_note ||
        `Re-issued revision v${prevLatest.version + 1} preserving prior voucher history`,
      actor,
    });
    db.vouchers.unshift(activeVoucher);
  } else if (prevLatest) {
    activeVoucher = buildCustomerSafeVoucher({
      id: prevLatest.id,
      dispatch: dispatchRecord,
      version: prevLatest.version,
      status: generateVoucherNow ? "Generated" : "Draft",
      changeNote: generateVoucherNow ? "Voucher generated from draft" : "Draft saved",
      actor,
    });
    db.vouchers = db.vouchers.map((v) =>
      v.id === prevLatest.id ? activeVoucher : v
    );
  } else {
    activeVoucher = buildCustomerSafeVoucher({
      id: uuid(),
      dispatch: dispatchRecord,
      version: 1,
      status: generateVoucherNow ? "Generated" : "Draft",
      changeNote: generateVoucherNow
        ? "Initial voucher generated"
        : "Saved as draft",
      actor,
    });
    db.vouchers.unshift(activeVoucher);
  }

  db.audit_logs.unshift({
    id: uuid(),
    entity_type: "dispatch",
    entity_id: dispatchId,
    reference_code: voucherNumber,
    action: isUpdate
      ? `Updated dispatch ${dispatchNumber} (Voucher v${activeVoucher.version})`
      : `Booked truck ${normalizedVehicle} for ${payload.customer_name} → ${payload.destination}`,
    actor_id: actor.id,
    actor_name: actor.full_name,
    actor_role: actor.role,
    new_values: {
      voucher_number: voucherNumber,
      version: activeVoucher.version,
      vehicle_number: normalizedVehicle,
      customer_freight: custFreight,
      total_sheets: totalSheets,
      total_weight_mt: totalWeight,
    },
    is_financial: false,
    created_at: now,
  });

  saveDemoDb(db);
  clearDispatchAutoDraft();

  return {
    queuedOffline: false,
    dispatch: dispatchRecord,
    voucher: activeVoucher,
  };
}

// ============================================================================
// VOUCHER STATUS TRANSITIONS (Generated, Printed, Shared, Dispatched, Cancelled)
// ============================================================================

export async function updateVoucherStatus(params: {
  voucherId: string;
  status: VoucherStatus;
  actor: Profile;
  note?: string;
}): Promise<void> {
  const { voucherId, status, actor, note } = params;
  if (!canCreateOrEditDispatch(actor.role)) {
    throw new Error("Only Administrator or Dispatch Operator can update voucher status.");
  }

  if (detectedCloudPostgres && typeof window !== "undefined" && typeof window.fetch === "function") {
    const res = await window.fetch("/api/fleet", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_voucher_status",
        voucherId,
        status,
        note,
        actor,
      }),
    });
    if (!res.ok) {
      const json = await res.json();
      throw new Error(json.error || "Failed to update voucher status");
    }
    window.dispatchEvent(new CustomEvent("lorryfleet-db-updated"));
    return;
  }

  const mode = getActiveDataMode();
  const now = new Date().toISOString();

  if (mode === "supabase") {
    const supabase = getSupabaseBrowserClient()!;
    const { data: v } = await supabase
      .from("vouchers")
      .select("*")
      .eq("id", voucherId)
      .single();
    if (!v) return;
    await supabase.from("vouchers").update({ status }).eq("id", voucherId);

    const dispatchPatch: Record<string, unknown> = {};
    if (status === "Generated" || status === "Printed" || status === "Shared") {
      dispatchPatch.chk_voucher_generated = true;
    }
    if (status === "Shared") {
      dispatchPatch.chk_voucher_shared = true;
    }
    if (status === "Dispatched") {
      dispatchPatch.status = "dispatched";
      dispatchPatch.chk_voucher_generated = true;
    }
    if (status === "Cancelled") {
      dispatchPatch.status = "cancelled";
    }
    if (Object.keys(dispatchPatch).length > 0) {
      await supabase
        .from("dispatches")
        .update(dispatchPatch)
        .eq("id", v.dispatch_id);
    }

    await supabase.from("audit_logs").insert({
      entity_type: "voucher",
      entity_id: voucherId,
      reference_code: v.voucher_number,
      action: `Voucher ${v.voucher_number} (v${v.version}) marked as ${status}`,
      actor_id: actor.id,
      actor_name: actor.full_name,
      actor_role: actor.role,
      reason: note,
      is_financial: false,
    });
    return;
  }

  const db = loadDemoDb();
  const voucher = db.vouchers.find((v) => v.id === voucherId);
  if (!voucher) return;
  const prevStatus = voucher.status;
  voucher.status = status;

  const dispatch = db.dispatches.find((d) => d.id === voucher.dispatch_id);
  if (dispatch) {
    if (status !== "Draft" && status !== "Cancelled") {
      dispatch.chk_voucher_generated = true;
      if (dispatch.status === "draft") dispatch.status = "generated";
    }
    if (status === "Shared") {
      dispatch.chk_voucher_shared = true;
    }
    if (status === "Dispatched") {
      dispatch.status = "dispatched";
      dispatch.chk_voucher_generated = true;
    }
    if (status === "Cancelled") {
      dispatch.status = "cancelled";
    }
    dispatch.updated_at = now;
  }

  db.audit_logs.unshift({
    id: uuid(),
    entity_type: "voucher",
    entity_id: voucherId,
    reference_code: voucher.voucher_number,
    action: `Voucher ${voucher.voucher_number} (v${voucher.version}) status: ${prevStatus} → ${status}`,
    actor_id: actor.id,
    actor_name: actor.full_name,
    actor_role: actor.role,
    reason: note,
    previous_values: { status: prevStatus },
    new_values: { status },
    is_financial: false,
    created_at: now,
  });

  saveDemoDb(db);
}

// ============================================================================
// FREIGHT MARGIN COLLECTION & AUTHORIZED ADJUSTMENTS (With Full Audit Log)
// ============================================================================

export async function recordMarginCollection(params: {
  settlementId: string;
  amount: number;
  collectionDate: string;
  collectionMethod: CollectionMethod;
  referenceNumber?: string;
  collectedByName: string;
  remarks?: string;
  markReconciled?: boolean;
  actor: Profile;
}): Promise<void> {
  const {
    settlementId,
    amount,
    collectionDate,
    collectionMethod,
    referenceNumber,
    collectedByName,
    remarks,
    markReconciled,
    actor,
  } = params;

  if (!canManageCollections(actor.role)) {
    throw new Error("Only Administrator or Accounts can record freight margin collections.");
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Collection amount must be greater than zero.");
  }

  if (detectedCloudPostgres && typeof window !== "undefined" && typeof window.fetch === "function") {
    const res = await window.fetch("/api/fleet", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "record_collection",
        settlementId,
        amount,
        collectionDate,
        collectionMethod,
        referenceNumber,
        collectedByName,
        remarks,
        markReconciled,
        actor,
      }),
    });
    if (!res.ok) {
      const json = await res.json();
      throw new Error(json.error || "Failed to record collection");
    }
    window.dispatchEvent(new CustomEvent("lorryfleet-db-updated"));
    return;
  }

  const mode = getActiveDataMode();
  const now = new Date().toISOString();

  if (mode === "supabase") {
    const supabase = getSupabaseBrowserClient()!;
    const { data: settlement } = await supabase
      .from("freight_settlements")
      .select("*")
      .eq("id", settlementId)
      .single();
    if (!settlement) throw new Error("Settlement record not found.");

    const newCollected = Number(settlement.amount_collected || 0) + amount;
    const expected = Number(settlement.expected_margin || 0);
    const nextStatus: CollectionStatus = markReconciled
      ? "Reconciled"
      : newCollected >= expected && expected > 0
      ? "Fully collected"
      : newCollected > 0
      ? "Partially collected"
      : "Pending";

    await supabase.from("collections").insert({
      settlement_id: settlementId,
      dispatch_id: settlement.dispatch_id,
      amount,
      collection_date: collectionDate,
      collection_method: collectionMethod,
      reference_number: referenceNumber || "",
      collected_by: actor.id,
      collected_by_name: collectedByName,
      remarks: remarks || "",
    });

    await supabase
      .from("freight_settlements")
      .update({
        amount_collected: newCollected,
        collection_status: nextStatus,
        last_collection_date: collectionDate,
        last_collection_method: collectionMethod,
        last_collected_by_name: collectedByName,
      })
      .eq("id", settlementId);

    if (nextStatus === "Fully collected" || nextStatus === "Reconciled") {
      await supabase
        .from("dispatches")
        .update({ chk_collection_settled: true })
        .eq("id", settlement.dispatch_id);
    }

    await supabase.from("audit_logs").insert({
      entity_type: "collection",
      entity_id: settlementId,
      reference_code: settlement.dispatch_id,
      action: `Margin receipt ₹${amount.toLocaleString("en-IN")} recorded via ${collectionMethod}`,
      actor_id: actor.id,
      actor_name: actor.full_name,
      actor_role: actor.role,
      reason: remarks,
      previous_values: {
        amount_collected: settlement.amount_collected,
        collection_status: settlement.collection_status,
      },
      new_values: {
        amount_collected: newCollected,
        collection_status: nextStatus,
      },
      is_financial: true,
    });
    return;
  }

  const db = loadDemoDb();
  const settlement = db.freight_settlements.find((s) => s.id === settlementId);
  if (!settlement) throw new Error("Settlement record not found.");

  const dispatch = db.dispatches.find((d) => d.id === settlement.dispatch_id);
  const prevValues = {
    amount_collected: settlement.amount_collected,
    pending_balance: settlement.pending_balance,
    collection_status: settlement.collection_status,
  };

  const receipt: CollectionRecord = {
    id: uuid(),
    settlement_id: settlement.id,
    dispatch_id: settlement.dispatch_id,
    amount: Math.round(amount * 100) / 100,
    collection_date: collectionDate,
    collection_method: collectionMethod,
    reference_number: referenceNumber || "",
    collected_by: actor.id,
    collected_by_name: collectedByName,
    remarks: remarks || "",
    created_at: now,
  };
  db.collections.unshift(receipt);

  settlement.amount_collected =
    Math.round((settlement.amount_collected + amount) * 100) / 100;
  settlement.pending_balance = Math.max(
    Math.round((settlement.expected_margin - settlement.amount_collected) * 100) /
      100,
    0
  );
  settlement.collection_status = markReconciled
    ? "Reconciled"
    : settlement.amount_collected >= settlement.expected_margin &&
      settlement.expected_margin > 0
    ? "Fully collected"
    : settlement.amount_collected > 0
    ? "Partially collected"
    : "Pending";
  settlement.last_collection_date = collectionDate;
  settlement.last_collection_method = collectionMethod;
  settlement.last_collected_by_name = collectedByName;
  settlement.updated_at = now;

  if (
    dispatch &&
    (settlement.collection_status === "Fully collected" ||
      settlement.collection_status === "Reconciled")
  ) {
    dispatch.chk_collection_settled = true;
    dispatch.updated_at = now;
  }

  db.audit_logs.unshift({
    id: uuid(),
    entity_type: "collection",
    entity_id: settlement.id,
    reference_code: dispatch?.dispatch_number || settlement.dispatch_id,
    action: `Recorded ₹${amount.toLocaleString("en-IN")} collection via ${collectionMethod} (by ${collectedByName})`,
    actor_id: actor.id,
    actor_name: actor.full_name,
    actor_role: actor.role,
    reason: remarks,
    previous_values: prevValues,
    new_values: {
      amount_collected: settlement.amount_collected,
      pending_balance: settlement.pending_balance,
      collection_status: settlement.collection_status,
    },
    is_financial: true,
    created_at: now,
  });

  saveDemoDb(db);
}

export async function adjustFreightSettlement(params: {
  settlementId: string;
  actualTransportCost: number;
  manualAdjustment: number;
  collectionStatus?: CollectionStatus;
  reason: string;
  actor: Profile;
}): Promise<void> {
  const {
    settlementId,
    actualTransportCost,
    manualAdjustment,
    collectionStatus,
    reason,
    actor,
  } = params;

  if (!canManageCollections(actor.role)) {
    throw new Error("Only Administrator or Accounts can authorize settlement adjustments.");
  }
  if (!reason.trim()) {
    throw new Error("A mandatory authorization reason is required for settlement adjustments.");
  }

  if (detectedCloudPostgres && typeof window !== "undefined" && typeof window.fetch === "function") {
    const res = await window.fetch("/api/fleet", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "adjust_settlement",
        settlementId,
        actualTransportCost,
        manualAdjustment,
        collectionStatus,
        reason,
        actor,
      }),
    });
    if (!res.ok) {
      const json = await res.json();
      throw new Error(json.error || "Failed to adjust settlement");
    }
    window.dispatchEvent(new CustomEvent("lorryfleet-db-updated"));
    return;
  }

  const mode = getActiveDataMode();
  const now = new Date().toISOString();

  if (mode === "supabase") {
    const supabase = getSupabaseBrowserClient()!;
    const { data: s } = await supabase
      .from("freight_settlements")
      .select("*")
      .eq("id", settlementId)
      .single();
    if (!s) throw new Error("Settlement not found.");

    const expected = calculateFreightMargin(
      Number(s.customer_freight),
      actualTransportCost,
      manualAdjustment
    );
    const nextStatus: CollectionStatus =
      collectionStatus ||
      (Number(s.amount_collected) >= expected && expected > 0
        ? "Fully collected"
        : Number(s.amount_collected) > 0
        ? "Partially collected"
        : "Pending");

    await supabase
      .from("freight_settlements")
      .update({
        actual_transport_cost: actualTransportCost,
        manual_adjustment: manualAdjustment,
        collection_status: nextStatus,
        adjustment_reason: reason.trim(),
        adjusted_by: actor.id,
        adjusted_by_name: actor.full_name,
        adjusted_at: now,
      })
      .eq("id", settlementId);

    await supabase.from("audit_logs").insert({
      entity_type: "freight_settlement",
      entity_id: settlementId,
      reference_code: s.dispatch_id,
      action: `Authorized freight margin adjustment (New expected margin: ₹${expected.toLocaleString("en-IN")})`,
      actor_id: actor.id,
      actor_name: actor.full_name,
      actor_role: actor.role,
      reason: reason.trim(),
      previous_values: {
        actual_transport_cost: s.actual_transport_cost,
        manual_adjustment: s.manual_adjustment,
        expected_margin: s.expected_margin,
        collection_status: s.collection_status,
      },
      new_values: {
        actual_transport_cost: actualTransportCost,
        manual_adjustment: manualAdjustment,
        expected_margin: expected,
        collection_status: nextStatus,
      },
      is_financial: true,
    });
    return;
  }

  const db = loadDemoDb();
  const s = db.freight_settlements.find((item) => item.id === settlementId);
  if (!s) throw new Error("Settlement not found.");
  const dispatch = db.dispatches.find((d) => d.id === s.dispatch_id);

  const prev = {
    actual_transport_cost: s.actual_transport_cost,
    manual_adjustment: s.manual_adjustment,
    expected_margin: s.expected_margin,
    pending_balance: s.pending_balance,
    collection_status: s.collection_status,
  };

  s.actual_transport_cost = actualTransportCost;
  s.manual_adjustment = manualAdjustment;
  s.expected_margin = calculateFreightMargin(
    s.customer_freight,
    actualTransportCost,
    manualAdjustment
  );
  s.pending_balance = Math.max(
    Math.round((s.expected_margin - s.amount_collected) * 100) / 100,
    0
  );
  s.collection_status =
    collectionStatus ||
    (s.amount_collected >= s.expected_margin && s.expected_margin > 0
      ? "Fully collected"
      : s.amount_collected > 0
      ? "Partially collected"
      : "Pending");
  s.adjustment_reason = reason.trim();
  s.adjusted_by = actor.id;
  s.adjusted_by_name = actor.full_name;
  s.adjusted_at = now;
  s.updated_at = now;

  db.audit_logs.unshift({
    id: uuid(),
    entity_type: "freight_settlement",
    entity_id: s.id,
    reference_code: dispatch?.dispatch_number || s.dispatch_id,
    action: `Authorized settlement modification (Expected Margin: ₹${s.expected_margin.toLocaleString("en-IN")})`,
    actor_id: actor.id,
    actor_name: actor.full_name,
    actor_role: actor.role,
    reason: reason.trim(),
    previous_values: prev,
    new_values: {
      actual_transport_cost: s.actual_transport_cost,
      manual_adjustment: s.manual_adjustment,
      expected_margin: s.expected_margin,
      pending_balance: s.pending_balance,
      collection_status: s.collection_status,
    },
    is_financial: true,
    created_at: now,
  });

  saveDemoDb(db);
}

// ============================================================================
// DISPATCH RELEASE CHECKLIST & ADMINISTRATOR EXCEPTION GOVERNANCE
// ============================================================================

export async function updateDispatchChecklist(params: {
  dispatchId: string;
  checks: Partial<
    Pick<
      DispatchRecord,
      | "chk_vehicle_entered"
      | "chk_weight_confirmed"
      | "chk_freight_confirmed"
      | "chk_voucher_generated"
      | "chk_voucher_shared"
      | "chk_release_approved"
    >
  >;
  approveException?: boolean;
  exceptionReason?: string;
  actor: Profile;
}): Promise<void> {
  const { dispatchId, checks, approveException, exceptionReason, actor } =
    params;
  if (!canCreateOrEditDispatch(actor.role)) {
    throw new Error("Unauthorized to modify dispatch release control.");
  }

  if (approveException) {
    if (!canApproveReleaseException(actor.role)) {
      throw new Error("Only an Administrator can authorize a dispatch release exception.");
    }
    if (!exceptionReason || !exceptionReason.trim()) {
      throw new Error("A mandatory reason is required to approve a release exception.");
    }
  }

  if (detectedCloudPostgres && typeof window !== "undefined" && typeof window.fetch === "function") {
    const res = await window.fetch("/api/fleet", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_checklist",
        dispatchId,
        checks,
        approveException,
        exceptionReason,
        actor,
      }),
    });
    if (!res.ok) {
      const json = await res.json();
      throw new Error(json.error || "Failed to update checklist");
    }
    window.dispatchEvent(new CustomEvent("lorryfleet-db-updated"));
    return;
  }

  const mode = getActiveDataMode();
  const now = new Date().toISOString();

  if (mode === "supabase") {
    const supabase = getSupabaseBrowserClient()!;
    const { data: d } = await supabase
      .from("dispatches")
      .select("*")
      .eq("id", dispatchId)
      .single();
    if (!d) throw new Error("Dispatch not found.");

    const merged = { ...d, ...checks };
    const exceptionOk = Boolean(d.exception_approved || approveException);
    const collectionOrExceptionOk = Boolean(
      d.chk_collection_settled || exceptionOk
    );
    const allReady = Boolean(
      merged.chk_vehicle_entered &&
        merged.chk_weight_confirmed &&
        merged.chk_freight_confirmed &&
        merged.chk_voucher_generated &&
        merged.chk_voucher_shared &&
        collectionOrExceptionOk &&
        merged.chk_release_approved
    );

    const patch: Record<string, unknown> = {
      ...checks,
      release_status: allReady ? "RELEASED" : "PENDING",
    };
    if (approveException) {
      // Never falsely mark chk_collection_settled = true!
      patch.exception_approved = true;
      patch.exception_reason = exceptionReason!.trim();
      patch.exception_approved_by = actor.id;
      patch.exception_approved_by_name = actor.full_name;
      patch.exception_approved_at = now;
    }
    if (allReady && d.release_status !== "RELEASED") {
      patch.released_by = actor.id;
      patch.released_by_name = actor.full_name;
      patch.released_at = now;
      if (d.status === "generated" || d.status === "draft") {
        patch.status = "released";
      }
    }

    await supabase.from("dispatches").update(patch).eq("id", dispatchId);
    await supabase.from("audit_logs").insert({
      entity_type: approveException ? "release_exception" : "dispatch",
      entity_id: dispatchId,
      reference_code: d.dispatch_number,
      action: approveException
        ? `Release exception approved by Administrator (Collection remains pending)`
        : `Dispatch checklist updated → ${allReady ? "RELEASED" : "PENDING"}`,
      actor_id: actor.id,
      actor_name: actor.full_name,
      actor_role: actor.role,
      reason: exceptionReason?.trim(),
      is_financial: Boolean(approveException),
    });
    return;
  }

  const db = loadDemoDb();
  const d = db.dispatches.find((item) => item.id === dispatchId);
  if (!d) throw new Error("Dispatch not found.");

  Object.assign(d, checks);

  if (approveException) {
    // Strictly preserve chk_collection_settled as-is (do NOT falsely mark collection completed!)
    d.exception_approved = true;
    d.exception_reason = exceptionReason!.trim();
    d.exception_approved_by = actor.id;
    d.exception_approved_by_name = actor.full_name;
    d.exception_approved_at = now;
  }

  const collectionOrExceptionSatisfied = Boolean(
    d.chk_collection_settled || d.exception_approved
  );

  const allChecksComplete = Boolean(
    d.chk_vehicle_entered &&
      d.chk_weight_confirmed &&
      d.chk_freight_confirmed &&
      d.chk_voucher_generated &&
      d.chk_voucher_shared &&
      collectionOrExceptionSatisfied &&
      d.chk_release_approved
  );

  const prevRelease = d.release_status;
  d.release_status = allChecksComplete ? "RELEASED" : "PENDING";
  if (allChecksComplete && prevRelease !== "RELEASED") {
    d.released_by = actor.id;
    d.released_by_name = actor.full_name;
    d.released_at = now;
    if (d.status === "generated" || d.status === "draft") {
      d.status = "released";
    }
  }
  d.updated_at = now;

  db.audit_logs.unshift({
    id: uuid(),
    entity_type: approveException ? "release_exception" : "dispatch",
    entity_id: d.id,
    reference_code: d.dispatch_number,
    action: approveException
      ? `Administrator exception approved for ${d.dispatch_number} (Collection NOT marked completed)`
      : `Dispatch control checklist updated (${d.release_status})`,
    actor_id: actor.id,
    actor_name: actor.full_name,
    actor_role: actor.role,
    reason: exceptionReason?.trim(),
    previous_values: { release_status: prevRelease },
    new_values: {
      release_status: d.release_status,
      exception_approved: d.exception_approved,
      chk_collection_settled: d.chk_collection_settled,
    },
    is_financial: Boolean(approveException),
    created_at: now,
  });

  saveDemoDb(db);
}

// ============================================================================
// MASTER DATABASE CRUD OPERATIONS
// ============================================================================

export type MasterEntityKind =
  | "customers"
  | "transport_agencies"
  | "drivers"
  | "vehicles"
  | "locations"
  | "products"
  | "profiles";

export async function upsertMasterRecord<T extends { id?: string }>(params: {
  kind: MasterEntityKind;
  record: T;
  actor: Profile;
}): Promise<void> {
  const { kind, record, actor } = params;
  if (!canEditMasterData(actor.role)) {
    throw new Error("Read-only viewers cannot modify master database records.");
  }
  if (kind === "profiles" && actor.role !== "administrator") {
    throw new Error("Only Administrators can manage employee roles.");
  }

  if (detectedCloudPostgres && typeof window !== "undefined" && typeof window.fetch === "function") {
    const res = await window.fetch("/api/fleet", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "upsert_master",
        kind,
        record,
        actor,
      }),
    });
    if (!res.ok) {
      const json = await res.json();
      throw new Error(json.error || "Failed to save master record");
    }
    window.dispatchEvent(new CustomEvent("lorryfleet-db-updated"));
    return;
  }

  const mode = getActiveDataMode();
  const now = new Date().toISOString();
  const id = record.id || uuid();

  if (mode === "supabase") {
    const supabase = getSupabaseBrowserClient()!;
    const { error } = await supabase
      .from(kind)
      .upsert({ ...record, id, updated_at: now });
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  const list = db[kind] as unknown as Array<Record<string, unknown>>;
  const idx = list.findIndex((item) => item.id === id);
  const entry = {
    ...record,
    id,
    is_active:
      (record as Record<string, unknown>).is_active !== undefined
        ? Boolean((record as Record<string, unknown>).is_active)
        : true,
    created_at:
      idx >= 0 ? (list[idx].created_at as string) || now : now,
    updated_at: now,
  };

  if (idx >= 0) {
    list[idx] = entry;
  } else {
    list.unshift(entry);
  }

  db.audit_logs.unshift({
    id: uuid(),
    entity_type: "master_data",
    entity_id: id,
    reference_code: kind.toUpperCase(),
    action: `${idx >= 0 ? "Updated" : "Created"} ${kind.replace("_", " ")} entry`,
    actor_id: actor.id,
    actor_name: actor.full_name,
    actor_role: actor.role,
    new_values: entry,
    is_financial: false,
    created_at: now,
  });

  saveDemoDb(db);
}

export async function toggleMasterRecordActive(params: {
  kind: MasterEntityKind;
  id: string;
  isActive: boolean;
  actor: Profile;
}): Promise<void> {
  const { kind, id, isActive, actor } = params;
  if (!canEditMasterData(actor.role)) {
    throw new Error("Unauthorized to modify master data.");
  }

  if (detectedCloudPostgres && typeof window !== "undefined" && typeof window.fetch === "function") {
    const res = await window.fetch("/api/fleet", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "toggle_master",
        kind,
        id,
        isActive,
        actor,
      }),
    });
    if (!res.ok) {
      const json = await res.json();
      throw new Error(json.error || "Failed to update status");
    }
    window.dispatchEvent(new CustomEvent("lorryfleet-db-updated"));
    return;
  }

  const mode = getActiveDataMode();
  if (mode === "supabase") {
    const supabase = getSupabaseBrowserClient()!;
    const { error } = await supabase
      .from(kind)
      .update({ is_active: isActive })
      .eq("id", id);
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  const list = db[kind] as unknown as Array<Record<string, unknown>>;
  const target = list.find((item) => item.id === id);
  if (target) {
    target.is_active = isActive;
    target.updated_at = new Date().toISOString();
    saveDemoDb(db);
  }
}
