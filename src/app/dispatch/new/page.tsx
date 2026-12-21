"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  History,
  Lock,
  Plus,
  Save,
  ShieldAlert,
  Sparkles,
  Trash2,
  Truck,
  WifiOff,
} from "lucide-react";
import { toast } from "sonner";
import { useFleet } from "@/context/fleet-context";
import {
  amountToIndianWords,
  calculateFreightMargin,
  canCreateOrEditDispatch,
  canManageCollections,
  canViewInternalFinancials,
  formatDisplayDate,
  formatINR,
  formatNumberIN,
  generateNextCode,
  getTodayISO,
} from "@/lib/format";
import {
  clearDispatchAutoDraft,
  createOrUpdateDispatch,
  getRouteRateHistory,
  loadDispatchAutoDraft,
  saveDispatchAutoDraft,
} from "@/lib/repository";
import { VoucherPreviewModal } from "@/components/vouchers/voucher-preview-modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type {
  DispatchItemInput,
  VehicleCapacityPreset,
  VoucherRecord,
} from "@/types/fleet";

const CAPACITY_PRESETS: VehicleCapacityPreset[] = [
  "10 MT",
  "19 MT",
  "25 MT",
  "30 MT",
  "36 MT",
  "Custom",
];

function parseCapacityMt(label: string): number {
  const m = label.match(/(\d+(\.\d+)?)/);
  return m ? parseFloat(m[1]) : 19;
}

function NewDispatchFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editId = searchParams.get("edit");
  const duplicateId = searchParams.get("duplicate");

  const {
    currentUser,
    isOffline,
    dispatches,
    settlements,
    customers,
    agencies,
    drivers,
    vehicles,
    locations,
    products,
    refreshData,
  } = useFleet();

  const canEdit = currentUser
    ? canCreateOrEditDispatch(currentUser.role)
    : false;
  const financeVisible = currentUser
    ? canViewInternalFinancials(currentUser.role)
    : false;
  const canAdjustSettlement = currentUser
    ? canManageCollections(currentUser.role)
    : false;

  // Auto-generated codes for new dispatch
  const nextDispatchCode = useMemo(
    () =>
      generateNextCode(
        "DSP",
        dispatches.map((d) => d.dispatch_number)
      ),
    [dispatches]
  );
  const nextVoucherCode = useMemo(
    () =>
      generateNextCode(
        "NP",
        dispatches.map((d) => d.voucher_number)
      ),
    [dispatches]
  );

  // Form state
  const [dispatchDate, setDispatchDate] = useState(getTodayISO());
  const [customerName, setCustomerName] = useState("");
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [sourcingCompany, setSourcingCompany] = useState("NEOM PANELS");
  const [loadingLocation, setLoadingLocation] = useState(
    "Neom Panels Warehouse, Kerala"
  );
  const [destination, setDestination] = useState("");
  const [transportAgencyName, setTransportAgencyName] = useState("");
  const [transportAgencyId, setTransportAgencyId] = useState<string | null>(
    null
  );

  const [vehicleNumber, setVehicleNumber] = useState("");
  const [vehicleId, setVehicleId] = useState<string | null>(null);
  const [capacityPreset, setCapacityPreset] =
    useState<VehicleCapacityPreset>("19 MT");
  const [customCapacityLabel, setCustomCapacityLabel] = useState("22 MT");
  const [driverName, setDriverName] = useState("");
  const [driverId, setDriverId] = useState<string | null>(null);
  const [driverMobile, setDriverMobile] = useState("");

  const [items, setItems] = useState<DispatchItemInput[]>([
    {
      product_category: "Commercial Plywood",
      material_description: "",
      sheets: 0,
      weight_mt: 0,
      remarks: "",
    },
  ]);
  const [remarks, setRemarks] = useState("");

  // Freight & Private Internal Margin state
  const [customerFreight, setCustomerFreight] = useState<string>("");
  const [actualTransportCost, setActualTransportCost] = useState<string>("");
  const [showAdjustment, setShowAdjustment] = useState(false);
  const [manualAdjustment, setManualAdjustment] = useState<string>("0");
  const [adjustmentReason, setAdjustmentReason] = useState("");
  const [changeNote, setChangeNote] = useState("");

  const [savedDraftBanner, setSavedDraftBanner] = useState<string | null>(null);
  const [lastAutoSaveTime, setLastAutoSaveTime] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [generatedVoucher, setGeneratedVoucher] =
    useState<VoucherRecord | null>(null);

  const editingDispatch = useMemo(
    () => (editId ? dispatches.find((d) => d.id === editId) : undefined),
    [dispatches, editId]
  );

  const duplicatingDispatch = useMemo(
    () =>
      duplicateId ? dispatches.find((d) => d.id === duplicateId) : undefined,
    [dispatches, duplicateId]
  );

  // Hydrate form for Edit, Duplicate, or Recoverable Auto-Draft
  useEffect(() => {
    const source = editingDispatch || duplicatingDispatch;
    if (source) {
      setDispatchDate(editingDispatch ? source.dispatch_date : getTodayISO());
      setCustomerName(source.customer_name);
      setCustomerId(source.customer_id || null);
      setSourcingCompany(source.sourcing_company || "NEOM PANELS");
      setLoadingLocation(source.loading_location);
      setDestination(source.destination);
      setTransportAgencyName(source.transport_agency_name || "");
      setTransportAgencyId(source.transport_agency_id || null);
      setVehicleNumber(source.vehicle_number);
      setVehicleId(source.vehicle_id || null);

      const presetMatch = CAPACITY_PRESETS.find(
        (p) => p === source.vehicle_capacity
      );
      if (presetMatch) {
        setCapacityPreset(presetMatch);
      } else {
        setCapacityPreset("Custom");
        setCustomCapacityLabel(source.vehicle_capacity);
      }

      setDriverName(source.driver_name);
      setDriverId(source.driver_id || null);
      setDriverMobile(source.driver_mobile);
      setItems(
        source.items.length > 0
          ? source.items.map((it) => ({
              product_id: it.product_id,
              product_category: it.product_category,
              material_description: it.material_description,
              sheets: it.sheets,
              weight_mt: it.weight_mt,
              remarks: it.remarks || "",
            }))
          : [
              {
                product_category: source.material_summary,
                material_description: source.material_summary,
                sheets: source.total_sheets,
                weight_mt: source.total_weight_mt,
                remarks: "",
              },
            ]
      );
      setRemarks(source.remarks || "");
      setCustomerFreight(String(source.customer_freight || 0));

      const matchedSettlement = settlements.find(
        (s) => s.dispatch_id === source.id
      );
      if (matchedSettlement) {
        setActualTransportCost(
          String(matchedSettlement.actual_transport_cost || 0)
        );
        setManualAdjustment(String(matchedSettlement.manual_adjustment || 0));
        if (matchedSettlement.manual_adjustment !== 0) {
          setShowAdjustment(true);
        }
      }
      return;
    }

    // Check for unsaved local auto-draft (Night-time data loss protection)
    const draft = loadDispatchAutoDraft();
    if (draft && draft.customer_name) {
      setSavedDraftBanner(draft.updatedAt || new Date().toISOString());
    }
  }, [duplicatingDispatch, editingDispatch, settlements]);

  const restoreAutoDraft = () => {
    const draft = loadDispatchAutoDraft();
    if (!draft) return;
    if (draft.dispatch_date) setDispatchDate(draft.dispatch_date);
    if (draft.customer_name) setCustomerName(draft.customer_name);
    if (draft.sourcing_company) setSourcingCompany(draft.sourcing_company);
    if (draft.loading_location) setLoadingLocation(draft.loading_location);
    if (draft.destination) setDestination(draft.destination);
    if (draft.transport_agency_name)
      setTransportAgencyName(draft.transport_agency_name);
    if (draft.vehicle_number) setVehicleNumber(draft.vehicle_number);
    if (draft.driver_name) setDriverName(draft.driver_name);
    if (draft.driver_mobile) setDriverMobile(draft.driver_mobile);
    if (draft.items && draft.items.length > 0) setItems(draft.items);
    if (draft.remarks !== undefined) setRemarks(draft.remarks);
    if (draft.customer_freight !== undefined)
      setCustomerFreight(String(draft.customer_freight));
    if (draft.actual_transport_cost !== undefined)
      setActualTransportCost(String(draft.actual_transport_cost));
    setSavedDraftBanner(null);
    toast.success("Restored unsaved dispatch draft.");
  };

  const effectiveCapacityLabel =
    capacityPreset === "Custom"
      ? customCapacityLabel.trim() || "Custom"
      : capacityPreset;
  const effectiveCapacityMt = parseCapacityMt(effectiveCapacityLabel);

  // Automatic continuous local draft persistence on edits
  useEffect(() => {
    if (editingDispatch) return;
    if (!customerName && !vehicleNumber && !destination) return;

    const timer = setTimeout(() => {
      saveDispatchAutoDraft({
        dispatch_date: dispatchDate,
        customer_name: customerName,
        sourcing_company: sourcingCompany,
        loading_location: loadingLocation,
        destination,
        transport_agency_name: transportAgencyName,
        vehicle_number: vehicleNumber,
        vehicle_capacity: effectiveCapacityLabel,
        vehicle_capacity_mt: effectiveCapacityMt,
        driver_name: driverName,
        driver_mobile: driverMobile,
        items,
        remarks,
        customer_freight: Number(customerFreight) || 0,
        actual_transport_cost: Number(actualTransportCost) || 0,
      });
      setLastAutoSaveTime(
        new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        })
      );
    }, 500);

    return () => clearTimeout(timer);
  }, [
    actualTransportCost,
    customerFreight,
    customerName,
    destination,
    dispatchDate,
    driverMobile,
    driverName,
    editingDispatch,
    effectiveCapacityLabel,
    effectiveCapacityMt,
    items,
    loadingLocation,
    remarks,
    sourcingCompany,
    transportAgencyName,
    vehicleNumber,
  ]);

  // Quick selection handlers to minimize typing on Android smartphones
  const handleSelectCustomer = (nameVal: string) => {
    setCustomerName(nameVal);
    const matched = customers.find(
      (c) => c.name.toLowerCase() === nameVal.trim().toLowerCase()
    );
    if (matched) {
      setCustomerId(matched.id);
      if (matched.default_destination && !destination) {
        setDestination(matched.default_destination);
      }
    } else {
      setCustomerId(null);
    }
  };

  const handleSelectVehicle = (regVal: string) => {
    setVehicleNumber(regVal);
    const matched = vehicles.find(
      (v) =>
        v.registration_number.replace(/[^A-Z0-9]/gi, "").toLowerCase() ===
        regVal.replace(/[^A-Z0-9]/gi, "").toLowerCase()
    );
    if (matched) {
      setVehicleId(matched.id);
      const preset = CAPACITY_PRESETS.find((p) => p === matched.capacity_label);
      if (preset) {
        setCapacityPreset(preset);
      } else {
        setCapacityPreset("Custom");
        setCustomCapacityLabel(matched.capacity_label);
      }
      if (matched.transport_agency_id) {
        const ag = agencies.find((a) => a.id === matched.transport_agency_id);
        if (ag) {
          setTransportAgencyId(ag.id);
          setTransportAgencyName(ag.name);
        }
      }
      if (matched.default_driver_id) {
        const drv = drivers.find((d) => d.id === matched.default_driver_id);
        if (drv) {
          setDriverId(drv.id);
          setDriverName(drv.full_name);
          setDriverMobile(drv.mobile);
        }
      }
    } else {
      setVehicleId(null);
    }
  };

  const handleSelectDriver = (drvName: string) => {
    setDriverName(drvName);
    const matched = drivers.find(
      (d) => d.full_name.toLowerCase() === drvName.trim().toLowerCase()
    );
    if (matched) {
      setDriverId(matched.id);
      setDriverMobile(matched.mobile);
    } else {
      setDriverId(null);
    }
  };

  const updateItem = (
    index: number,
    patch: Partial<DispatchItemInput>
  ) => {
    setItems((prev) =>
      prev.map((it, idx) => (idx === index ? { ...it, ...patch } : it))
    );
  };

  const addItemRow = () => {
    setItems((prev) => [
      ...prev,
      {
        product_category: "",
        material_description: "",
        sheets: 0,
        weight_mt: 0,
        remarks: "",
      },
    ]);
  };

  const removeItemRow = (index: number) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((_, idx) => idx !== index));
  };

  // Totals & Live Freight Margin Formula: Customer Freight - Actual Transport Cost (+ Manual Adj)
  const totalSheets = useMemo(
    () => items.reduce((acc, it) => acc + (Number(it.sheets) || 0), 0),
    [items]
  );
  const totalWeightMt = useMemo(
    () =>
      Math.round(
        items.reduce((acc, it) => acc + (Number(it.weight_mt) || 0), 0) * 1000
      ) / 1000,
    [items]
  );

  const numericCustomerFreight = Number(customerFreight) || 0;
  const numericActualCost = Number(actualTransportCost) || 0;
  const numericAdjustment = showAdjustment ? Number(manualAdjustment) || 0 : 0;
  const calculatedMargin = calculateFreightMargin(
    numericCustomerFreight,
    numericActualCost,
    numericAdjustment
  );

  // Route-wise previous rate lookup
  const routeRates = useMemo(() => {
    if (!currentUser || !destination.trim()) return [];
    return getRouteRateHistory({
      dispatches,
      settlements,
      actor: currentUser,
      destination: destination.trim(),
    }).slice(0, 3);
  }, [currentUser, destination, dispatches, settlements]);

  if (!canEdit) {
    return (
      <Card className="max-w-xl mx-auto mt-8">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Lock className="h-5 w-5 text-[#C89B3C]" />
            Dispatch Entry Restricted
          </CardTitle>
          <CardDescription>
            Your active role ({currentUser?.role}) does not have permission to
            create or edit truck dispatches. Switch to{" "}
            <strong>Administrator</strong> or <strong>Dispatch Operator</strong>.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const handleSave = async (generateVoucherNow: boolean) => {
    if (!currentUser) return;
    if (!customerName.trim()) {
      toast.error("Please enter or select a customer name.");
      return;
    }
    if (!loadingLocation.trim() || !destination.trim()) {
      toast.error("Please enter both loading location and destination.");
      return;
    }
    if (!vehicleNumber.trim()) {
      toast.error("Please enter the truck registration number.");
      return;
    }
    if (!driverName.trim() || !driverMobile.trim()) {
      toast.error("Please enter driver name and mobile number.");
      return;
    }
    if (numericCustomerFreight <= 0) {
      toast.error("Please enter a valid Customer Freight amount.");
      return;
    }
    if (showAdjustment && numericAdjustment !== 0 && !adjustmentReason.trim()) {
      toast.error(
        "A mandatory authorization reason is required for manual freight adjustments."
      );
      return;
    }

    setSubmitting(true);
    try {
      const result = await createOrUpdateDispatch(
        {
          id: editingDispatch?.id,
          dispatch_number: editingDispatch?.dispatch_number,
          voucher_number: editingDispatch?.voucher_number,
          dispatch_date: dispatchDate,
          status: generateVoucherNow ? "generated" : "draft",
          customer_id: customerId,
          customer_name: customerName,
          sourcing_company: sourcingCompany,
          loading_location: loadingLocation,
          destination,
          transport_agency_id: transportAgencyId,
          transport_agency_name: transportAgencyName,
          vehicle_id: vehicleId,
          vehicle_number: vehicleNumber,
          vehicle_capacity: effectiveCapacityLabel,
          vehicle_capacity_mt: effectiveCapacityMt,
          driver_id: driverId,
          driver_name: driverName,
          driver_mobile: driverMobile,
          items,
          remarks,
          customer_freight: numericCustomerFreight,
          actual_transport_cost: numericActualCost,
          manual_adjustment: numericAdjustment,
          adjustment_reason: adjustmentReason.trim() || undefined,
          generate_voucher_now: generateVoucherNow,
          change_note: changeNote.trim() || undefined,
        },
        currentUser
      );

      await refreshData();

      if (result.queuedOffline) {
        toast.warning(
          "Saved to Offline Sync Queue! Will automatically sync to database when internet returns."
        );
        router.push("/");
        return;
      }

      if (generateVoucherNow && result.voucher) {
        toast.success(
          `Dispatch saved & Voucher ${result.voucher.voucher_number} (v${result.voucher.version}) generated!`
        );
        setGeneratedVoucher(result.voucher);
      } else {
        toast.success(
          `Dispatch ${result.dispatch?.dispatch_number} saved as draft.`
        );
        router.push("/vouchers");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save dispatch");
    } finally {
      setSubmitting(false);
    }
  };

  const loadingLocations = locations.filter(
    (l) => l.location_type === "loading" || l.location_type === "both"
  );
  const destinationLocations = locations.filter(
    (l) => l.location_type === "destination" || l.location_type === "both"
  );
  const uniqueCategories = Array.from(
    new Set([
      "Commercial Plywood",
      "Marine Plywood",
      "Film Faced Shuttering Ply",
      "MDF & HDHMR",
      "Blockboard & Flush Doors",
      ...products.map((p) => p.category),
    ])
  );

  return (
    <div className="space-y-5 max-w-4xl mx-auto">
      {/* Header Banner */}
      <div className="rounded-2xl bg-[#0B1D3A] text-white p-5 border-b-4 border-[#C89B3C] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-widest text-[#E3BC63]">
              {editingDispatch
                ? "EDIT EXISTING DISPATCH"
                : duplicatingDispatch
                ? `DUPLICATING ${duplicatingDispatch.voucher_number} AS NEW DRAFT`
                : "INTERSTATE TRUCK BOOKING"}
            </span>
            {lastAutoSaveTime && (
              <Badge className="bg-white/15 text-emerald-300 text-[10px]">
                Auto-saved {lastAutoSaveTime}
              </Badge>
            )}
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold mt-0.5">
            {editingDispatch
              ? `Edit ${editingDispatch.voucher_number}`
              : "New Truck Dispatch & Lorry Hire Voucher"}
          </h1>
        </div>

        <div className="flex items-center gap-3 bg-white/10 rounded-xl px-3.5 py-2 border border-white/15">
          <div>
            <span className="text-[10px] uppercase text-slate-300 block">
              Dispatch ID
            </span>
            <span className="text-xs font-bold text-white">
              {editingDispatch?.dispatch_number || nextDispatchCode}
            </span>
          </div>
          <div className="h-7 w-px bg-white/20" />
          <div>
            <span className="text-[10px] uppercase text-[#E3BC63] block">
              Voucher No.
            </span>
            <span className="text-sm font-black text-[#E3BC63]">
              {editingDispatch?.voucher_number || nextVoucherCode}
            </span>
          </div>
        </div>
      </div>

      {/* Offline Mode Warning */}
      {isOffline && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 flex items-start gap-3 text-xs text-amber-900">
          <WifiOff className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">
              Offline Night-Yard Mode Active — Zero Data Loss Protection
            </p>
            <p className="mt-0.5">
              Every field is saved locally as you type. Submitting this form will
              store the dispatch in the offline queue and sync automatically when
              connectivity returns.
            </p>
          </div>
        </div>
      )}

      {/* Restore Unsaved Auto-Draft Banner */}
      {savedDraftBanner && !editingDispatch && !duplicatingDispatch && (
        <div className="rounded-2xl border border-[#C89B3C] bg-amber-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-slate-800">
            <Sparkles className="h-4 w-4 text-[#9A7120] shrink-0" />
            <span>
              Found an unsaved local dispatch draft from{" "}
              <strong>
                {new Date(savedDraftBanner).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </strong>
              . Restore it?
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="gold" onClick={restoreAutoDraft}>
              Restore Draft
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                clearDispatchAutoDraft();
                setSavedDraftBanner(null);
              }}
            >
              Discard
            </Button>
          </div>
        </div>
      )}

      {/* ===================================================================
          SECTION A: BOOKING DETAILS
      =================================================================== */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle>A. Booking & Route Details</CardTitle>
          <CardDescription>
            Select from saved master entries or type directly for fast mobile
            booking.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="dispatchDate">Dispatch Date</Label>
            <Input
              id="dispatchDate"
              type="date"
              value={dispatchDate}
              onChange={(e) => setDispatchDate(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sourcingCompany">Sourcing Company</Label>
            <Input
              id="sourcingCompany"
              value={sourcingCompany}
              onChange={(e) => setSourcingCompany(e.target.value)}
              placeholder="NEOM PANELS"
            />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="customerName">Customer Name *</Label>
            <Input
              id="customerName"
              list="neom-customers-list"
              value={customerName}
              onChange={(e) => handleSelectCustomer(e.target.value)}
              placeholder="Select or type customer (e.g. ABC Packaging)"
            />
            <datalist id="neom-customers-list">
              {customers
                .filter((c) => c.is_active)
                .map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.city}, {c.state}
                  </option>
                ))}
            </datalist>
            {/* Quick customer chips for 1-tap mobile entry */}
            <div className="flex flex-wrap gap-1.5 pt-1">
              {customers.slice(0, 4).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleSelectCustomer(c.name)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold border transition cursor-pointer ${
                    customerName === c.name
                      ? "bg-[#0B1D3A] text-white border-[#0B1D3A]"
                      : "bg-slate-100 text-slate-700 border-slate-200 hover:border-[#C89B3C]"
                  }`}
                >
                  {c.name}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="loadingLocation">Loading Location *</Label>
            <Input
              id="loadingLocation"
              list="neom-loading-list"
              value={loadingLocation}
              onChange={(e) => setLoadingLocation(e.target.value)}
              placeholder="Neom Panels Warehouse, Kerala"
            />
            <datalist id="neom-loading-list">
              {loadingLocations.map((loc) => (
                <option key={loc.id} value={loc.name} />
              ))}
            </datalist>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="destination">Destination (City, State) *</Label>
            <Input
              id="destination"
              list="neom-destination-list"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              placeholder="e.g. Hyderabad, Telangana"
            />
            <datalist id="neom-destination-list">
              {destinationLocations.map((loc) => (
                <option key={loc.id} value={loc.name} />
              ))}
            </datalist>
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="transportAgency">Transport Agency</Label>
            <Input
              id="transportAgency"
              list="neom-agencies-list"
              value={transportAgencyName}
              onChange={(e) => {
                setTransportAgencyName(e.target.value);
                const found = agencies.find(
                  (a) =>
                    a.name.toLowerCase() === e.target.value.trim().toLowerCase()
                );
                setTransportAgencyId(found ? found.id : null);
              }}
              placeholder="Select or type transport agency"
            />
            <datalist id="neom-agencies-list">
              {agencies.map((a) => (
                <option key={a.id} value={a.name} />
              ))}
            </datalist>
          </div>

          {/* Route-Wise Previous Rate Lookup */}
          {routeRates.length > 0 && (
            <div className="sm:col-span-2 rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
              <p className="text-xs font-bold text-[#0B1D3A] flex items-center gap-1.5">
                <History className="h-3.5 w-3.5 text-[#C89B3C]" />
                Previous Freight Rates for &ldquo;{destination}&rdquo; (Tap to
                apply)
              </p>
              <div className="flex flex-wrap gap-2">
                {routeRates.map((r) => (
                  <button
                    key={r.dispatch_id}
                    type="button"
                    onClick={() => {
                      setCustomerFreight(String(r.customer_freight));
                      if (
                        r.actual_transport_cost !== null &&
                        r.actual_transport_cost !== undefined
                      ) {
                        setActualTransportCost(String(r.actual_transport_cost));
                      }
                      toast.info(
                        `Applied previous rate from ${r.voucher_number}`
                      );
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-left text-xs hover:border-[#C89B3C] cursor-pointer"
                  >
                    <span className="font-bold text-[#0B1D3A]">
                      {formatINR(r.customer_freight)}
                    </span>{" "}
                    <span className="text-slate-500">
                      ({r.vehicle_capacity} • {formatDisplayDate(r.dispatch_date)})
                    </span>
                    {financeVisible && r.actual_transport_cost !== null && (
                      <span className="block text-[10px] text-emerald-700 font-semibold">
                        Cost: {formatINR(r.actual_transport_cost)} | Margin:{" "}
                        {formatINR(r.expected_margin)}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ===================================================================
          SECTION B: VEHICLE & DRIVER DETAILS
      =================================================================== */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2">
            <Truck className="h-4 w-4 text-[#C89B3C]" />
            B. Vehicle & Driver Details
          </CardTitle>
          <CardDescription>
            Selecting a registered truck automatically fills capacity, agency,
            and regular driver.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="vehicleNumber">
                Vehicle Registration Number *
              </Label>
              <Input
                id="vehicleNumber"
                list="neom-vehicles-list"
                value={vehicleNumber}
                onChange={(e) =>
                  handleSelectVehicle(e.target.value.toUpperCase())
                }
                placeholder="KL-07-AB-1234"
                className="font-bold uppercase tracking-wider"
              />
              <datalist id="neom-vehicles-list">
                {vehicles.map((v) => (
                  <option key={v.id} value={v.registration_number}>
                    {v.capacity_label} — {v.vehicle_type}
                  </option>
                ))}
              </datalist>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {vehicles.slice(0, 4).map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => handleSelectVehicle(v.registration_number)}
                    className="rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[11px] font-bold text-[#0B1D3A] hover:border-[#C89B3C] cursor-pointer"
                  >
                    {v.registration_number}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Vehicle Capacity *</Label>
              <div className="grid grid-cols-3 gap-2">
                {CAPACITY_PRESETS.map((cap) => (
                  <button
                    key={cap}
                    type="button"
                    onClick={() => setCapacityPreset(cap)}
                    className={`h-10 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      capacityPreset === cap
                        ? "bg-[#0B1D3A] text-white border-[#0B1D3A]"
                        : "bg-white text-slate-700 border-slate-300 hover:border-[#C89B3C]"
                    }`}
                  >
                    {cap}
                  </button>
                ))}
              </div>
              {capacityPreset === "Custom" && (
                <Input
                  value={customCapacityLabel}
                  onChange={(e) => setCustomCapacityLabel(e.target.value)}
                  placeholder="Enter custom capacity (e.g. 22 MT)"
                  className="mt-2"
                />
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="driverName">Driver Name *</Label>
              <Input
                id="driverName"
                list="neom-drivers-list"
                value={driverName}
                onChange={(e) => handleSelectDriver(e.target.value)}
                placeholder="e.g. Rajesh Kumar"
              />
              <datalist id="neom-drivers-list">
                {drivers.map((d) => (
                  <option key={d.id} value={d.full_name}>
                    {d.mobile}
                  </option>
                ))}
              </datalist>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="driverMobile">Driver Mobile Number *</Label>
              <Input
                id="driverMobile"
                type="tel"
                inputMode="tel"
                value={driverMobile}
                onChange={(e) => setDriverMobile(e.target.value)}
                placeholder="10-digit mobile (e.g. 9876543210)"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ===================================================================
          SECTION C: MATERIAL DETAILS (Multi-Product Lines)
      =================================================================== */}
      <Card>
        <CardHeader className="pb-3 flex flex-row items-center justify-between">
          <div>
            <CardTitle>C. Material & Panel Load Particulars</CardTitle>
            <CardDescription>
              Add one or multiple engineered wood panel products loaded on this
              truck.
            </CardDescription>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={addItemRow}>
            <Plus className="h-4 w-4" />
            Add Product
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {items.map((item, index) => (
            <div
              key={index}
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase text-[#0B1D3A]">
                  Product Entry #{index + 1}
                </span>
                {items.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeItemRow(index)}
                    className="text-xs font-semibold text-red-600 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-4 space-y-1">
                  <Label>Product Category</Label>
                  <Input
                    list="neom-categories-list"
                    value={item.product_category}
                    onChange={(e) => {
                      const cat = e.target.value;
                      const prod = products.find(
                        (p) => p.category.toLowerCase() === cat.toLowerCase()
                      );
                      updateItem(index, {
                        product_category: cat,
                        material_description:
                          item.material_description || prod?.name || cat,
                      });
                    }}
                    placeholder="Commercial Plywood"
                  />
                </div>

                <div className="sm:col-span-4 space-y-1">
                  <Label>Material Description</Label>
                  <Input
                    list="neom-products-list"
                    value={item.material_description}
                    onChange={(e) =>
                      updateItem(index, { material_description: e.target.value })
                    }
                    placeholder="Commercial Plywood 12mm (8x4)"
                  />
                </div>

                <div className="sm:col-span-2 space-y-1">
                  <Label>Total Sheets</Label>
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    placeholder="e.g. 1200"
                    value={item.sheets === 0 ? "" : item.sheets}
                    onChange={(e) =>
                      updateItem(index, {
                        sheets: Math.max(0, parseInt(e.target.value || "0", 10)),
                      })
                    }
                  />
                </div>

                <div className="sm:col-span-2 space-y-1">
                  <Label>Weight (MT)</Label>
                  <Input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min={0}
                    placeholder="e.g. 19"
                    value={item.weight_mt === 0 ? "" : item.weight_mt}
                    onChange={(e) =>
                      updateItem(index, {
                        weight_mt: Math.max(
                          0,
                          parseFloat(e.target.value || "0")
                        ),
                      })
                    }
                  />
                </div>

                <div className="sm:col-span-12 space-y-1">
                  <Label>Line Packing / Bundle Remarks (Optional)</Label>
                  <Input
                    value={item.remarks || ""}
                    onChange={(e) =>
                      updateItem(index, { remarks: e.target.value })
                    }
                    placeholder="e.g. 20 strapped bundles, protective edge corners"
                  />
                </div>
              </div>
            </div>
          ))}

          <datalist id="neom-categories-list">
            {uniqueCategories.map((cat) => (
              <option key={cat} value={cat} />
            ))}
          </datalist>
          <datalist id="neom-products-list">
            {products.map((p) => (
              <option key={p.id} value={p.name}>
                {p.category}
              </option>
            ))}
          </datalist>

          {/* Aggregated Cargo Bar */}
          <div className="rounded-xl bg-[#0B1D3A] text-white p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-5">
              <div>
                <span className="text-[10px] uppercase text-slate-300 block">
                  Total Sheets
                </span>
                <span className="text-base font-black">
                  {formatNumberIN(totalSheets)} Sheets
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase text-slate-300 block">
                  Total Loaded Weight
                </span>
                <span className="text-base font-black text-[#E3BC63]">
                  {totalWeightMt} MT
                </span>
              </div>
            </div>
            <div className="text-xs text-slate-300">
              Vehicle Capacity: <strong>{effectiveCapacityLabel}</strong>
              {totalWeightMt > effectiveCapacityMt * 1.05 && (
                <span className="ml-2 text-amber-300 font-bold">
                  (Above rated capacity)
                </span>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="dispatchRemarks">
              Additional Dispatch / Transit Remarks
            </Label>
            <Input
              id="dispatchRemarks"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Tarpaulin verification, weighbridge slip #, checkpost instructions..."
            />
          </div>
        </CardContent>
      </Card>

      {/* ===================================================================
          SECTION D: FREIGHT CALCULATION (Customer vs Private Internal Margin)
      =================================================================== */}
      <Card className="border-2 border-[#0B1D3A]/20">
        <CardHeader className="pb-3">
          <CardTitle>D. Lorry Hire Freight & Private Margin Calculation</CardTitle>
          <CardDescription>
            Customer Freight prints on the official Lorry Hire Voucher. Internal
            Transport Cost and Freight Margin are strictly confidential and
            never appear on customer documents.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* 1. Customer-Facing Freight */}
          <div className="rounded-xl border border-slate-300 bg-white p-4 space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="customerFreight" className="text-[#0B1D3A] font-bold">
                1. Customer Freight (INR — Printed on Lorry Hire Voucher) *
              </Label>
              <Badge variant="default">Customer-Facing</Badge>
            </div>
            <Input
              id="customerFreight"
              type="number"
              inputMode="numeric"
              min={0}
              value={customerFreight}
              onChange={(e) => setCustomerFreight(e.target.value)}
              className="text-lg font-extrabold text-[#0B1D3A] h-13"
              placeholder="50000"
            />
            <p className="text-xs text-slate-600">
              In Words:{" "}
              <strong className="text-[#0B1D3A]">
                {amountToIndianWords(numericCustomerFreight)}
              </strong>
            </p>
          </div>

          {/* 2 & 3. Strictly Private Internal Transport Cost & Margin */}
          <div className="rounded-2xl border-2 border-[#C89B3C]/60 bg-amber-50/40 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-[#9A7120]" />
                <span className="text-xs font-extrabold uppercase tracking-wider text-[#0B1D3A]">
                  Private Internal Financial Section
                </span>
              </div>
              <Badge variant="gold">Never Printed on Customer Voucher</Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="actualTransportCost">
                  2. Actual Transport Cost (Payable to Agency/Driver)
                </Label>
                <Input
                  id="actualTransportCost"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={actualTransportCost}
                  onChange={(e) => setActualTransportCost(e.target.value)}
                  className="font-bold h-12"
                  placeholder="48000"
                />
              </div>

              {financeVisible ? (
                <div className="space-y-1.5">
                  <Label>3. Calculated Freight Margin (Auto)</Label>
                  <div
                    className={`h-12 rounded-xl px-4 flex items-center justify-between font-black text-lg border ${
                      calculatedMargin >= 0
                        ? "bg-[#0B1D3A] text-[#E3BC63] border-[#0B1D3A]"
                        : "bg-red-50 text-red-700 border-red-300"
                    }`}
                  >
                    <span>{formatINR(calculatedMargin)}</span>
                    <span className="text-[11px] font-normal text-slate-300">
                      {formatINR(numericCustomerFreight)} −{" "}
                      {formatINR(numericActualCost)}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl bg-white/80 border border-slate-200 p-3 flex items-center gap-2 text-xs text-slate-600">
                  <Lock className="h-4 w-4 text-slate-400 shrink-0" />
                  Freight Margin summary is visible only to Administrator &
                  Accounts roles.
                </div>
              )}
            </div>

            {/* Authorized Manual Adjustment Option */}
            {canAdjustSettlement && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowAdjustment((s) => !s)}
                  className="text-xs font-bold text-[#0B1D3A] underline cursor-pointer"
                >
                  {showAdjustment
                    ? "Hide Authorized Manual Margin Adjustment"
                    : "+ Add Authorized Manual Margin Adjustment (Logged to Audit Trail)"}
                </button>

                {showAdjustment && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3 p-3 rounded-xl bg-white border border-slate-200">
                    <div className="space-y-1">
                      <Label htmlFor="manualAdj">
                        Manual Adjustment (INR, + or -)
                      </Label>
                      <Input
                        id="manualAdj"
                        type="number"
                        inputMode="numeric"
                        value={manualAdjustment}
                        onChange={(e) => setManualAdjustment(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="adjReason">
                        Mandatory Authorization Reason *
                      </Label>
                      <Input
                        id="adjReason"
                        value={adjustmentReason}
                        onChange={(e) => setAdjustmentReason(e.target.value)}
                        placeholder="e.g. Halting / unloading rebate approved"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="flex items-start gap-2 text-[11px] text-slate-600 bg-white/80 rounded-xl p-2.5 border border-slate-200/80">
              <AlertCircle className="h-4 w-4 text-[#C89B3C] shrink-0 mt-0.5" />
              <span>
                Expected margin is recorded with status{" "}
                <strong>Pending Collection (₹0 collected)</strong>. Actual cash
                or bank settlements are recorded separately in{" "}
                <strong>Collections</strong> and are never auto-marked collected.
              </span>
            </div>
          </div>

          {editingDispatch && (
            <div className="space-y-1.5">
              <Label htmlFor="changeNote">
                Voucher Revision Note (Preserves previous issued voucher in
                version history)
              </Label>
              <Input
                id="changeNote"
                value={changeNote}
                onChange={(e) => setChangeNote(e.target.value)}
                placeholder="Reason for updating issued dispatch/voucher..."
              />
            </div>
          )}
        </CardContent>
      </Card>

      {/* Large Mobile-Friendly Action Buttons */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
        <Button
          type="button"
          variant="outline"
          size="xl"
          disabled={submitting}
          onClick={() => handleSave(false)}
        >
          <Save className="h-5 w-5" />
          Save as Draft
        </Button>

        <Button
          type="button"
          variant="gold"
          size="xl"
          disabled={submitting}
          onClick={() => handleSave(true)}
        >
          <FileText className="h-5 w-5" />
          {editingDispatch
            ? "Update & Issue New Voucher Version"
            : "Save & Generate Lorry Hire Voucher PDF"}
        </Button>
      </div>

      {/* Immediate Voucher Preview & Print / WhatsApp Share Modal */}
      <VoucherPreviewModal
        voucher={generatedVoucher}
        open={Boolean(generatedVoucher)}
        onOpenChange={(open) => {
          if (!open) {
            setGeneratedVoucher(null);
            router.push("/vouchers");
          }
        }}
      />
    </div>
  );
}

export default function NewDispatchPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm text-slate-500">
          Loading dispatch form...
        </div>
      }
    >
      <NewDispatchFormContent />
    </Suspense>
  );
}
