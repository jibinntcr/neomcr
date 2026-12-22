"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  FileText,
  History,
  Lock,
  MapPin,
  Package,
  Plus,
  Save,
  ShieldAlert,
  Sparkles,
  Trash2,
  Truck,
  Wallet,
  WifiOff,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useFleet } from "@/context/fleet-context";
import {
  amountToIndianWords,
  canCreateOrEditDispatch,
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

/* ---------------------------------------------------------------------------
   Presentational helpers (UI only — no business logic)
--------------------------------------------------------------------------- */
function Field({
  label,
  htmlFor,
  required,
  hint,
  className,
  children,
}: {
  label: string;
  htmlFor?: string;
  required?: boolean;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("flex flex-col gap-1.5 min-w-0", className)}>
      <Label htmlFor={htmlFor}>
        {label}
        {required && <span className="text-[#C89B3C] ml-0.5">*</span>}
      </Label>
      {children}
      {hint && <p className="text-[11px] leading-4 text-slate-500">{hint}</p>}
    </div>
  );
}

function SectionHeader({
  step,
  icon: Icon,
  title,
  description,
  action,
}: {
  step: string;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-4 border-b border-slate-100 bg-gradient-to-b from-slate-50/70 to-white">
      <div className="flex items-start gap-3 min-w-0">
        <div className="relative h-11 w-11 shrink-0 rounded-xl bg-[#0B1D3A] text-[#E3BC63] flex items-center justify-center shadow-sm">
          <Icon className="h-5 w-5" />
          <span className="absolute -top-1.5 -right-1.5 h-5 w-5 rounded-full bg-[#C89B3C] text-[#0B1D3A] text-[10px] font-black flex items-center justify-center ring-2 ring-white">
            {step}
          </span>
        </div>
        <div className="min-w-0">
          <h2 className="text-base font-extrabold text-[#0B1D3A] leading-tight">
            {title}
          </h2>
          <p className="text-xs text-slate-500 mt-1 leading-snug">
            {description}
          </p>
        </div>
      </div>
      {action}
    </div>
  );
}

function QuickChip({
  active,
  onClick,
  children,
}: {
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-full px-3 py-1 text-[11px] font-semibold border transition cursor-pointer",
        active
          ? "bg-[#0B1D3A] text-white border-[#0B1D3A] shadow-sm"
          : "bg-white text-slate-700 border-slate-200 hover:border-[#C89B3C] hover:text-[#0B1D3A]"
      )}
    >
      {children}
    </button>
  );
}

