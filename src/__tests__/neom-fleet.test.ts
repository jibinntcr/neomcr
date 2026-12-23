import { beforeEach, describe, expect, it } from "vitest";
import { createInitialDemoDatabase } from "@/lib/demo-seed";
import {
  amountToIndianWords,
  calculateFreightMargin,
  formatINR,
  generateNextCode,
} from "@/lib/format";
import {
  adjustFreightSettlement,
  computeDashboardMetrics,
  createOrUpdateDispatch,
  fetchAllFleetData,
  recordMarginCollection,
  resetDemoDatabase,
  setSimulatedOffline,
  syncOfflineQueue,
  updateDispatchChecklist,
} from "@/lib/repository";
import {
  buildLorryHireVoucherPdf,
  buildWhatsAppVoucherMessage,
  sanitizeVoucherForCustomer,
} from "@/lib/voucher-pdf";
import { runGlobalOmnisearch, searchVouchersBM25 } from "@/lib/search-engine";
import type { Profile, VoucherRecord } from "@/types/fleet";

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(k: string) {
    return this.map.has(k) ? this.map.get(k)! : null;
  }
  setItem(k: string, v: string) {
    this.map.set(k, String(v));
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
  clear() {
    this.map.clear();
  }
}

beforeEach(() => {
  const storage = new MemoryStorage();
  Object.defineProperty(globalThis, "window", {
    value: {
      localStorage: storage,
      navigator: { onLine: true, userAgent: "NodeTest" },
      dispatchEvent: () => true,
    },
    configurable: true,
    writable: true,
  });
  resetDemoDatabase();
});

function extractReadablePdfText(rawPdf: string): string {
  const chunks: string[] = [];

  const glyphToUnicode = new Map<number, string>();
  const bfcharBlocks = rawPdf.matchAll(/beginbfchar([\s\S]*?)endbfchar/g);
  for (const block of bfcharBlocks) {
    const lines = block[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g);
    for (const m of lines) {
      const gid = parseInt(m[1], 16);
      const hex = m[2];
      let str = "";
      for (let i = 0; i < hex.length; i += 4) {
        str += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16));
      }
      glyphToUnicode.set(gid, str);
    }
  }

  const strippedOfCmap = rawPdf.replace(/\/CIDInit[\s\S]*?endcmap/g, "");
  for (const hexMatch of strippedOfCmap.matchAll(/<([0-9A-Fa-f]{4,})>/g)) {
    const hex = hexMatch[1];
    if (hex.length % 4 !== 0) continue;
    let decoded = "";
    for (let i = 0; i < hex.length; i += 4) {
      const code = parseInt(hex.slice(i, i + 4), 16);
      decoded += glyphToUnicode.get(code) ?? String.fromCharCode(code);
    }
    chunks.push(decoded);
  }

  for (const litMatch of strippedOfCmap.matchAll(/\(([^()]*)\)/g)) {
    chunks.push(litMatch[1]);
  }

  return chunks.join(" ");
}

