import MiniSearch from "minisearch";
import type {
  Customer,
  DispatchRecord,
  Driver,
  FreightSettlement,
  LocationRecord,
  Product,
  TransportAgency,
  Vehicle,
  VoucherRecord,
} from "@/types/fleet";

export interface VoucherSearchHit {
  voucher: VoucherRecord;
  score: number;
  matchedFields: string[];
  matchedTerms: string[];
}

export interface GlobalSearchHit {
  id: string;
  kind:
    | "voucher"
    | "dispatch"
    | "collection"
    | "customer"
    | "vehicle"
    | "driver"
    | "agency";
  title: string;
  subtitle: string;
  badge: string;
  href: string;
  score: number;
  matchedFields: string[];
}

export interface ParsedSearchQuery {
  freeText: string;
  statusFilter?: string;
  routeFilter?: string;
  vehicleFilter?: string;
  minAmount?: number;
  maxAmount?: number;
}

const FIELD_LABELS: Record<string, string> = {
  voucher_number: "Voucher #",
  voucher_compact: "Voucher #",
  vehicle_number: "Vehicle #",
  vehicle_compact: "Vehicle Plate",
  customer_name: "Customer",
  destination: "Destination",
  loading_location: "Loading Yard",
  driver_name: "Driver",
  driver_mobile: "Mobile",
  material_description: "Material",
  sourcing_company: "Company",
  remarks: "Remarks",
  status: "Status",
};

function compactAlphanumeric(value: string | undefined | null): string {
  return (value || "").replace(/[^A-Za-z0-9]/g, "").toLowerCase();
}

/**
 * Custom tokenizer splitting on whitespace, hyphens, commas, and punctuation
 * so "KL-07-AB-1234" indexes individual segments ("KL", "07", "AB", "1234")
 * while companion `*_compact` fields index "kl07ab1234" as a single token.
 */
function fleetTokenizer(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[\s,\-/()•→]+/)
    .filter(Boolean);
}

/**
 * Parses Elasticsearch/Kibana-style inline operators:
 * e.g. `status:generated route:hyderabad min:40000 kl07`
 */
export function parseSmartSearchQuery(raw: string): ParsedSearchQuery {
  const tokens = raw.trim().split(/\s+/).filter(Boolean);
  const freeParts: string[] = [];
  const parsed: ParsedSearchQuery = { freeText: "" };

  for (const tok of tokens) {
    const lower = tok.toLowerCase();
    if (lower.startsWith("status:")) {
      parsed.statusFilter = tok.slice(7).toLowerCase();
    } else if (lower.startsWith("route:") || lower.startsWith("to:")) {
      parsed.routeFilter = tok.slice(tok.indexOf(":") + 1).toLowerCase();
    } else if (lower.startsWith("vehicle:") || lower.startsWith("truck:")) {
      parsed.vehicleFilter = compactAlphanumeric(
        tok.slice(tok.indexOf(":") + 1)
      );
    } else if (lower.startsWith("min:") || lower.startsWith("gt:")) {
      const n = Number(tok.slice(tok.indexOf(":") + 1));
      if (Number.isFinite(n)) parsed.minAmount = n;
    } else if (lower.startsWith("max:") || lower.startsWith("lt:")) {
      const n = Number(tok.slice(tok.indexOf(":") + 1));
      if (Number.isFinite(n)) parsed.maxAmount = n;
    } else {
      freeParts.push(tok);
    }
  }

  parsed.freeText = freeParts.join(" ").trim();
  return parsed;
}

/**
 * Ranks and filters Lorry Hire Vouchers using MiniSearch (BM25 Okapi + Levenshtein Fuzzy + Prefix + Field Boosting).
 */
