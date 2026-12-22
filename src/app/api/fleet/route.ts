import { NextRequest, NextResponse } from "next/server";
import {
  ensureFleetDatabaseSchema,
  getSql,
  isNeonConfigured,
} from "@/lib/db/neon";
import {
  amountToIndianWords,
  calculateFreightMargin,
  canApproveReleaseException,
  canCreateOrEditDispatch,
  canEditMasterData,
  canManageCollections,
  canViewInternalFinancials,
  generateNextCode,
  normalizeVehicleRegistration,
} from "@/lib/format";
import type {
  CollectionStatus,
  CreateDispatchPayload,
  DispatchItem,
  Profile,
  UserRole,
  VoucherStatus,
} from "@/types/fleet";

function buildMaterialSummary(items: Array<{ product_category: string; material_description: string; sheets: number }>): string {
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

export async function GET(request: NextRequest) {
  if (!isNeonConfigured()) {
    return NextResponse.json({ configured: false }, { status: 200 });
  }

  try {
    await ensureFleetDatabaseSchema();
    const sql = getSql();
    const role = (request.nextUrl.searchParams.get("role") ||
      "administrator") as UserRole;
    const financeAllowed = canViewInternalFinancials(role);

    const [
      dispatchesRaw,
      itemsRaw,
      vouchersRaw,
      customersRaw,
      agenciesRaw,
      driversRaw,
      vehiclesRaw,
      locationsRaw,
      productsRaw,
      profilesRaw,
      auditRaw,
      settlementsRaw,
      collectionsRaw,
    ] = await Promise.all([
      sql`SELECT * FROM dispatches ORDER BY dispatch_date DESC, created_at DESC`,
      sql`SELECT * FROM dispatch_items ORDER BY sort_order ASC`,
      sql`SELECT * FROM vouchers ORDER BY voucher_date DESC, version DESC, created_at DESC`,
      sql`SELECT * FROM customers ORDER BY name ASC`,
      sql`SELECT * FROM transport_agencies ORDER BY name ASC`,
      sql`SELECT * FROM drivers ORDER BY full_name ASC`,
      sql`SELECT * FROM vehicles ORDER BY registration_number ASC`,
      sql`SELECT * FROM locations ORDER BY name ASC`,
      sql`SELECT * FROM products ORDER BY category ASC, name ASC`,
      sql`SELECT * FROM profiles ORDER BY created_at ASC`,
      financeAllowed
        ? sql`SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 200`
        : sql`SELECT * FROM audit_logs WHERE is_financial = false ORDER BY created_at DESC LIMIT 200`,
      financeAllowed
        ? sql`SELECT * FROM freight_settlements ORDER BY created_at DESC`
        : Promise.resolve([]),
      financeAllowed
        ? sql`SELECT * FROM collections ORDER BY collection_date DESC, created_at DESC`
        : Promise.resolve([]),
    ]);

    const itemsByDispatch = new Map<string, DispatchItem[]>();
    for (const row of itemsRaw as Array<Record<string, unknown>>) {
      const dId = String(row.dispatch_id);
      const arr = itemsByDispatch.get(dId) || [];
      arr.push({
        id: String(row.id),
        dispatch_id: dId,
        product_id: (row.product_id as string) || null,
        product_category: String(row.product_category || ""),
        material_description: String(row.material_description || ""),
        sheets: Number(row.sheets || 0),
        weight_mt: Number(row.weight_mt || 0),
        remarks: String(row.remarks || ""),
        sort_order: Number(row.sort_order || 0),
        created_at: String(row.created_at || ""),
      });
      itemsByDispatch.set(dId, arr);
    }

    const dispatches = (dispatchesRaw as Array<Record<string, unknown>>).map(
      (d) => ({
        ...d,
        total_sheets: Number(d.total_sheets || 0),
        total_weight_mt: Number(d.total_weight_mt || 0),
        customer_freight: Number(d.customer_freight || 0),
        vehicle_capacity_mt: Number(d.vehicle_capacity_mt || 0),
        items: itemsByDispatch.get(String(d.id)) || [],
      })
    );

    const vouchers = (vouchersRaw as Array<Record<string, unknown>>).map(
      (v) => ({
        ...v,
        version: Number(v.version || 1),
        total_sheets: Number(v.total_sheets || 0),
        total_weight_mt: Number(v.total_weight_mt || 0),
        lorry_hire_amount: Number(v.lorry_hire_amount || 0),
        items_snapshot: Array.isArray(v.items_snapshot)
          ? v.items_snapshot
          : typeof v.items_snapshot === "string"
          ? JSON.parse(v.items_snapshot)
          : [],
      })
    );

    const settlements = (settlementsRaw as Array<Record<string, unknown>>).map(
      (s) => ({
        ...s,
        customer_freight: Number(s.customer_freight || 0),
        actual_transport_cost: Number(s.actual_transport_cost || 0),
        manual_adjustment: Number(s.manual_adjustment || 0),
        expected_margin: Number(s.expected_margin || 0),
        amount_collected: Number(s.amount_collected || 0),
        pending_balance: Number(s.pending_balance || 0),
      })
    );

    const collections = (collectionsRaw as Array<Record<string, unknown>>).map(
      (c) => ({
        ...c,
        amount: Number(c.amount || 0),
      })
    );

    const vehicles = (vehiclesRaw as Array<Record<string, unknown>>).map(
      (v) => ({
        ...v,
        capacity_mt: Number(v.capacity_mt || 19),
      })
    );

    const locations = (locationsRaw as Array<Record<string, unknown>>).map(
      (l) => ({
        ...l,
        distance_km: l.distance_km !== null ? Number(l.distance_km) : null,
        standard_customer_rate:
          l.standard_customer_rate !== null
            ? Number(l.standard_customer_rate)
            : null,
      })
    );

    const products = (productsRaw as Array<Record<string, unknown>>).map(
      (p) => ({
        ...p,
        thickness_mm: p.thickness_mm !== null ? Number(p.thickness_mm) : null,
        approx_sheet_weight_kg:
          p.approx_sheet_weight_kg !== null
            ? Number(p.approx_sheet_weight_kg)
            : null,
      })
    );

    return NextResponse.json({
      configured: true,
      dispatches,
      vouchers,
      settlements,
      collections,
      auditLogs: auditRaw,
      customers: customersRaw,
      agencies: agenciesRaw,
      drivers: driversRaw,
      vehicles,
      locations,
      products,
      employees: profilesRaw,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to load database state",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  if (!isNeonConfigured()) {
    return NextResponse.json(
      { error: "Cloud database is not configured" },
      { status: 503 }
    );
  }

  try {
    await ensureFleetDatabaseSchema();
    const sql = getSql();
    const body = await request.json();
    const action = String(body.action || "");
    const actor = body.actor as Profile;

    if (!actor || !actor.role) {
      return NextResponse.json({ error: "Missing actor role" }, { status: 401 });
    }

    // =======================================================================
    // 1. SAVE OR UPDATE DISPATCH + PRIVATE SETTLEMENT + VERSIONED VOUCHER
    // =======================================================================
    if (action === "save_dispatch") {
      if (!canCreateOrEditDispatch(actor.role)) {
        return NextResponse.json({ error: "Unauthorized role" }, { status: 403 });
      }
      const payload = body.payload as CreateDispatchPayload;
      const existingRows = (await sql`
        SELECT id, dispatch_number, voucher_number FROM dispatches
      `) as Array<{ id: string; dispatch_number: string; voucher_number: string }>;

      const isUpdate = Boolean(
        payload.id && existingRows.some((r) => r.id === payload.id)
      );
      const dispatchId = payload.id || crypto.randomUUID();
      const dispatchNumber =
        payload.dispatch_number ||
        generateNextCode(
          "DSP",
          existingRows.map((r) => r.dispatch_number),
          payload.dispatch_date
        );
      const voucherNumber =
        payload.voucher_number ||
        generateNextCode(
          "LF",
          existingRows.map((r) => r.voucher_number),
          payload.dispatch_date
        );

      const normalizedVehicle = normalizeVehicleRegistration(
        payload.vehicle_number
      );
      const totalSheets = payload.items.reduce(
        (s, it) => s + (Number(it.sheets) || 0),
        0
      );
      const totalWeight =
        Math.round(
          payload.items.reduce((s, it) => s + (Number(it.weight_mt) || 0), 0) *
            1000
        ) / 1000;

      const cleanItems = payload.items.map((it, idx) => ({
        id: it.id || crypto.randomUUID(),
        dispatch_id: dispatchId,
        product_id: it.product_id || null,
        product_category: it.product_category || "Commercial Plywood",
        material_description:
          it.material_description ||
          it.product_category ||
          "Commercial Plywood",
        sheets: Number(it.sheets) || 0,
        weight_mt: Number(it.weight_mt) || 0,
        remarks: it.remarks || "",
        sort_order: idx + 1,
      }));

      const materialSummary = buildMaterialSummary(cleanItems);
      const generateVoucherNow = Boolean(payload.generate_voucher_now);
      const nextStatus =
        generateVoucherNow && payload.status === "draft"
          ? "generated"
          : payload.status;
      const custFreight = Number(payload.customer_freight) || 0;
      const actualCost = Number(payload.actual_transport_cost) || 0;
      const manualAdj = Number(payload.manual_adjustment) || 0;

      await sql`
        INSERT INTO dispatches (
          id, dispatch_number, voucher_number, dispatch_date, status, release_status,
          customer_id, customer_name, sourcing_company, loading_location_id, loading_location,
          destination_id, destination, transport_agency_id, transport_agency_name,
          vehicle_id, vehicle_number, vehicle_capacity, vehicle_capacity_mt,
          driver_id, driver_name, driver_mobile, material_summary, total_sheets,
          total_weight_mt, customer_freight, remarks,
          chk_vehicle_entered, chk_weight_confirmed, chk_freight_confirmed, chk_voucher_generated,
          created_by, created_by_name, updated_at
        )
        VALUES (
          ${dispatchId}, ${dispatchNumber}, ${voucherNumber}, ${payload.dispatch_date},
          ${nextStatus}, 'PENDING',
          ${payload.customer_id || null}, ${payload.customer_name.trim()},
          ${payload.sourcing_company.trim() || "LORRYFLEET LOGISTICS"},
          ${payload.loading_location_id || null}, ${payload.loading_location.trim()},
          ${payload.destination_id || null}, ${payload.destination.trim()},
          ${payload.transport_agency_id || null}, ${payload.transport_agency_name.trim()},
          ${payload.vehicle_id || null}, ${normalizedVehicle}, ${payload.vehicle_capacity},
          ${Number(payload.vehicle_capacity_mt) || 19},
          ${payload.driver_id || null}, ${payload.driver_name.trim()}, ${payload.driver_mobile.trim()},
          ${materialSummary}, ${totalSheets}, ${totalWeight}, ${custFreight}, ${payload.remarks || ""},
          ${Boolean(normalizedVehicle && payload.driver_name.trim())},
          ${totalWeight > 0},
          ${custFreight > 0},
          ${generateVoucherNow},
          ${actor.id}, ${actor.full_name}, now()
        )
        ON CONFLICT (id) DO UPDATE SET
          dispatch_date = EXCLUDED.dispatch_date,
          status = EXCLUDED.status,
          customer_id = EXCLUDED.customer_id,
          customer_name = EXCLUDED.customer_name,
          sourcing_company = EXCLUDED.sourcing_company,
          loading_location = EXCLUDED.loading_location,
          destination = EXCLUDED.destination,
          transport_agency_id = EXCLUDED.transport_agency_id,
          transport_agency_name = EXCLUDED.transport_agency_name,
          vehicle_id = EXCLUDED.vehicle_id,
          vehicle_number = EXCLUDED.vehicle_number,
          vehicle_capacity = EXCLUDED.vehicle_capacity,
          vehicle_capacity_mt = EXCLUDED.vehicle_capacity_mt,
          driver_id = EXCLUDED.driver_id,
          driver_name = EXCLUDED.driver_name,
          driver_mobile = EXCLUDED.driver_mobile,
          material_summary = EXCLUDED.material_summary,
          total_sheets = EXCLUDED.total_sheets,
          total_weight_mt = EXCLUDED.total_weight_mt,
          customer_freight = EXCLUDED.customer_freight,
          remarks = EXCLUDED.remarks,
          chk_vehicle_entered = EXCLUDED.chk_vehicle_entered,
          chk_weight_confirmed = EXCLUDED.chk_weight_confirmed,
          chk_freight_confirmed = EXCLUDED.chk_freight_confirmed,
          chk_voucher_generated = dispatches.chk_voucher_generated OR EXCLUDED.chk_voucher_generated,
          updated_at = now()
      `;

      await sql`DELETE FROM dispatch_items WHERE dispatch_id = ${dispatchId}`;
      for (const item of cleanItems) {
        await sql`
          INSERT INTO dispatch_items (
            id, dispatch_id, product_id, product_category, material_description,
            sheets, weight_mt, remarks, sort_order
          )
          VALUES (
            ${item.id}, ${dispatchId}, ${item.product_id}, ${item.product_category},
            ${item.material_description}, ${item.sheets}, ${item.weight_mt},
            ${item.remarks}, ${item.sort_order}
          )
        `;
      }

      // Freight settlement (strictly private, never auto-collected)
      const existingSettlements = (await sql`
        SELECT * FROM freight_settlements WHERE dispatch_id = ${dispatchId}
      `) as Array<Record<string, unknown>>;
      const existingSettlement = existingSettlements[0];
      const expectedMargin = calculateFreightMargin(
        custFreight,
        actualCost,
        manualAdj
      );
      const prevCollected = existingSettlement
        ? Number(existingSettlement.amount_collected || 0)
        : 0;
      const pendingBal = Math.max(
        Math.round((expectedMargin - prevCollected) * 100) / 100,
        0
      );

      if (existingSettlement) {
        await sql`
          UPDATE freight_settlements
          SET
            customer_freight = ${custFreight},
            actual_transport_cost = ${actualCost},
            manual_adjustment = ${manualAdj},
            expected_margin = ${expectedMargin},
            pending_balance = ${pendingBal},
            updated_at = now()
          WHERE dispatch_id = ${dispatchId}
        `;
      } else {
        await sql`
          INSERT INTO freight_settlements (
            dispatch_id, customer_freight, actual_transport_cost, manual_adjustment,
            expected_margin, amount_collected, pending_balance, collection_status, notes
          )
          VALUES (
            ${dispatchId}, ${custFreight}, ${actualCost}, ${manualAdj},
            ${expectedMargin}, 0, ${Math.max(expectedMargin, 0)}, 'Pending',
            'Awaiting margin settlement collection.'
          )
        `;
      }

      // Versioned Voucher Snapshot (never overwrite issued voucher silently)
      const prevVouchers = (await sql`
        SELECT * FROM vouchers WHERE dispatch_id = ${dispatchId} ORDER BY version DESC
      `) as Array<Record<string, unknown>>;
      const prevLatest = prevVouchers[0];

      const itemsSnapshotJson = JSON.stringify(
        cleanItems.map((it) => ({
          product_category: it.product_category,
          material_description: it.material_description,
          sheets: it.sheets,
          weight_mt: it.weight_mt,
          remarks: it.remarks,
        }))
      );
      const words = amountToIndianWords(custFreight);

      let voucherId: string;
      let nextVersion: number;
      let vStatus: VoucherStatus;

      if (prevLatest && String(prevLatest.status) !== "Draft") {
        await sql`UPDATE vouchers SET is_latest = false WHERE dispatch_id = ${dispatchId}`;
        voucherId = crypto.randomUUID();
        nextVersion = Number(prevLatest.version) + 1;
        vStatus = generateVoucherNow
          ? "Generated"
          : (prevLatest.status as VoucherStatus);
        const note =
          payload.change_note ||
          `Re-issued revision v${nextVersion} preserving prior voucher history`;

        await sql`
          INSERT INTO vouchers (
            id, dispatch_id, voucher_number, version, is_latest, voucher_date, status,
            customer_name, sourcing_company, loading_location, destination,
            vehicle_number, vehicle_capacity, driver_name, driver_mobile,
            material_description, items_snapshot, total_sheets, total_weight_mt,
            lorry_hire_amount, amount_in_words, remarks, change_note,
            generated_by, generated_by_name
          )
          VALUES (
            ${voucherId}, ${dispatchId}, ${voucherNumber}, ${nextVersion}, true,
            ${payload.dispatch_date}, ${vStatus},
            ${payload.customer_name.trim()},
            ${payload.sourcing_company.trim() || "LORRYFLEET LOGISTICS"},
            ${payload.loading_location.trim()}, ${payload.destination.trim()},
            ${normalizedVehicle}, ${payload.vehicle_capacity},
            ${payload.driver_name.trim()}, ${payload.driver_mobile.trim()},
            ${materialSummary}, ${itemsSnapshotJson}::jsonb, ${totalSheets}, ${totalWeight},
            ${custFreight}, ${words}, ${payload.remarks || ""}, ${note},
            ${actor.id}, ${actor.full_name}
          )
        `;
      } else if (prevLatest) {
        voucherId = String(prevLatest.id);
        nextVersion = Number(prevLatest.version);
        vStatus = generateVoucherNow ? "Generated" : "Draft";

        await sql`
          UPDATE vouchers
          SET
            voucher_date = ${payload.dispatch_date},
            status = ${vStatus},
            customer_name = ${payload.customer_name.trim()},
            sourcing_company = ${payload.sourcing_company.trim() || "LORRYFLEET LOGISTICS"},
            loading_location = ${payload.loading_location.trim()},
            destination = ${payload.destination.trim()},
            vehicle_number = ${normalizedVehicle},
            vehicle_capacity = ${payload.vehicle_capacity},
            driver_name = ${payload.driver_name.trim()},
            driver_mobile = ${payload.driver_mobile.trim()},
            material_description = ${materialSummary},
            items_snapshot = ${itemsSnapshotJson}::jsonb,
            total_sheets = ${totalSheets},
            total_weight_mt = ${totalWeight},
            lorry_hire_amount = ${custFreight},
            amount_in_words = ${words},
            remarks = ${payload.remarks || ""},
            generated_by = ${actor.id},
            generated_by_name = ${actor.full_name},
            generated_at = now()
          WHERE id = ${voucherId}
        `;
      } else {
        voucherId = crypto.randomUUID();
        nextVersion = 1;
        vStatus = generateVoucherNow ? "Generated" : "Draft";
        const note = generateVoucherNow
          ? "Initial voucher generated"
          : "Saved as draft";

        await sql`
          INSERT INTO vouchers (
            id, dispatch_id, voucher_number, version, is_latest, voucher_date, status,
            customer_name, sourcing_company, loading_location, destination,
            vehicle_number, vehicle_capacity, driver_name, driver_mobile,
            material_description, items_snapshot, total_sheets, total_weight_mt,
            lorry_hire_amount, amount_in_words, remarks, change_note,
            generated_by, generated_by_name
          )
          VALUES (
            ${voucherId}, ${dispatchId}, ${voucherNumber}, 1, true,
            ${payload.dispatch_date}, ${vStatus},
            ${payload.customer_name.trim()},
            ${payload.sourcing_company.trim() || "LORRYFLEET LOGISTICS"},
            ${payload.loading_location.trim()}, ${payload.destination.trim()},
            ${normalizedVehicle}, ${payload.vehicle_capacity},
            ${payload.driver_name.trim()}, ${payload.driver_mobile.trim()},
            ${materialSummary}, ${itemsSnapshotJson}::jsonb, ${totalSheets}, ${totalWeight},
            ${custFreight}, ${words}, ${payload.remarks || ""}, ${note},
            ${actor.id}, ${actor.full_name}
          )
        `;
      }

      const actionLog = isUpdate
        ? `Updated dispatch ${dispatchNumber} (Voucher v${nextVersion})`
        : `Booked truck ${normalizedVehicle} for ${payload.customer_name.trim()} → ${payload.destination.trim()}`;

      await sql`
        INSERT INTO audit_logs (
          entity_type, entity_id, reference_code, action,
          actor_id, actor_name, actor_role, new_values, is_financial
        )
        VALUES (
          'dispatch', ${dispatchId}, ${voucherNumber}, ${actionLog},
          ${actor.id}, ${actor.full_name}, ${actor.role},
          ${JSON.stringify({
            voucher_number: voucherNumber,
            version: nextVersion,
            vehicle_number: normalizedVehicle,
            customer_freight: custFreight,
          })}::jsonb,
          false
        )
      `;

      const [savedDispatch] = await sql`SELECT * FROM dispatches WHERE id = ${dispatchId}`;
      const [savedVoucher] = await sql`SELECT * FROM vouchers WHERE id = ${voucherId}`;

      return NextResponse.json({
        dispatch: {
          ...savedDispatch,
          total_sheets: Number(savedDispatch.total_sheets || 0),
          total_weight_mt: Number(savedDispatch.total_weight_mt || 0),
          customer_freight: Number(savedDispatch.customer_freight || 0),
          items: cleanItems,
        },
        voucher: {
          ...savedVoucher,
          version: Number(savedVoucher.version || 1),
          total_sheets: Number(savedVoucher.total_sheets || 0),
          total_weight_mt: Number(savedVoucher.total_weight_mt || 0),
          lorry_hire_amount: Number(savedVoucher.lorry_hire_amount || 0),
          items_snapshot:
            typeof savedVoucher.items_snapshot === "string"
              ? JSON.parse(savedVoucher.items_snapshot)
              : savedVoucher.items_snapshot,
        },
      });
    }

    // =======================================================================
    // 2. UPDATE VOUCHER STATUS
    // =======================================================================
    if (action === "update_voucher_status") {
      if (!canCreateOrEditDispatch(actor.role)) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
      }
      const { voucherId, status, note } = body as {
        voucherId: string;
        status: VoucherStatus;
        note?: string;
      };
      const [v] = await sql`SELECT * FROM vouchers WHERE id = ${voucherId}`;
      if (!v) return NextResponse.json({ ok: true });

      await sql`UPDATE vouchers SET status = ${status} WHERE id = ${voucherId}`;

      if (status !== "Draft" && status !== "Cancelled") {
        await sql`
          UPDATE dispatches
          SET
            chk_voucher_generated = true,
            chk_voucher_shared = CASE WHEN ${status} = 'Shared' THEN true ELSE chk_voucher_shared END,
            status = CASE
              WHEN ${status} = 'Dispatched' THEN 'dispatched'
              WHEN status = 'draft' THEN 'generated'
              ELSE status
            END,
            updated_at = now()
          WHERE id = ${v.dispatch_id}
        `;
      } else if (status === "Cancelled") {
        await sql`UPDATE dispatches SET status = 'cancelled', updated_at = now() WHERE id = ${v.dispatch_id}`;
      }

      await sql`
        INSERT INTO audit_logs (entity_type, entity_id, reference_code, action, actor_id, actor_name, actor_role, reason, is_financial)
        VALUES (
          'voucher', ${voucherId}, ${v.voucher_number},
          ${`Voucher ${v.voucher_number} (v${v.version}) status → ${status}`},
          ${actor.id}, ${actor.full_name}, ${actor.role}, ${note || null}, false
        )
      `;
      return NextResponse.json({ ok: true });
    }

    // =======================================================================
    // 3. RECORD MARGIN COLLECTION
    // =======================================================================
    if (action === "record_collection") {
      if (!canManageCollections(actor.role)) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
      }
      const {
        settlementId,
        amount,
        collectionDate,
        collectionMethod,
        referenceNumber,
        collectedByName,
        remarks,
        markReconciled,
      } = body;

      const [s] = await sql`SELECT * FROM freight_settlements WHERE id = ${settlementId}`;
      if (!s) {
        return NextResponse.json({ error: "Settlement not found" }, { status: 404 });
      }

      const numAmt = Math.round(Number(amount) * 100) / 100;
      const newCollected =
        Math.round((Number(s.amount_collected || 0) + numAmt) * 100) / 100;
      const expected = Number(s.expected_margin || 0);
      const pending = Math.max(Math.round((expected - newCollected) * 100) / 100, 0);
      const nextStatus: CollectionStatus = markReconciled
        ? "Reconciled"
        : newCollected >= expected && expected > 0
        ? "Fully collected"
        : newCollected > 0
        ? "Partially collected"
        : "Pending";

      await sql`
        INSERT INTO collections (
          settlement_id, dispatch_id, amount, collection_date, collection_method,
          reference_number, collected_by, collected_by_name, remarks
        )
        VALUES (
          ${settlementId}, ${s.dispatch_id}, ${numAmt}, ${collectionDate}, ${collectionMethod},
          ${referenceNumber || ""}, ${actor.id}, ${collectedByName}, ${remarks || ""}
        )
      `;

      await sql`
        UPDATE freight_settlements
        SET
          amount_collected = ${newCollected},
          pending_balance = ${pending},
          collection_status = ${nextStatus},
          last_collection_date = ${collectionDate},
          last_collection_method = ${collectionMethod},
          last_collected_by_name = ${collectedByName},
          updated_at = now()
        WHERE id = ${settlementId}
      `;

      if (nextStatus === "Fully collected" || nextStatus === "Reconciled") {
        await sql`
          UPDATE dispatches SET chk_collection_settled = true, updated_at = now()
          WHERE id = ${s.dispatch_id}
        `;
      }

      const [d] = await sql`SELECT dispatch_number FROM dispatches WHERE id = ${s.dispatch_id}`;
      await sql`
        INSERT INTO audit_logs (
          entity_type, entity_id, reference_code, action, actor_id, actor_name, actor_role,
          reason, previous_values, new_values, is_financial
        )
        VALUES (
          'collection', ${settlementId}, ${d?.dispatch_number || String(s.dispatch_id)},
          ${`Recorded ₹${numAmt.toLocaleString("en-IN")} collection via ${collectionMethod} (by ${collectedByName})`},
          ${actor.id}, ${actor.full_name}, ${actor.role}, ${remarks || null},
          ${JSON.stringify({ amount_collected: Number(s.amount_collected), collection_status: s.collection_status })}::jsonb,
          ${JSON.stringify({ amount_collected: newCollected, pending_balance: pending, collection_status: nextStatus })}::jsonb,
          true
        )
      `;

      return NextResponse.json({ ok: true });
    }

    // =======================================================================
    // 4. ADJUST FREIGHT SETTLEMENT
    // =======================================================================
    if (action === "adjust_settlement") {
      if (!canManageCollections(actor.role)) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
      }
      const {
        settlementId,
        actualTransportCost,
        manualAdjustment,
        collectionStatus,
        reason,
      } = body;

      const [s] = await sql`SELECT * FROM freight_settlements WHERE id = ${settlementId}`;
      if (!s) {
        return NextResponse.json({ error: "Settlement not found" }, { status: 404 });
      }

      const custFreight = Number(s.customer_freight || 0);
      const actCost = Number(actualTransportCost || 0);
      const manAdj = Number(manualAdjustment || 0);
      const expected = calculateFreightMargin(custFreight, actCost, manAdj);
      const collected = Number(s.amount_collected || 0);
      const pending = Math.max(Math.round((expected - collected) * 100) / 100, 0);
      const nextStatus: CollectionStatus =
        collectionStatus ||
        (collected >= expected && expected > 0
          ? "Fully collected"
          : collected > 0
          ? "Partially collected"
          : "Pending");

      await sql`
        UPDATE freight_settlements
        SET
          actual_transport_cost = ${actCost},
          manual_adjustment = ${manAdj},
          expected_margin = ${expected},
          pending_balance = ${pending},
          collection_status = ${nextStatus},
          adjustment_reason = ${String(reason).trim()},
          adjusted_by = ${actor.id},
          adjusted_by_name = ${actor.full_name},
          adjusted_at = now(),
          updated_at = now()
        WHERE id = ${settlementId}
      `;

      const [d] = await sql`SELECT dispatch_number FROM dispatches WHERE id = ${s.dispatch_id}`;
      await sql`
        INSERT INTO audit_logs (
          entity_type, entity_id, reference_code, action, actor_id, actor_name, actor_role,
          reason, previous_values, new_values, is_financial
        )
        VALUES (
          'freight_settlement', ${settlementId}, ${d?.dispatch_number || String(s.dispatch_id)},
          ${`Authorized settlement modification (Expected Margin: ₹${expected.toLocaleString("en-IN")})`},
          ${actor.id}, ${actor.full_name}, ${actor.role}, ${String(reason).trim()},
          ${JSON.stringify({ expected_margin: Number(s.expected_margin), collection_status: s.collection_status })}::jsonb,
          ${JSON.stringify({ expected_margin: expected, pending_balance: pending, collection_status: nextStatus })}::jsonb,
          true
        )
      `;
      return NextResponse.json({ ok: true });
    }

    // =======================================================================
    // 5. UPDATE DISPATCH RELEASE CHECKLIST & EXCEPTION GOVERNANCE
    // =======================================================================
    if (action === "update_checklist") {
      if (!canCreateOrEditDispatch(actor.role)) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
      }
      const { dispatchId, checks, approveException, exceptionReason } = body;
      if (approveException && !canApproveReleaseException(actor.role)) {
        return NextResponse.json(
          { error: "Only Administrator can approve exceptions" },
          { status: 403 }
        );
      }

      const [d] = await sql`SELECT * FROM dispatches WHERE id = ${dispatchId}`;
      if (!d) {
        return NextResponse.json({ error: "Dispatch not found" }, { status: 404 });
      }

      const merged = { ...d, ...(checks || {}) };
      const exceptionOk = Boolean(d.exception_approved || approveException);
      const collectionOrException = Boolean(
        d.chk_collection_settled || exceptionOk
      );
      const allReady = Boolean(
        merged.chk_vehicle_entered &&
          merged.chk_weight_confirmed &&
          merged.chk_freight_confirmed &&
          merged.chk_voucher_generated &&
          merged.chk_voucher_shared &&
          collectionOrException &&
          merged.chk_release_approved
      );
      const nextReleaseStatus = allReady ? "RELEASED" : "PENDING";

      await sql`
        UPDATE dispatches
        SET
          chk_vehicle_entered = ${Boolean(merged.chk_vehicle_entered)},
          chk_weight_confirmed = ${Boolean(merged.chk_weight_confirmed)},
          chk_freight_confirmed = ${Boolean(merged.chk_freight_confirmed)},
          chk_voucher_generated = ${Boolean(merged.chk_voucher_generated)},
          chk_voucher_shared = ${Boolean(merged.chk_voucher_shared)},
          chk_release_approved = ${Boolean(merged.chk_release_approved)},
          release_status = ${nextReleaseStatus},
          exception_approved = ${exceptionOk},
          exception_reason = ${approveException ? String(exceptionReason).trim() : d.exception_reason},
          exception_approved_by = ${approveException ? actor.id : d.exception_approved_by},
          exception_approved_by_name = ${approveException ? actor.full_name : d.exception_approved_by_name},
          exception_approved_at = ${approveException ? new Date().toISOString() : d.exception_approved_at},
          released_by = ${allReady ? actor.id : d.released_by},
          released_by_name = ${allReady ? actor.full_name : d.released_by_name},
          released_at = ${allReady ? new Date().toISOString() : d.released_at},
          status = CASE
            WHEN ${allReady} AND status IN ('draft', 'generated') THEN 'released'
            ELSE status
          END,
          updated_at = now()
        WHERE id = ${dispatchId}
      `;

      await sql`
        INSERT INTO audit_logs (
          entity_type, entity_id, reference_code, action, actor_id, actor_name, actor_role, reason, is_financial
        )
        VALUES (
          ${approveException ? "release_exception" : "dispatch"},
          ${dispatchId},
          ${d.dispatch_number},
          ${
            approveException
              ? `Administrator exception approved for ${d.dispatch_number} (Collection NOT marked completed)`
              : `Dispatch control checklist updated (${nextReleaseStatus})`
          },
          ${actor.id}, ${actor.full_name}, ${actor.role},
          ${exceptionReason ? String(exceptionReason).trim() : null},
          ${Boolean(approveException)}
        )
      `;
      return NextResponse.json({ ok: true });
    }

    // =======================================================================
    // 6. MASTER DATABASE UPSERT & TOGGLE
    // =======================================================================
    if (action === "upsert_master") {
      if (!canEditMasterData(actor.role)) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
      }
      const { kind, record } = body;
      const id = record.id || crypto.randomUUID();

      if (kind === "customers") {
        await sql`
          INSERT INTO customers (id, code, name, contact_person, phone, email, gstin, city, state, default_destination, billing_address, notes, updated_at)
          VALUES (${id}, ${record.code || ""}, ${record.name}, ${record.contact_person || ""}, ${record.phone || ""}, ${record.email || ""}, ${record.gstin || ""}, ${record.city || ""}, ${record.state || ""}, ${record.default_destination || ""}, ${record.billing_address || ""}, ${record.notes || ""}, now())
          ON CONFLICT (id) DO UPDATE SET
            name = EXCLUDED.name, contact_person = EXCLUDED.contact_person, phone = EXCLUDED.phone,
            email = EXCLUDED.email, gstin = EXCLUDED.gstin, city = EXCLUDED.city, state = EXCLUDED.state,
            default_destination = EXCLUDED.default_destination, billing_address = EXCLUDED.billing_address,
            notes = EXCLUDED.notes, updated_at = now()
        `;
      } else if (kind === "transport_agencies") {
        await sql`
          INSERT INTO transport_agencies (id, code, name, contact_person, phone, gstin, pan, city, state, bank_account_info, updated_at)
          VALUES (${id}, ${record.code || ""}, ${record.name}, ${record.contact_person || ""}, ${record.phone || ""}, ${record.gstin || ""}, ${record.pan || ""}, ${record.city || ""}, ${record.state || ""}, ${record.bank_account_info || ""}, now())
          ON CONFLICT (id) DO UPDATE SET
            name = EXCLUDED.name, contact_person = EXCLUDED.contact_person, phone = EXCLUDED.phone,
            gstin = EXCLUDED.gstin, pan = EXCLUDED.pan, city = EXCLUDED.city, state = EXCLUDED.state,
            bank_account_info = EXCLUDED.bank_account_info, updated_at = now()
        `;
      } else if (kind === "drivers") {
        await sql`
          INSERT INTO drivers (id, full_name, mobile, license_number, transport_agency_id, updated_at)
          VALUES (${id}, ${record.full_name}, ${record.mobile}, ${record.license_number || ""}, ${record.transport_agency_id || null}, now())
          ON CONFLICT (id) DO UPDATE SET
            full_name = EXCLUDED.full_name, mobile = EXCLUDED.mobile,
            license_number = EXCLUDED.license_number, transport_agency_id = EXCLUDED.transport_agency_id, updated_at = now()
        `;
      } else if (kind === "vehicles") {
        await sql`
          INSERT INTO vehicles (id, registration_number, capacity_label, capacity_mt, vehicle_type, transport_agency_id, default_driver_id, updated_at)
          VALUES (${id}, ${record.registration_number}, ${record.capacity_label || "19 MT"}, ${Number(record.capacity_mt || 19)}, ${record.vehicle_type || "Open Body Taurus"}, ${record.transport_agency_id || null}, ${record.default_driver_id || null}, now())
          ON CONFLICT (id) DO UPDATE SET
            registration_number = EXCLUDED.registration_number, capacity_label = EXCLUDED.capacity_label,
            capacity_mt = EXCLUDED.capacity_mt, vehicle_type = EXCLUDED.vehicle_type, updated_at = now()
        `;
      } else if (kind === "locations") {
        await sql`
          INSERT INTO locations (id, name, location_type, city, state, distance_km, standard_customer_rate, updated_at)
          VALUES (${id}, ${record.name}, ${record.location_type || "destination"}, ${record.city || ""}, ${record.state || ""}, ${record.distance_km ?? null}, ${record.standard_customer_rate ?? null}, now())
          ON CONFLICT (id) DO UPDATE SET
            name = EXCLUDED.name, location_type = EXCLUDED.location_type, city = EXCLUDED.city,
            state = EXCLUDED.state, distance_km = EXCLUDED.distance_km,
            standard_customer_rate = EXCLUDED.standard_customer_rate, updated_at = now()
        `;
      } else if (kind === "products") {
        await sql`
          INSERT INTO products (id, category, name, description, thickness_mm, standard_size, approx_sheet_weight_kg, updated_at)
          VALUES (${id}, ${record.category}, ${record.name}, ${record.description || record.name}, ${record.thickness_mm ?? null}, ${record.standard_size || "8x4 ft"}, ${record.approx_sheet_weight_kg ?? null}, now())
          ON CONFLICT (id) DO UPDATE SET
            category = EXCLUDED.category, name = EXCLUDED.name, description = EXCLUDED.description,
            thickness_mm = EXCLUDED.thickness_mm, approx_sheet_weight_kg = EXCLUDED.approx_sheet_weight_kg, updated_at = now()
        `;
      } else if (kind === "profiles") {
        if (actor.role !== "administrator") {
          return NextResponse.json({ error: "Admin required" }, { status: 403 });
        }
        await sql`
          INSERT INTO profiles (id, employee_code, full_name, email, phone, role, designation, updated_at)
          VALUES (${id}, ${record.employee_code || ""}, ${record.full_name}, ${record.email}, ${record.phone || ""}, ${record.role || "dispatch_operator"}, ${record.designation || ""}, now())
          ON CONFLICT (id) DO UPDATE SET
            full_name = EXCLUDED.full_name, email = EXCLUDED.email, phone = EXCLUDED.phone,
            role = EXCLUDED.role, designation = EXCLUDED.designation, updated_at = now()
        `;
      }

      return NextResponse.json({ ok: true });
    }

    if (action === "toggle_master") {
      if (!canEditMasterData(actor.role)) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
      }
      const { kind, id, isActive } = body;
      if (kind === "customers") {
        await sql`UPDATE customers SET is_active = ${Boolean(isActive)}, updated_at = now() WHERE id = ${id}`;
      } else if (kind === "transport_agencies") {
        await sql`UPDATE transport_agencies SET is_active = ${Boolean(isActive)}, updated_at = now() WHERE id = ${id}`;
      } else if (kind === "drivers") {
        await sql`UPDATE drivers SET is_active = ${Boolean(isActive)}, updated_at = now() WHERE id = ${id}`;
      } else if (kind === "vehicles") {
        await sql`UPDATE vehicles SET is_active = ${Boolean(isActive)}, updated_at = now() WHERE id = ${id}`;
      } else if (kind === "locations") {
        await sql`UPDATE locations SET is_active = ${Boolean(isActive)}, updated_at = now() WHERE id = ${id}`;
      } else if (kind === "products") {
        await sql`UPDATE products SET is_active = ${Boolean(isActive)}, updated_at = now() WHERE id = ${id}`;
      }
      return NextResponse.json({ ok: true });
    }

    if (action === "clear_all_data") {
      if (actor.role !== "administrator") {
        return NextResponse.json({ error: "Admin required" }, { status: 403 });
      }
      await sql`
        TRUNCATE TABLE
          audit_logs, collections, freight_settlements, vouchers, dispatch_items,
          dispatches, vehicles, drivers, transport_agencies, customers, locations, products
        RESTART IDENTITY CASCADE
      `;
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Database operation failed",
      },
      { status: 500 }
    );
  }
}