describe("LORRYFLEET — Clean Production State & End-to-End Verification Suite", () => {
  const initial = createInitialDemoDatabase();
  const adminActor = initial.profiles[0]!;

  const operatorActor: Profile = {
    id: "00000000-0000-4000-8000-000000000002",
    employee_code: "EMP-002",
    full_name: "Yard Operator",
    email: "dispatch@lorryfleet.in",
    phone: "",
    role: "dispatch_operator",
    designation: "Dispatch Operator",
    is_active: true,
    created_at: initial.profiles[0].created_at,
    updated_at: initial.profiles[0].updated_at,
  };

  const accountsActor: Profile = {
    id: "00000000-0000-4000-8000-000000000003",
    employee_code: "EMP-003",
    full_name: "Accounts Officer",
    email: "accounts@lorryfleet.in",
    phone: "",
    role: "accounts",
    designation: "Accounts",
    is_active: true,
    created_at: initial.profiles[0].created_at,
    updated_at: initial.profiles[0].updated_at,
  };

  const viewerActor: Profile = {
    id: "00000000-0000-4000-8000-000000000004",
    employee_code: "EMP-004",
    full_name: "Viewer User",
    email: "viewer@lorryfleet.in",
    phone: "",
    role: "viewer",
    designation: "Viewer",
    is_active: true,
    created_at: initial.profiles[0].created_at,
    updated_at: initial.profiles[0].updated_at,
  };

  it("starts with 100% cleared data and Muneer K H as sole Administrator", async () => {
    expect(initial.profiles.length).toBe(1);
    expect(adminActor.full_name).toBe("Muneer K H");
    expect(adminActor.role).toBe("administrator");

    const data = await fetchAllFleetData(adminActor);
    expect(data.dispatches).toHaveLength(0);
    expect(data.vouchers).toHaveLength(0);
    expect(data.settlements).toHaveLength(0);
    expect(data.collections).toHaveLength(0);
    expect(data.customers).toHaveLength(0);
    expect(data.agencies).toHaveLength(0);
    expect(data.drivers).toHaveLength(0);
    expect(data.vehicles).toHaveLength(0);
    expect(data.locations).toHaveLength(0);
    expect(data.products).toHaveLength(0);
    expect(data.auditLogs).toHaveLength(0);

    expect(generateNextCode("DSP", [], "2026-12-22")).toBe("DSP-2026-0001");
    expect(generateNextCode("LF", [], "2026-12-22")).toBe("LF-2026-0001");
  });

  it("verifies Indian currency formatting and amount in words", () => {
    expect(formatINR(50000)).toBe("₹50,000");
    expect(formatINR(48000)).toBe("₹48,000");
    expect(formatINR(2000)).toBe("₹2,000");
    expect(amountToIndianWords(50000)).toBe("Rupees Fifty Thousand Only");
    expect(calculateFreightMargin(50000, 48000)).toBe(2000);
  });

  it("verifies Customer A4 PDF displays ₹50,000 and NEVER displays ₹48,000 or ₹2,000", async () => {
    const created = await createOrUpdateDispatch(
      {
        dispatch_date: "2026-12-21",
        status: "generated",
        customer_name: "ABC Packaging",
        sourcing_company: "LORRYFLEET LOGISTICS",
        loading_location: "Main Panels Warehouse, Kerala",
        destination: "Hyderabad, Telangana",
        transport_agency_name: "Malabar Interstate Roadlines",
        vehicle_number: "KL-07-AB-1234",
        vehicle_capacity: "19 MT",
        vehicle_capacity_mt: 19,
        driver_name: "Rajesh Kumar",
        driver_mobile: "9876543210",
        items: [
          {
            product_category: "Commercial Plywood",
            material_description: "Commercial Plywood",
            sheets: 1200,
            weight_mt: 19,
          },
        ],
        remarks: "Waterproof tarpaulin verified",
        customer_freight: 50000,
        actual_transport_cost: 48000,
        generate_voucher_now: true,
      },
      adminActor
    );

    const savedWin = (globalThis as Record<string, unknown>).window;
    delete (globalThis as Record<string, unknown>).window;

    try {
      const poisonedVoucher = {
        ...created.voucher!,
        actual_transport_cost: 48000,
        expected_margin: 2000,
        freight_margin: 2000,
        pending_balance: 2000,
      } as unknown as VoucherRecord;

      const sanitized = sanitizeVoucherForCustomer(poisonedVoucher);
      expect("actual_transport_cost" in sanitized).toBe(false);
      expect("expected_margin" in sanitized).toBe(false);

      const pdfDoc = await buildLorryHireVoucherPdf(poisonedVoucher);
      expect(Math.round(pdfDoc.internal.pageSize.getWidth())).toBe(210);
      expect(Math.round(pdfDoc.internal.pageSize.getHeight())).toBe(297);

      const rawPdf = pdfDoc.output();
      // Verify embedded Authorized Signatory PNG image XObject is present in PDF
      expect(rawPdf).toContain("/Subtype /Image");
      expect(rawPdf).toContain("/Width 420");
      expect(rawPdf).toContain("/Height 366");

      const decodedText = extractReadablePdfText(rawPdf);

      expect(decodedText).toContain("LORRYFLEET LOGISTICS");
      expect(decodedText).toContain("LORRY HIRE VOUCHER");
      expect(decodedText).toContain("LF-2026-0001");
      expect(decodedText).toContain("ABC Packaging");
      expect(decodedText).toContain("KL-07-AB-1234");
      expect(decodedText).toContain("₹50,000");
      expect(decodedText).toContain("Rupees Fifty Thousand Only");

      expect(decodedText).not.toContain("₹48,000");
      expect(decodedText).not.toContain("48,000");
      expect(decodedText).not.toContain("48000");
      expect(decodedText).not.toContain("₹2,000");
      expect(decodedText).not.toContain("2,000");
      expect(decodedText.toLowerCase()).not.toContain("actual transport cost");
      expect(decodedText.toLowerCase()).not.toContain("freight margin");

      const waMsg = buildWhatsAppVoucherMessage(poisonedVoucher);
      expect(waMsg).toContain("₹50,000");
      expect(waMsg).not.toContain("48,000");
      expect(waMsg).not.toContain("2,000");
    } finally {
      (globalThis as Record<string, unknown>).window = savedWin;
    }
  });

  it("verifies RBAC financial isolation, voucher versioning (v1 -> v2), collections, and exception governance", async () => {
    const created = await createOrUpdateDispatch(
      {
        dispatch_date: "2026-12-22",
        status: "generated",
        customer_name: "Deccan Modular",
        sourcing_company: "LORRYFLEET LOGISTICS",
        loading_location: "Main Panels Warehouse, Kerala",
        destination: "Bengaluru, Karnataka",
        transport_agency_name: "Dakshin Carriers",
        vehicle_number: "kl07cd9988",
        vehicle_capacity: "25 MT",
        vehicle_capacity_mt: 25,
        driver_name: "Shaji Mathew",
        driver_mobile: "9447088912",
        items: [
          {
            product_category: "Commercial Plywood",
            material_description: "Commercial Plywood 12mm",
            sheets: 800,
            weight_mt: 14,
          },
          {
            product_category: "Marine Plywood",
            material_description: "Marine Plywood 18mm",
            sheets: 400,
            weight_mt: 10.6,
          },
        ],
        remarks: "",
        customer_freight: 50000,
        actual_transport_cost: 48000,
        generate_voucher_now: true,
      },
      operatorActor
    );

    // RBAC check & Master Data Auto-Sync verification
    const adminData = await fetchAllFleetData(adminActor);
    const operatorData = await fetchAllFleetData(operatorActor);
    const viewerData = await fetchAllFleetData(viewerActor);

    // Verify lorry info, driver, customer, agency, locations, and products auto-saved to Master Database!
    expect(adminData.customers.some((c) => c.name === "Deccan Modular")).toBe(true);
    expect(adminData.agencies.some((a) => a.name === "Dakshin Carriers")).toBe(true);
    expect(
      adminData.drivers.some(
        (d) => d.full_name === "Shaji Mathew" && d.mobile === "9447088912"
      )
    ).toBe(true);
    const autoSavedLorry = adminData.vehicles.find(
      (v) => v.registration_number === "KL-07-CD-9988"
    );
    expect(autoSavedLorry).toBeDefined();
    expect(autoSavedLorry?.capacity_label).toBe("25 MT");
    expect(autoSavedLorry?.default_driver_id).toBeTruthy();
    expect(autoSavedLorry?.transport_agency_id).toBeTruthy();
    expect(
      adminData.locations.some((l) => l.name === "Bengaluru, Karnataka")
    ).toBe(true);
    expect(adminData.products.length).toBeGreaterThanOrEqual(2);

    expect(adminData.settlements).toHaveLength(1);
    expect(operatorData.settlements).toHaveLength(0);
    expect(viewerData.settlements).toHaveLength(0);

    const adminMetrics = computeDashboardMetrics({
      dispatches: adminData.dispatches,
      vouchers: adminData.vouchers,
      settlements: adminData.settlements,
      actor: adminActor,
      referenceDate: "2026-12-22",
    });
    expect(adminMetrics.totalCustomerFreight).toBe(50000);
    expect(adminMetrics.totalActualTransportCost).toBe(48000);
    expect(adminMetrics.totalFreightMargin).toBe(2000);

    // Edit issued voucher -> creates v2 without overwriting v1
    const updated = await createOrUpdateDispatch(
      {
        id: created.dispatch!.id,
        dispatch_number: created.dispatch!.dispatch_number,
        voucher_number: created.dispatch!.voucher_number,
        dispatch_date: "2026-12-22",
        status: "generated",
        customer_name: "Deccan Modular",
        sourcing_company: "LORRYFLEET LOGISTICS",
        loading_location: "Main Panels Warehouse, Kerala",
        destination: "Bengaluru, Karnataka",
        transport_agency_name: "Dakshin Carriers",
        vehicle_number: "KL-07-CD-9988",
        vehicle_capacity: "25 MT",
        vehicle_capacity_mt: 25,
        driver_name: "Shaji Mathew",
        driver_mobile: "9447088912",
        items: created.dispatch!.items,
        remarks: "Revised rate",
        customer_freight: 52000,
        actual_transport_cost: 48000,
        generate_voucher_now: true,
      },
      adminActor
    );
    expect(updated.voucher?.version).toBe(2);

    // Exception approval releases truck without falsely marking collection settled
    await updateDispatchChecklist({
      dispatchId: created.dispatch!.id,
      checks: {
        chk_voucher_shared: true,
        chk_release_approved: true,
      },
      approveException: true,
      exceptionReason: "Approved 24h credit window by Muneer K H",
      actor: adminActor,
    });

    const afterRelease = await fetchAllFleetData(adminActor);
    expect(afterRelease.dispatches[0].release_status).toBe("RELEASED");
    expect(afterRelease.dispatches[0].chk_collection_settled).toBe(false);
    expect(afterRelease.settlements[0].collection_status).toBe("Pending");

    // Partial collection & settlement adjustment
    await recordMarginCollection({
      settlementId: afterRelease.settlements[0].id,
      amount: 1500,
      collectionDate: "2026-12-22",
      collectionMethod: "UPI",
      collectedByName: "Muneer K H",
      actor: accountsActor,
    });
    await adjustFreightSettlement({
      settlementId: afterRelease.settlements[0].id,
      actualTransportCost: 48500,
      manualAdjustment: 0,
      reason: "Halting allowance adjustment",
      actor: accountsActor,
    });

    const finalState = await fetchAllFleetData(adminActor);
    expect(finalState.settlements[0].expected_margin).toBe(3500);
    expect(finalState.settlements[0].amount_collected).toBe(1500);
    expect(finalState.settlements[0].pending_balance).toBe(2000);
    expect(finalState.settlements[0].collection_status).toBe(
      "Partially collected"
    );

    // Offline queue & auto-sync
    setSimulatedOffline(true);
    const offlineBooking = await createOrUpdateDispatch(
      {
        dispatch_date: "2026-12-22",
        status: "draft",
        customer_name: "Offline Consignee",
        sourcing_company: "LORRYFLEET LOGISTICS",
        loading_location: "Main Panels Warehouse, Kerala",
        destination: "Coimbatore, Tamil Nadu",
        transport_agency_name: "Direct",
        vehicle_number: "KL-07-ZZ-1111",
        vehicle_capacity: "10 MT",
        vehicle_capacity_mt: 10,
        driver_name: "Driver Test",
        driver_mobile: "9999999999",
        items: [
          {
            product_category: "Commercial Plywood",
            material_description: "Commercial Plywood",
            sheets: 400,
            weight_mt: 9.5,
          },
        ],
        remarks: "",
        customer_freight: 18000,
        actual_transport_cost: 16500,
      },
      operatorActor
    );
    expect(offlineBooking.queuedOffline).toBe(true);

    setSimulatedOffline(false);
    expect(await syncOfflineQueue(operatorActor)).toBe(1);

    // Verify BM25 + Fuzzy Typo-Tolerant Search & Unhyphenated Vehicle Plate Search
    const searchData = await fetchAllFleetData(adminActor);
    const exactPlateHit = searchVouchersBM25({
      vouchers: searchData.vouchers.filter((v) => v.is_latest),
      query: "kl07cd9988", // unhyphenated plate matching KL-07-CD-9988
    });
    expect(exactPlateHit.hits.length).toBe(1);
    expect(exactPlateHit.hits[0].voucher.vehicle_number).toBe("KL-07-CD-9988");

    const fuzzyCityHit = searchVouchersBM25({
      vouchers: searchData.vouchers.filter((v) => v.is_latest),
      query: "bengalru", // typo for Bengaluru
    });
    expect(fuzzyCityHit.hits.length).toBe(1);
    expect(fuzzyCityHit.hits[0].voucher.destination).toContain("Bengaluru");

    const omniHits = runGlobalOmnisearch({
      query: "deccan",
      vouchers: searchData.vouchers,
      dispatches: searchData.dispatches,
      settlements: searchData.settlements,
      customers: searchData.customers,
      vehicles: searchData.vehicles,
      drivers: searchData.drivers,
      agencies: searchData.agencies,
      locations: searchData.locations,
      products: searchData.products,
      financeAllowed: true,
    });
    expect(omniHits.length).toBeGreaterThan(0);
  });
});