export function searchVouchersBM25(params: {
  vouchers: VoucherRecord[];
  query: string;
  statusFilter?: string;
  dateFrom?: string;
  dateTo?: string;
}): {
  hits: VoucherSearchHit[];
  elapsedMs: number;
  parsed: ParsedSearchQuery;
} {
  const t0 =
    typeof performance !== "undefined" ? performance.now() : Date.now();
  const { vouchers, query, statusFilter, dateFrom, dateTo } = params;
  const parsed = parseSmartSearchQuery(query);

  // 1. Apply structured date / status / operator facet filters first
  const prefiltered = vouchers.filter((v) => {
    if (statusFilter && statusFilter !== "ALL" && v.status !== statusFilter) {
      return false;
    }
    if (
      parsed.statusFilter &&
      !v.status.toLowerCase().startsWith(parsed.statusFilter)
    ) {
      return false;
    }
    if (
      parsed.routeFilter &&
      !v.destination.toLowerCase().includes(parsed.routeFilter) &&
      !v.loading_location.toLowerCase().includes(parsed.routeFilter)
    ) {
      return false;
    }
    if (
      parsed.vehicleFilter &&
      !compactAlphanumeric(v.vehicle_number).includes(parsed.vehicleFilter)
    ) {
      return false;
    }
    if (
      parsed.minAmount !== undefined &&
      v.lorry_hire_amount < parsed.minAmount
    ) {
      return false;
    }
    if (
      parsed.maxAmount !== undefined &&
      v.lorry_hire_amount > parsed.maxAmount
    ) {
      return false;
    }
    if (dateFrom && v.voucher_date < dateFrom) return false;
    if (dateTo && v.voucher_date > dateTo) return false;
    return true;
  });

  if (!parsed.freeText) {
    const t1 =
      typeof performance !== "undefined" ? performance.now() : Date.now();
    return {
      hits: prefiltered.map((v) => ({
        voucher: v,
        score: 1,
        matchedFields: [],
        matchedTerms: [],
      })),
      elapsedMs: Math.round((t1 - t0) * 100) / 100,
      parsed,
    };
  }

  // 2. Build MiniSearch BM25 inverted index with field weights & compact alphanumeric tokens
  const miniSearch = new MiniSearch({
    fields: [
      "voucher_number",
      "voucher_compact",
      "vehicle_number",
      "vehicle_compact",
      "customer_name",
      "destination",
      "loading_location",
      "driver_name",
      "driver_mobile",
      "material_description",
      "sourcing_company",
      "remarks",
      "status",
    ],
    tokenize: fleetTokenizer,
    searchOptions: {
      tokenize: fleetTokenizer,
      prefix: true,
      fuzzy: (term) => (term.length >= 4 ? 0.25 : false),
      combineWith: "AND",
      boost: {
        voucher_number: 5.5,
        voucher_compact: 5.5,
        vehicle_number: 5.0,
        vehicle_compact: 5.0,
        customer_name: 3.8,
        destination: 3.4,
        driver_name: 2.8,
        driver_mobile: 2.8,
        material_description: 2.2,
        loading_location: 1.8,
        sourcing_company: 1.4,
        remarks: 1.2,
        status: 1.5,
      },
    },
  });

  const byId = new Map<string, VoucherRecord>();
  const docs = prefiltered.map((v) => {
    byId.set(v.id, v);
    return {
      id: v.id,
      voucher_number: v.voucher_number,
      voucher_compact: compactAlphanumeric(v.voucher_number),
      vehicle_number: v.vehicle_number,
      vehicle_compact: compactAlphanumeric(v.vehicle_number),
      customer_name: v.customer_name,
      destination: v.destination,
      loading_location: v.loading_location,
      driver_name: v.driver_name,
      driver_mobile: v.driver_mobile,
      material_description: v.material_description,
      sourcing_company: v.sourcing_company,
      remarks: v.remarks || "",
      status: v.status,
    };
  });

  miniSearch.addAll(docs);

  // Also include compact query fallback if user typed "kl07ab1234" without hyphens
  const compactQuery = compactAlphanumeric(parsed.freeText);
  let results = miniSearch.search(parsed.freeText);
  if (results.length === 0 && compactQuery.length >= 3) {
    results = miniSearch.search(compactQuery, {
      prefix: true,
      fuzzy: 0.25,
      combineWith: "OR",
    });
  }
  if (results.length === 0) {
    // Broaden multi-term AND to OR fallback with fuzzy matching
    results = miniSearch.search(parsed.freeText, {
      prefix: true,
      fuzzy: 0.3,
      combineWith: "OR",
    });
  }

  // Substring safety net for mid-number substrings like "1234" inside "KL07AB1234"
  const matchedIds = new Set(results.map((r) => String(r.id)));
  const hits: VoucherSearchHit[] = results
    .map((res) => {
      const voucher = byId.get(String(res.id));
      if (!voucher) return null;
      const fieldSet = new Set<string>();
      for (const termsObj of Object.values(res.match || {})) {
        for (const f of termsObj) {
          fieldSet.add(FIELD_LABELS[f] || f);
        }
      }
      return {
        voucher,
        score: Math.round(res.score * 100) / 100,
        matchedFields: Array.from(fieldSet).slice(0, 3),
        matchedTerms: res.terms || [],
      };
    })
    .filter((x): x is VoucherSearchHit => x !== null);

  if (compactQuery.length >= 2) {
    for (const v of prefiltered) {
      if (matchedIds.has(v.id)) continue;
      if (
        compactAlphanumeric(v.vehicle_number).includes(compactQuery) ||
        compactAlphanumeric(v.voucher_number).includes(compactQuery) ||
        v.driver_mobile.includes(compactQuery)
      ) {
        hits.push({
          voucher: v,
          score: 1.5,
          matchedFields: ["Exact Substring"],
          matchedTerms: [compactQuery],
        });
      }
    }
  }

  const t1 =
    typeof performance !== "undefined" ? performance.now() : Date.now();

  return {
    hits,
    elapsedMs: Math.round((t1 - t0) * 100) / 100,
    parsed,
  };
}

