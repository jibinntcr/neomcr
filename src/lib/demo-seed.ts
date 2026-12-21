import type {
  AuditLogRecord,
  CollectionRecord,
  Customer,
  DispatchRecord,
  Driver,
  FreightSettlement,
  LocationRecord,
  Product,
  Profile,
  TransportAgency,
  Vehicle,
  VoucherRecord,
} from "@/types/fleet";

export interface DemoDatabaseState {
  version: number;
  profiles: Profile[];
  customers: Customer[];
  transport_agencies: TransportAgency[];
  drivers: Driver[];
  vehicles: Vehicle[];
  locations: LocationRecord[];
  products: Product[];
  dispatches: DispatchRecord[];
  freight_settlements: FreightSettlement[];
  collections: CollectionRecord[];
  vouchers: VoucherRecord[];
  audit_logs: AuditLogRecord[];
}

/**
 * Clean Production-Ready Initial State
 * All sample records cleared. Administrator configured as Muneer K H.
 */
export function createInitialDemoDatabase(): DemoDatabaseState {
  const now = "2026-12-22T00:00:00.000Z";

  const profiles: Profile[] = [
    {
      id: "00000000-0000-4000-8000-000000000001",
      employee_code: "EMP-001",
      full_name: "Muneer K H",
      email: "muneer@neompanels.in",
      phone: "",
      role: "administrator",
      designation: "Administrator — NEOM PANELS",
      is_active: true,
      created_at: now,
      updated_at: now,
    },
  ];

  return {
    version: 2,
    profiles,
    customers: [],
    transport_agencies: [],
    drivers: [],
    vehicles: [],
    locations: [],
    products: [],
    dispatches: [],
    freight_settlements: [],
    collections: [],
    vouchers: [],
    audit_logs: [],
  };
}