function MoneyInput({
  id,
  value,
  onChange,
  placeholder,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-base font-bold text-[#9A7120]">
        ₹
      </span>
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={0}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="pl-9 font-bold text-base"
        placeholder={placeholder}
      />
    </div>
  );
}

function SummaryRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="text-xs leading-relaxed">
      <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-0.5">
        {label}
      </span>
      <div className="text-[13px]">{children}</div>
    </div>
  );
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
        "LF",
        dispatches.map((d) => d.voucher_number)
      ),
    [dispatches]
  );

  // Form state
  const [dispatchDate, setDispatchDate] = useState(getTodayISO());
  const [customerName, setCustomerName] = useState("");
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [sourcingCompany, setSourcingCompany] = useState("LORRYFLEET LOGISTICS");
  const [loadingLocation, setLoadingLocation] = useState(
    "Main Panels Warehouse, Kerala"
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

  // Freight & Private Internal Margin state (Customer Freight = Actual Transport Cost + Freight Margin)
  const [actualTransportCost, setActualTransportCost] = useState<string>("");
  const [freightMargin, setFreightMargin] = useState<string>("");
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
      setSourcingCompany(source.sourcing_company || "LORRYFLEET LOGISTICS");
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

      const matchedSettlement = settlements.find(
        (s) => s.dispatch_id === source.id
      );
      if (matchedSettlement) {
        setActualTransportCost(
          String(matchedSettlement.actual_transport_cost || 0)
        );
        setFreightMargin(String(matchedSettlement.expected_margin || 0));
      } else {
        setActualTransportCost(String(source.customer_freight || 0));
        setFreightMargin("0");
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
    const restoredActual = Number(draft.actual_transport_cost) || 0;
    const restoredCustomer =
      draft.customer_freight !== undefined
        ? Number(draft.customer_freight) || 0
        : restoredActual;
    const restoredMargin = Math.max(restoredCustomer - restoredActual, 0);
    setActualTransportCost(restoredActual > 0 ? String(restoredActual) : "");
    setFreightMargin(restoredMargin > 0 ? String(restoredMargin) : "");
    setSavedDraftBanner(null);
    toast.success("Restored unsaved dispatch draft.");
  };

  const effectiveCapacityLabel =
    capacityPreset === "Custom"
      ? customCapacityLabel.trim() || "Custom"
      : capacityPreset;
  const effectiveCapacityMt = parseCapacityMt(effectiveCapacityLabel);

  const numericActualCost = Number(actualTransportCost) || 0;
  const numericFreightMargin = Number(freightMargin) || 0;
  const numericCustomerFreight =
    Math.round((numericActualCost + numericFreightMargin) * 100) / 100;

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
        customer_freight: numericCustomerFreight,
        actual_transport_cost: numericActualCost,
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
    numericActualCost,
    numericCustomerFreight,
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

  // Totals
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
      toast.error(
        "Please enter Actual Transport Cost (and Freight Margin) so Customer Freight is greater than zero."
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
          manual_adjustment: 0,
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

  const capacityPct =
    effectiveCapacityMt > 0
      ? Math.min(100, Math.round((totalWeightMt / effectiveCapacityMt) * 100))
      : 0;
  const overCapacity = totalWeightMt > effectiveCapacityMt * 1.05;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5">
      {/* ================= HERO HEADER ================= */}
      <div className="lf-hero text-white p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#E3BC63]">
              {editingDispatch
                ? "Edit existing dispatch"
                : duplicatingDispatch
                ? `Duplicating ${duplicatingDispatch.voucher_number} as new draft`
                : "Interstate truck booking"}
            </span>
            {lastAutoSaveTime && (
              <Badge className="bg-emerald-400/15 text-emerald-300 border border-emerald-400/30 text-[10px]">
                <CheckCircle2 className="h-3 w-3" />
                Auto-saved {lastAutoSaveTime}
              </Badge>
            )}
          </div>
          <h1 className="text-xl sm:text-[26px] font-extrabold leading-tight mt-1.5 tracking-tight">
            {editingDispatch
              ? `Edit ${editingDispatch.voucher_number}`
              : "New Truck Dispatch & Lorry Hire Voucher"}
          </h1>
        </div>

        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-white/15 border border-white/15 shrink-0 lg:min-w-[300px]">
          <div className="bg-white/[0.07] px-4 py-2.5">
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-300">
              Dispatch ID
            </span>
            <span className="block text-sm font-bold text-white mt-0.5">
              {editingDispatch?.dispatch_number || nextDispatchCode}
            </span>
          </div>
          <div className="bg-[#C89B3C]/15 px-4 py-2.5">
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#E3BC63]">
              Voucher No.
            </span>
            <span className="block text-sm font-black text-[#F2CF7D] mt-0.5">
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
              Offline night-yard mode active — zero data loss protection
            </p>
            <p className="mt-0.5 leading-relaxed">
              Every field is saved locally as you type. Submitting this form will
              store the dispatch in the offline queue and sync automatically when
              connectivity returns.
            </p>
          </div>
        </div>
      )}

      {/* Restore Unsaved Auto-Draft Banner */}
      {savedDraftBanner && !editingDispatch && !duplicatingDispatch && (
        <div className="rounded-2xl border border-[#C89B3C]/60 bg-gradient-to-r from-amber-50 to-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-5 items-start">
        {/* =============== MAIN FORM COLUMN =============== */}
        <div className="space-y-5 min-w-0">
          {/* ---------- SECTION A: BOOKING & ROUTE ---------- */}
          <Card className="overflow-hidden">
            <SectionHeader
              step="1"
              icon={MapPin}
              title="Booking & route"
              description="Pick from saved entries or type directly — new entries are saved to Master Data automatically."
            />
            <CardContent className="pt-5 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-5">
              <Field label="Dispatch date" htmlFor="dispatchDate">
                <Input
                  id="dispatchDate"
                  type="date"
                  value={dispatchDate}
                  onChange={(e) => setDispatchDate(e.target.value)}
                />
              </Field>

              <Field label="Sourcing company" htmlFor="sourcingCompany">
                <Input
                  id="sourcingCompany"
                  value={sourcingCompany}
                  onChange={(e) => setSourcingCompany(e.target.value)}
                  placeholder="Company name printed on voucher"
                />
              </Field>

              <Field
                label="Customer name"
                htmlFor="customerName"
                required
                className="sm:col-span-2"
              >
                <Input
                  id="customerName"
                  list="lf-customers-list"
                  value={customerName}
                  onChange={(e) => handleSelectCustomer(e.target.value)}
                  placeholder="Select or type customer (e.g. ABC Packaging)"
                />
                <datalist id="lf-customers-list">
                  {customers
                    .filter((c) => c.is_active)
                    .map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.city}, {c.state}
                      </option>
                    ))}
                </datalist>
                {customers.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {customers.slice(0, 4).map((c) => (
                      <QuickChip
                        key={c.id}
                        active={customerName === c.name}
                        onClick={() => handleSelectCustomer(c.name)}
                      >
                        {c.name}
                      </QuickChip>
                    ))}
                  </div>
                )}
              </Field>

              <Field label="Loading location" htmlFor="loadingLocation" required>
                <Input
                  id="loadingLocation"
                  list="lf-loading-list"
                  value={loadingLocation}
                  onChange={(e) => setLoadingLocation(e.target.value)}
                  placeholder="Main Panels Warehouse, Kerala"
                />
                <datalist id="lf-loading-list">
                  {loadingLocations.map((loc) => (
                    <option key={loc.id} value={loc.name} />
                  ))}
                </datalist>
              </Field>

              <Field label="Destination (city, state)" htmlFor="destination" required>
                <Input
                  id="destination"
                  list="lf-destination-list"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder="e.g. Hyderabad, Telangana"
                />
                <datalist id="lf-destination-list">
                  {destinationLocations.map((loc) => (
                    <option key={loc.id} value={loc.name} />
                  ))}
                </datalist>
              </Field>

              <Field
                label="Transport agency"
                htmlFor="transportAgency"
                className="sm:col-span-2"
              >
                <Input
                  id="transportAgency"
                  list="lf-agencies-list"
                  value={transportAgencyName}
                  onChange={(e) => {
                    setTransportAgencyName(e.target.value);
                    const found = agencies.find(
                      (a) =>
                        a.name.toLowerCase() ===
                        e.target.value.trim().toLowerCase()
                    );
                    setTransportAgencyId(found ? found.id : null);
                  }}
                  placeholder="Select or type transport agency"
                />
                <datalist id="lf-agencies-list">
                  {agencies.map((a) => (
                    <option key={a.id} value={a.name} />
                  ))}
                </datalist>
              </Field>

              {/* Route-Wise Previous Rate Lookup */}
              {routeRates.length > 0 && (
                <div className="sm:col-span-2 rounded-xl bg-gradient-to-br from-amber-50/70 to-slate-50 border border-amber-200/70 p-3.5 space-y-2.5">
                  <p className="text-xs font-bold text-[#0B1D3A] flex items-center gap-1.5">
                    <History className="h-3.5 w-3.5 text-[#C89B3C]" />
                    Previous freight rates for &ldquo;{destination}&rdquo;
                    <span className="font-medium text-slate-500">
                      — tap to apply
                    </span>
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {routeRates.map((r) => (
                      <button
                        key={r.dispatch_id}
                        type="button"
                        onClick={() => {
                          if (
                            r.actual_transport_cost !== null &&
                            r.actual_transport_cost !== undefined
                          ) {
                            setActualTransportCost(
                              String(r.actual_transport_cost)
                            );
                            setFreightMargin(String(r.expected_margin || 0));
                          } else {
                            setActualTransportCost(String(r.customer_freight));
                            setFreightMargin("0");
                          }
                          toast.info(
                            `Applied previous rate from ${r.voucher_number}`
                          );
                        }}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-left text-xs shadow-sm hover:border-[#C89B3C] hover:shadow transition cursor-pointer"
                      >
                        <span className="font-extrabold text-[#0B1D3A]">
                          {formatINR(r.customer_freight)}
                        </span>{" "}
                        <span className="text-slate-500">
                          ({r.vehicle_capacity} •{" "}
                          {formatDisplayDate(r.dispatch_date)})
                        </span>
                        {financeVisible && r.actual_transport_cost !== null && (
                          <span className="block text-[10px] text-emerald-700 font-semibold mt-0.5">
                            Cost: {formatINR(r.actual_transport_cost)} • Margin:{" "}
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

          {/* ---------- SECTION B: VEHICLE & DRIVER ---------- */}
          <Card className="overflow-hidden">
            <SectionHeader
              step="2"
              icon={Truck}
              title="Vehicle & driver"
              description="Selecting a saved lorry auto-fills its capacity, agency and regular driver."
            />
            <CardContent className="pt-5 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-5">
              <Field
                label="Vehicle registration number"
                htmlFor="vehicleNumber"
                required
                className="sm:col-span-2"
              >
                <Input
                  id="vehicleNumber"
                  list="lf-vehicles-list"
                  value={vehicleNumber}
                  onChange={(e) =>
                    handleSelectVehicle(e.target.value.toUpperCase())
                  }
                  placeholder="KL-07-AB-1234"
                  className="font-bold uppercase tracking-wider text-base"
                />
                <datalist id="lf-vehicles-list">
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.registration_number}>
                      {v.capacity_label} — {v.vehicle_type}
                    </option>
                  ))}
                </datalist>
                {vehicles.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {vehicles.slice(0, 4).map((v) => (
                      <QuickChip
                        key={v.id}
                        active={vehicleNumber === v.registration_number}
                        onClick={() => handleSelectVehicle(v.registration_number)}
                      >
                        {v.registration_number}
                      </QuickChip>
                    ))}
                  </div>
                )}
              </Field>

              <Field label="Driver name" htmlFor="driverName" required>
                <Input
                  id="driverName"
                  list="lf-drivers-list"
                  value={driverName}
                  onChange={(e) => handleSelectDriver(e.target.value)}
                  placeholder="e.g. Rajesh Kumar"
                />
                <datalist id="lf-drivers-list">
                  {drivers.map((d) => (
                    <option key={d.id} value={d.full_name}>
                      {d.mobile}
                    </option>
                  ))}
                </datalist>
              </Field>

              <Field label="Driver mobile number" htmlFor="driverMobile" required>
                <Input
                  id="driverMobile"
                  type="tel"
                  inputMode="tel"
                  value={driverMobile}
                  onChange={(e) => setDriverMobile(e.target.value)}
                  placeholder="10-digit mobile"
                />
              </Field>

              <div className="sm:col-span-2 flex flex-col gap-1.5">
                <Label>
                  Vehicle capacity <span className="text-[#C89B3C]">*</span>
                </Label>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 rounded-2xl bg-slate-100/80 p-1.5">
                  {CAPACITY_PRESETS.map((cap) => (
                    <button
                      key={cap}
                      type="button"
                      onClick={() => setCapacityPreset(cap)}
                      className={cn(
                        "h-10 rounded-xl text-xs font-bold transition cursor-pointer",
                        capacityPreset === cap
                          ? "bg-[#0B1D3A] text-[#F2CF7D] shadow-md"
                          : "text-slate-600 hover:bg-white hover:text-[#0B1D3A]"
                      )}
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
                    className="mt-1.5"
                  />
                )}
              </div>
            </CardContent>
          </Card>

          {/* ---------- SECTION C: MATERIAL ---------- */}
          <Card className="overflow-hidden">
            <SectionHeader
              step="3"
              icon={Package}
              title="Material & panel load"
              description="Add one or more engineered wood panel products loaded on this truck."
              action={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={addItemRow}
                  className="shrink-0"
                >
                  <Plus className="h-4 w-4" />
                  <span className="hidden sm:inline">Add product</span>
                  <span className="sm:hidden">Add</span>
                </Button>
              }
            />
            <CardContent className="pt-5 space-y-4">
              {items.map((item, index) => (
                <div
                  key={index}
                  className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#0B1D3A]">
                      <span className="h-6 w-6 rounded-lg bg-[#0B1D3A] text-[#E3BC63] text-[11px] font-black flex items-center justify-center">
                        {index + 1}
                      </span>
                      Product entry
                    </span>
                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeItemRow(index)}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-12 gap-x-3 gap-y-4">
                    <Field
                      label="Product category"
                      className="col-span-2 sm:col-span-6"
                    >
                      <Input
                        list="lf-categories-list"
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
                    </Field>

                    <Field
                      label="Material description"
                      className="col-span-2 sm:col-span-6"
                    >
                      <Input
                        list="lf-products-list"
                        value={item.material_description}
                        onChange={(e) =>
                          updateItem(index, {
                            material_description: e.target.value,
                          })
                        }
                        placeholder="Commercial Plywood 12mm (8x4)"
                      />
                    </Field>

                    <Field
                      label="Total sheets"
                      className="col-span-1 sm:col-span-3"
                    >
                      <Input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        placeholder="e.g. 1200"
                        value={item.sheets === 0 ? "" : item.sheets}
                        onChange={(e) =>
                          updateItem(index, {
                            sheets: Math.max(
                              0,
                              parseInt(e.target.value || "0", 10)
                            ),
                          })
                        }
                      />
                    </Field>

                    <Field
                      label="Weight (MT)"
                      className="col-span-1 sm:col-span-3"
                    >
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
                    </Field>

                    <Field
                      label="Packing / bundle remarks"
                      className="col-span-2 sm:col-span-6"
                    >
                      <Input
                        value={item.remarks || ""}
                        onChange={(e) =>
                          updateItem(index, { remarks: e.target.value })
                        }
                        placeholder="e.g. 20 strapped bundles, edge corners"
                      />
                    </Field>
                  </div>
                </div>
              ))}

              <datalist id="lf-categories-list">
                {uniqueCategories.map((cat) => (
                  <option key={cat} value={cat} />
                ))}
              </datalist>
              <datalist id="lf-products-list">
                {products.map((p) => (
                  <option key={p.id} value={p.name}>
                    {p.category}
                  </option>
                ))}
              </datalist>

              {/* Aggregated Cargo Bar */}
              <div className="rounded-2xl lf-hero text-white p-4 space-y-3">
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                      Total sheets
                    </span>
                    <span className="block text-lg sm:text-xl font-black mt-0.5">
                      {formatNumberIN(totalSheets)}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                      Loaded weight
                    </span>
                    <span className="block text-lg sm:text-xl font-black text-[#F2CF7D] mt-0.5">
                      {totalWeightMt} MT
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                      Capacity
                    </span>
                    <span className="block text-lg sm:text-xl font-black mt-0.5">
                      {effectiveCapacityLabel}
                    </span>
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="h-2 rounded-full bg-white/15 overflow-hidden">
                    <div
                      className={cn(
                        "h-full rounded-full transition-all duration-300",
                        overCapacity ? "bg-amber-400" : "bg-[#E3BC63]"
                      )}
                      style={{ width: `${capacityPct}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-slate-300">
                    {capacityPct}% of rated capacity used
                    {overCapacity && (
                      <span className="ml-2 text-amber-300 font-bold">
                        • Above rated capacity
                      </span>
                    )}
                  </p>
                </div>
              </div>

              <Field
                label="Additional dispatch / transit remarks"
                htmlFor="dispatchRemarks"
              >
                <Input
                  id="dispatchRemarks"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Tarpaulin check, weighbridge slip #, checkpost instructions..."
                />
              </Field>
            </CardContent>
          </Card>

          {/* ---------- SECTION D: FREIGHT ---------- */}
          <Card className="overflow-hidden border-[#0B1D3A]/15">
            <SectionHeader
              step="4"
              icon={Wallet}
              title="Lorry hire freight & margin"
              description="Enter actual cost and margin manually — their total becomes the Customer Freight printed on the voucher."
            />
            <CardContent className="pt-5 space-y-5">
              {/* Private internal entry */}
              <div className="rounded-2xl border border-[#C89B3C]/50 bg-gradient-to-br from-amber-50/70 to-white p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="h-4 w-4 text-[#9A7120]" />
                    <span className="text-xs font-extrabold uppercase tracking-wider text-[#0B1D3A]">
                      Private internal entry
                    </span>
                  </div>
                  <Badge variant="gold">Never printed on customer voucher</Badge>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-5">
                  <Field
                    label="Actual transport cost"
                    htmlFor="actualTransportCost"
                    required
                    hint="Amount payable to the agency / driver"
                  >
                    <MoneyInput
                      id="actualTransportCost"
                      value={actualTransportCost}
                      onChange={setActualTransportCost}
                      placeholder="e.g. 52000"
                    />
                  </Field>

                  <Field
                    label="Freight margin"
                    htmlFor="freightMargin"
                    hint="Your margin — entered manually"
                  >
                    <MoneyInput
                      id="freightMargin"
                      value={freightMargin}
                      onChange={setFreightMargin}
                      placeholder="e.g. 2000"
                    />
                  </Field>
                </div>

                <div className="flex items-start gap-2 text-[11px] leading-relaxed text-slate-600 bg-white/80 rounded-xl p-3 border border-slate-200/80">
                  <AlertCircle className="h-4 w-4 text-[#C89B3C] shrink-0 mt-px" />
                  <span>
                    Margin is recorded as{" "}
                    <strong>Pending Collection (₹0 collected)</strong>. Cash or
                    bank settlements are recorded separately in{" "}
                    <strong>Collections</strong> and are never auto-marked as
                    collected.
                  </span>
                </div>
              </div>

              {/* Customer-facing total */}
              <div className="rounded-2xl lf-hero text-white p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#E3BC63]">
                    Customer freight — printed on voucher
                  </span>
                  <Badge className="bg-white/15 text-white border border-white/20">
                    Customer-facing total
                  </Badge>
                </div>
                <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
                  <span className="text-3xl sm:text-4xl font-black text-[#F2CF7D] tracking-tight">
                    {formatINR(numericCustomerFreight)}
                  </span>
                  <span className="text-xs text-slate-300 font-medium pb-1">
                    {formatINR(numericActualCost)} cost +{" "}
                    {formatINR(numericFreightMargin)} margin
                  </span>
                </div>
                <p className="text-xs text-slate-300 border-t border-white/15 pt-2.5">
                  In words:{" "}
                  <strong className="text-white">
                    {amountToIndianWords(numericCustomerFreight)}
                  </strong>
                </p>
              </div>

              {editingDispatch && (
                <Field
                  label="Voucher revision note"
                  htmlFor="changeNote"
                  hint="Previous issued voucher is preserved in version history"
                >
                  <Input
                    id="changeNote"
                    value={changeNote}
                    onChange={(e) => setChangeNote(e.target.value)}
                    placeholder="Reason for updating issued dispatch / voucher..."
                  />
                </Field>
              )}
            </CardContent>
          </Card>

          {/* ---------- ACTIONS ---------- */}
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
        </div>

        {/* =============== LIVE SUMMARY (DESKTOP) =============== */}
        <aside className="hidden lg:block">
          <div className="sticky top-20">
            <Card className="overflow-hidden">
              <div className="lf-hero text-white px-5 py-4">
                <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#E3BC63]">
                  Live summary
                </span>
                <p className="text-lg font-extrabold mt-0.5">Booking overview</p>
              </div>
              <CardContent className="pt-5 space-y-4">
                <SummaryRow label="Route">
                  <span className="font-bold text-[#0B1D3A]">
                    {loadingLocation || "—"}
                  </span>
                  <ArrowRight className="inline h-3.5 w-3.5 mx-1.5 text-[#C89B3C]" />
                  <span className="font-bold text-[#0B1D3A]">
                    {destination || "—"}
                  </span>
                </SummaryRow>
                <SummaryRow label="Customer">
                  <span className="font-semibold text-slate-800">
                    {customerName || "—"}
                  </span>
                </SummaryRow>
                <SummaryRow label="Lorry">
                  <span className="font-bold tracking-wider text-slate-900">
                    {vehicleNumber || "—"}
                  </span>
                  <span className="text-slate-500"> • {effectiveCapacityLabel}</span>
                </SummaryRow>
                <SummaryRow label="Driver">
                  <span className="font-semibold text-slate-800">
                    {driverName || "—"}
                  </span>
                  {driverMobile && (
                    <span className="text-slate-500"> • {driverMobile}</span>
                  )}
                </SummaryRow>
                <SummaryRow label="Load">
                  <span className="font-semibold text-slate-800">
                    {formatNumberIN(totalSheets)} sheets • {totalWeightMt} MT
                  </span>
                  <div className="mt-1.5 h-1.5 rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className={cn(
                        "h-full rounded-full",
                        overCapacity ? "bg-amber-500" : "bg-[#C89B3C]"
                      )}
                      style={{ width: `${capacityPct}%` }}
                    />
                  </div>
                </SummaryRow>

                <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Customer freight
                  </span>
                  <span className="block text-2xl font-black text-[#0B1D3A] mt-0.5">
                    {formatINR(numericCustomerFreight)}
                  </span>
                </div>
              </CardContent>
            </Card>
          </div>
        </aside>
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