/**
 * Global Omnisearch (⌘K) across Vouchers, Dispatches, Settlements, Customers, Vehicles, Drivers & Agencies
 */
export function runGlobalOmnisearch(params: {
  query: string;
  vouchers: VoucherRecord[];
  dispatches: DispatchRecord[];
  settlements: FreightSettlement[];
  customers: Customer[];
  vehicles: Vehicle[];
  drivers: Driver[];
  agencies: TransportAgency[];
  locations: LocationRecord[];
  products: Product[];
  financeAllowed: boolean;
}): GlobalSearchHit[] {
  const q = params.query.trim();
  if (!q) return [];

  interface OmniDoc {
    id: string;
    kind: GlobalSearchHit["kind"];
    primary: string;
    primary_compact: string;
    secondary: string;
    tertiary: string;
    title: string;
    subtitle: string;
    badge: string;
    href: string;
  }

  const docs: OmniDoc[] = [];

  for (const v of params.vouchers.filter((x) => x.is_latest)) {
    docs.push({
      id: `voucher_${v.id}`,
      kind: "voucher",
      primary: `${v.voucher_number} ${v.vehicle_number}`,
      primary_compact: `${compactAlphanumeric(v.voucher_number)} ${compactAlphanumeric(v.vehicle_number)}`,
      secondary: `${v.customer_name} ${v.destination} ${v.driver_name} ${v.driver_mobile}`,
      tertiary: `${v.material_description} ${v.loading_location} ${v.status}`,
      title: `${v.voucher_number} • ${v.vehicle_number}`,
      subtitle: `${v.customer_name} → ${v.destination} (${v.driver_name})`,
      badge: `Voucher • ${v.status}`,
      href: `/vouchers?q=${encodeURIComponent(v.voucher_number)}`,
    });
  }

  for (const d of params.dispatches) {
    docs.push({
      id: `dispatch_${d.id}`,
      kind: "dispatch",
      primary: `${d.dispatch_number} ${d.vehicle_number}`,
      primary_compact: `${compactAlphanumeric(d.dispatch_number)} ${compactAlphanumeric(d.vehicle_number)}`,
      secondary: `${d.customer_name} ${d.destination} ${d.transport_agency_name}`,
      tertiary: `${d.material_summary} ${d.release_status}`,
      title: `${d.dispatch_number} • ${d.customer_name}`,
      subtitle: `${d.vehicle_number} • ${d.loading_location} → ${d.destination}`,
      badge: `Dispatch • ${d.release_status}`,
      href: `/dispatch-control`,
    });
  }

  if (params.financeAllowed) {
    const dMap = new Map(params.dispatches.map((d) => [d.id, d]));
    for (const s of params.settlements) {
      const d = dMap.get(s.dispatch_id);
      if (!d) continue;
      docs.push({
        id: `collection_${s.id}`,
        kind: "collection",
        primary: `${d.dispatch_number} ${d.vehicle_number}`,
        primary_compact: compactAlphanumeric(d.vehicle_number),
        secondary: `${d.customer_name} ${d.transport_agency_name} ${s.collection_status}`,
        tertiary: `${d.destination}`,
        title: `Margin Settlement • ${d.dispatch_number}`,
        subtitle: `${d.vehicle_number} → ${d.destination} • Pending ₹${s.pending_balance.toLocaleString("en-IN")}`,
        badge: s.collection_status,
        href: `/collections`,
      });
    }
  }

  for (const c of params.customers) {
    docs.push({
      id: `customer_${c.id}`,
      kind: "customer",
      primary: c.name,
      primary_compact: compactAlphanumeric(c.name),
      secondary: `${c.city} ${c.state} ${c.contact_person} ${c.phone}`,
      tertiary: c.gstin || "",
      title: c.name,
      subtitle: `${c.city}, ${c.state} • ${c.phone || "Customer"}`,
      badge: "Customer",
      href: `/masters`,
    });
  }

  for (const veh of params.vehicles) {
    docs.push({
      id: `vehicle_${veh.id}`,
      kind: "vehicle",
      primary: veh.registration_number,
      primary_compact: compactAlphanumeric(veh.registration_number),
      secondary: `${veh.capacity_label} ${veh.vehicle_type}`,
      tertiary: "",
      title: veh.registration_number,
      subtitle: `${veh.capacity_label} • ${veh.vehicle_type}`,
      badge: "Vehicle",
      href: `/masters`,
    });
  }

  for (const drv of params.drivers) {
    docs.push({
      id: `driver_${drv.id}`,
      kind: "driver",
      primary: `${drv.full_name} ${drv.mobile}`,
      primary_compact: compactAlphanumeric(drv.mobile),
      secondary: drv.license_number || "",
      tertiary: "",
      title: drv.full_name,
      subtitle: `Mobile: ${drv.mobile} • DL: ${drv.license_number || "—"}`,
      badge: "Driver",
      href: `/masters`,
    });
  }

  for (const ag of params.agencies) {
    docs.push({
      id: `agency_${ag.id}`,
      kind: "agency",
      primary: ag.name,
      primary_compact: compactAlphanumeric(ag.name),
      secondary: `${ag.city} ${ag.state} ${ag.contact_person} ${ag.phone}`,
      tertiary: ag.pan || "",
      title: ag.name,
      subtitle: `${ag.city}, ${ag.state} • ${ag.phone || "Transport Agency"}`,
      badge: "Agency",
      href: `/masters`,
    });
  }

  const mini = new MiniSearch<OmniDoc>({
    fields: ["primary", "primary_compact", "secondary", "tertiary"],
    storeFields: ["kind", "title", "subtitle", "badge", "href"],
    tokenize: fleetTokenizer,
    searchOptions: {
      tokenize: fleetTokenizer,
      prefix: true,
      fuzzy: (term) => (term.length >= 4 ? 0.25 : false),
      boost: {
        primary: 5,
        primary_compact: 5,
        secondary: 3,
        tertiary: 1.5,
      },
    },
  });

  mini.addAll(docs);
  let res = mini.search(q, { combineWith: "AND" });
  if (res.length === 0) {
    res = mini.search(q, { combineWith: "OR", fuzzy: 0.3, prefix: true });
  }

  return res.slice(0, 15).map((r) => ({
    id: String(r.id),
    kind: r.kind as GlobalSearchHit["kind"],
    title: String(r.title),
    subtitle: String(r.subtitle),
    badge: String(r.badge),
    href: String(r.href),
    score: Math.round(r.score * 100) / 100,
    matchedFields: Object.keys(r.match || {}),
  }));
}
