"use client";

import React, { useMemo, useState } from "react";
import {
  Building2,
  Database,
  History,
  MapPin,
  Package,
  Plus,
  Search,
  Truck,
  UserCheck,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { useFleet } from "@/context/fleet-context";
import {
  canEditMasterData,
  canViewInternalFinancials,
  formatDisplayDate,
  formatINR,
  getRoleLabel,
  normalizeVehicleRegistration,
} from "@/lib/format";
import {
  getRouteRateHistory,
  toggleMasterRecordActive,
  upsertMasterRecord,
} from "@/lib/repository";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { UserRole } from "@/types/fleet";

type MasterTab =
  | "customers"
  | "agencies"
  | "drivers"
  | "vehicles"
  | "loading"
  | "destinations"
  | "products"
  | "employees"
  | "rates";

export default function MasterDatabasePage() {
  const {
    currentUser,
    customers,
    agencies,
    drivers,
    vehicles,
    locations,
    products,
    employees,
    dispatches,
    settlements,
    refreshData,
  } = useFleet();

  const [activeTab, setActiveTab] = useState<MasterTab>("customers");
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [formData, setFormData] = useState<Record<string, string>>({});

  const canEdit = currentUser ? canEditMasterData(currentUser.role) : false;
  const isAdmin = currentUser?.role === "administrator";
  const financeVisible = currentUser
    ? canViewInternalFinancials(currentUser.role)
    : false;

  const loadingLocations = useMemo(
    () =>
      locations.filter(
        (l) => l.location_type === "loading" || l.location_type === "both"
      ),
    [locations]
  );
  const destinationLocations = useMemo(
    () =>
      locations.filter(
        (l) => l.location_type === "destination" || l.location_type === "both"
      ),
    [locations]
  );

  const routeHistory = useMemo(() => {
    if (!currentUser) return [];
    return getRouteRateHistory({
      dispatches,
      settlements,
      actor: currentUser,
      destination: search.trim() || undefined,
    });
  }, [currentUser, dispatches, search, settlements]);

  const openAddModal = () => {
    setFormData({});
    setModalOpen(true);
  };

  const openEditModal = (record: Record<string, unknown>) => {
    const mapped: Record<string, string> = {};
    for (const [k, v] of Object.entries(record)) {
      if (v !== null && v !== undefined && typeof v !== "object") {
        mapped[k] = String(v);
      }
    }
    setFormData(mapped);
    setModalOpen(true);
  };

  const setField = (key: string, val: string) =>
    setFormData((prev) => ({ ...prev, [key]: val }));

  const handleSaveMaster = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;

    try {
      if (activeTab === "customers") {
        await upsertMasterRecord({
          kind: "customers",
          record: {
            id: formData.id || undefined,
            code:
              formData.code ||
              `CUST-${String(customers.length + 1).padStart(3, "0")}`,
            name: formData.name,
            contact_person: formData.contact_person || "",
            phone: formData.phone || "",
            email: formData.email || "",
            gstin: formData.gstin || "",
            city: formData.city || "",
            state: formData.state || "",
            default_destination:
              formData.default_destination ||
              `${formData.city || ""}, ${formData.state || ""}`.replace(
                /^,\s*/,
                ""
              ),
            billing_address: formData.billing_address || "",
            notes: formData.notes || "",
          },
          actor: currentUser,
        });
      } else if (activeTab === "agencies") {
        await upsertMasterRecord({
          kind: "transport_agencies",
          record: {
            id: formData.id || undefined,
            code:
              formData.code ||
              `TRN-${String(agencies.length + 1).padStart(3, "0")}`,
            name: formData.name,
            contact_person: formData.contact_person || "",
            phone: formData.phone || "",
            gstin: formData.gstin || "",
            pan: formData.pan || "",
            city: formData.city || "",
            state: formData.state || "Kerala",
            bank_account_info: formData.bank_account_info || "",
          },
          actor: currentUser,
        });
      } else if (activeTab === "drivers") {
        await upsertMasterRecord({
          kind: "drivers",
          record: {
            id: formData.id || undefined,
            full_name: formData.full_name,
            mobile: formData.mobile,
            license_number: formData.license_number || "",
            transport_agency_id: formData.transport_agency_id || null,
          },
          actor: currentUser,
        });
      } else if (activeTab === "vehicles") {
        const capLabel = formData.capacity_label || "19 MT";
        const capNum = parseFloat(capLabel) || 19;
        await upsertMasterRecord({
          kind: "vehicles",
          record: {
            id: formData.id || undefined,
            registration_number: normalizeVehicleRegistration(
              formData.registration_number || ""
            ),
            capacity_label: capLabel,
            capacity_mt: capNum,
            vehicle_type: formData.vehicle_type || "Open Body Taurus",
            transport_agency_id: formData.transport_agency_id || null,
            default_driver_id: formData.default_driver_id || null,
          },
          actor: currentUser,
        });
      } else if (activeTab === "loading" || activeTab === "destinations") {
        await upsertMasterRecord({
          kind: "locations",
          record: {
            id: formData.id || undefined,
            name: formData.name,
            location_type:
              activeTab === "loading" ? "loading" : "destination",
            city: formData.city || "",
            state:
              formData.state ||
              (activeTab === "loading" ? "Kerala" : ""),
            distance_km: formData.distance_km
              ? Number(formData.distance_km)
              : null,
            standard_customer_rate: formData.standard_customer_rate
              ? Number(formData.standard_customer_rate)
              : null,
          },
          actor: currentUser,
        });
      } else if (activeTab === "products") {
        await upsertMasterRecord({
          kind: "products",
          record: {
            id: formData.id || undefined,
            category: formData.category || "Commercial Plywood",
            name: formData.name,
            description: formData.description || formData.name,
            thickness_mm: formData.thickness_mm
              ? Number(formData.thickness_mm)
              : 12,
            standard_size: formData.standard_size || "8x4 ft",
            approx_sheet_weight_kg: formData.approx_sheet_weight_kg
              ? Number(formData.approx_sheet_weight_kg)
              : 16,
          },
          actor: currentUser,
        });
      } else if (activeTab === "employees") {
        await upsertMasterRecord({
          kind: "profiles",
          record: {
            id: formData.id || undefined,
            employee_code:
              formData.employee_code ||
              `EMP-${String(employees.length + 1).padStart(3, "0")}`,
            full_name: formData.full_name,
            email: formData.email,
            phone: formData.phone || "",
            role: (formData.role as UserRole) || "dispatch_operator",
            designation: formData.designation || "Fleet Staff",
          },
          actor: currentUser,
        });
      }

      await refreshData();
      setModalOpen(false);
      toast.success("Master database record saved.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    }
  };

  const q = search.trim().toLowerCase();

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="rounded-2xl bg-[#0B1D3A] text-white p-5 border-b-4 border-[#C89B3C] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-widest text-[#E3BC63]">
            QUICK-SELECT DIRECTORY &amp; RATE BENCHMARKS
          </span>
          <h1 className="text-xl sm:text-2xl font-extrabold mt-0.5">
            Master Database &amp; Route Rate History
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 mt-0.5">
            Manage customers, transport agencies, drivers, vehicles, locations,
            engineered wood panel categories, and employees.
          </p>
        </div>

        {canEdit &&
          activeTab !== "rates" &&
          (activeTab !== "employees" || isAdmin) && (
            <Button variant="gold" onClick={openAddModal}>
              <Plus className="h-4 w-4" />
              Add Entry
            </Button>
          )}
      </div>

      {/* Search Bar */}
      <div className="relative">
        <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-4" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Quick filter across selected master table or route destination..."
          className="pl-10"
        />
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as MasterTab)}
      >
        <TabsList className="w-full justify-start">
          <TabsTrigger value="customers">
            <Users className="h-3.5 w-3.5 mr-1.5" />
            Customers ({customers.length})
          </TabsTrigger>
          <TabsTrigger value="agencies">
            <Building2 className="h-3.5 w-3.5 mr-1.5" />
            Agencies ({agencies.length})
          </TabsTrigger>
          <TabsTrigger value="drivers">
            <UserCheck className="h-3.5 w-3.5 mr-1.5" />
            Drivers ({drivers.length})
          </TabsTrigger>
          <TabsTrigger value="vehicles">
            <Truck className="h-3.5 w-3.5 mr-1.5" />
            Vehicles ({vehicles.length})
          </TabsTrigger>
          <TabsTrigger value="loading">
            <MapPin className="h-3.5 w-3.5 mr-1.5" />
            Loading ({loadingLocations.length})
          </TabsTrigger>
          <TabsTrigger value="destinations">
            <MapPin className="h-3.5 w-3.5 mr-1.5" />
            Destinations ({destinationLocations.length})
          </TabsTrigger>
          <TabsTrigger value="products">
            <Package className="h-3.5 w-3.5 mr-1.5" />
            Products ({products.length})
          </TabsTrigger>
          <TabsTrigger value="employees">
            <Database className="h-3.5 w-3.5 mr-1.5" />
            Employees ({employees.length})
          </TabsTrigger>
          <TabsTrigger value="rates">
            <History className="h-3.5 w-3.5 mr-1.5" />
            Route Rate Lookup
          </TabsTrigger>
        </TabsList>

        {/* 1. CUSTOMERS */}
        <TabsContent value="customers" className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {customers.length === 0 && (
            <Card className="md:col-span-2">
              <CardContent className="p-8 text-center text-xs text-slate-500">
                No customers saved yet. Tap &ldquo;Add Entry&rdquo; above to add
                frequently billed customers.
              </CardContent>
            </Card>
          )}
          {customers
            .filter((c) => !q || c.name.toLowerCase().includes(q) || c.city.toLowerCase().includes(q))
            .map((c) => (
              <Card key={c.id}>
                <CardContent className="p-4 flex items-start justify-between gap-3">
                  <div className="space-y-1 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-extrabold text-[#0B1D3A]">
                        {c.name}
                      </span>
                      <Badge variant={c.is_active ? "success" : "neutral"}>
                        {c.is_active ? "Active" : "Inactive"}
                      </Badge>
                    </div>
                    <p className="text-slate-600">
                      {c.contact_person} • {c.phone} • {c.city}, {c.state}
                    </p>
                    <p className="text-slate-500">
                      Default Route: <strong>{c.default_destination}</strong> •
                      GSTIN: {c.gstin || "—"}
                    </p>
                  </div>
                  {canEdit && (
                    <div className="flex flex-col gap-1.5 shrink-0">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          openEditModal(c as unknown as Record<string, unknown>)
                        }
                      >
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          if (!currentUser) return;
                          await toggleMasterRecordActive({
                            kind: "customers",
                            id: c.id,
                            isActive: !c.is_active,
                            actor: currentUser,
                          });
                          await refreshData();
                        }}
                      >
                        {c.is_active ? "Disable" : "Enable"}
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
        </TabsContent>

        {/* 2. TRANSPORT AGENCIES */}
        <TabsContent value="agencies" className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {agencies.length === 0 && (
            <Card className="md:col-span-2">
              <CardContent className="p-8 text-center text-xs text-slate-500">
                No transport agencies saved yet. Tap &ldquo;Add Entry&rdquo; to
                save regular fleet partners.
              </CardContent>
            </Card>
          )}
          {agencies
            .filter((a) => !q || a.name.toLowerCase().includes(q))
            .map((a) => (
              <Card key={a.id}>
                <CardContent className="p-4 flex items-start justify-between gap-3">
                  <div className="space-y-1 text-xs">
                    <span className="text-sm font-extrabold text-[#0B1D3A]">
                      {a.name}
                    </span>
                    <p className="text-slate-600">
                      {a.contact_person} • {a.phone} • {a.city}, {a.state}
                    </p>
                    <p className="text-slate-500">
                      PAN: {a.pan || "—"} • Bank: {a.bank_account_info || "—"}
                    </p>
                  </div>
                  {canEdit && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        openEditModal(a as unknown as Record<string, unknown>)
                      }
                    >
                      Edit
                    </Button>
                  )}
                </CardContent>
              </Card>
            ))}
        </TabsContent>

        {/* 3. DRIVERS */}
        <TabsContent value="drivers" className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {drivers.length === 0 && (
            <Card className="md:col-span-2">
              <CardContent className="p-8 text-center text-xs text-slate-500">
                No drivers saved yet. Tap &ldquo;Add Entry&rdquo; to register
                frequent drivers.
              </CardContent>
            </Card>
          )}
          {drivers
            .filter((d) => !q || d.full_name.toLowerCase().includes(q) || d.mobile.includes(q))
            .map((d) => (
              <Card key={d.id}>
                <CardContent className="p-4 flex items-center justify-between gap-3">
                  <div className="space-y-1 text-xs">
                    <span className="text-sm font-extrabold text-[#0B1D3A]">
                      {d.full_name}
                    </span>
                    <p className="text-slate-700 font-semibold">
                      Mobile: {d.mobile}
                    </p>
                    <p className="text-slate-500">
                      DL: {d.license_number || "—"}
                    </p>
                  </div>
                  {canEdit && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        openEditModal(d as unknown as Record<string, unknown>)
                      }
                    >
                      Edit
                    </Button>
                  )}
                </CardContent>
              </Card>
            ))}
        </TabsContent>

        {/* 4. VEHICLES */}
        <TabsContent value="vehicles" className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {vehicles.length === 0 && (
            <Card className="md:col-span-2">
              <CardContent className="p-8 text-center text-xs text-slate-500">
                No vehicles saved yet. Tap &ldquo;Add Entry&rdquo; to add regular
                interstate trucks.
              </CardContent>
            </Card>
          )}
          {vehicles
            .filter((v) => !q || v.registration_number.toLowerCase().includes(q))
            .map((v) => (
              <Card key={v.id}>
                <CardContent className="p-4 flex items-center justify-between gap-3">
                  <div className="space-y-1 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-black text-[#0B1D3A]">
                        {v.registration_number}
                      </span>
                      <Badge variant="gold">{v.capacity_label}</Badge>
                    </div>
                    <p className="text-slate-600">{v.vehicle_type}</p>
                  </div>
                  {canEdit && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        openEditModal(v as unknown as Record<string, unknown>)
                      }
                    >
                      Edit
                    </Button>
                  )}
                </CardContent>
              </Card>
            ))}
        </TabsContent>

        {/* 5. LOADING LOCATIONS */}
        <TabsContent value="loading" className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {loadingLocations.length === 0 && (
            <Card className="md:col-span-2">
              <CardContent className="p-8 text-center text-xs text-slate-500">
                No loading warehouses saved yet. Tap &ldquo;Add Entry&rdquo; to
                add loading yards.
              </CardContent>
            </Card>
          )}
          {loadingLocations
            .filter((l) => !q || l.name.toLowerCase().includes(q))
            .map((l) => (
              <Card key={l.id}>
                <CardContent className="p-4 flex items-center justify-between">
                  <div className="text-xs">
                    <p className="text-sm font-bold text-[#0B1D3A]">{l.name}</p>
                    <p className="text-slate-500">
                      {l.city}, {l.state}
                    </p>
                  </div>
                  {canEdit && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        openEditModal(l as unknown as Record<string, unknown>)
                      }
                    >
                      Edit
                    </Button>
                  )}
                </CardContent>
              </Card>
            ))}
        </TabsContent>

        {/* 6. DESTINATIONS */}
        <TabsContent value="destinations" className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {destinationLocations.length === 0 && (
            <Card className="md:col-span-2">
              <CardContent className="p-8 text-center text-xs text-slate-500">
                No interstate destinations saved yet. Tap &ldquo;Add Entry&rdquo;
                to add frequent delivery cities.
              </CardContent>
            </Card>
          )}
          {destinationLocations
            .filter((l) => !q || l.name.toLowerCase().includes(q))
            .map((l) => (
              <Card key={l.id}>
                <CardContent className="p-4 flex items-center justify-between">
                  <div className="text-xs space-y-0.5">
                    <p className="text-sm font-bold text-[#0B1D3A]">{l.name}</p>
                    <p className="text-slate-500">
                      {l.distance_km ? `${l.distance_km} km • ` : ""}
                      Benchmark Freight:{" "}
                      <strong>
                        {l.standard_customer_rate
                          ? formatINR(l.standard_customer_rate)
                          : "—"}
                      </strong>
                    </p>
                  </div>
                  {canEdit && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        openEditModal(l as unknown as Record<string, unknown>)
                      }
                    >
                      Edit
                    </Button>
                  )}
                </CardContent>
              </Card>
            ))}
        </TabsContent>

        {/* 7. PRODUCT CATEGORIES */}
        <TabsContent value="products" className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {products.length === 0 && (
            <Card className="md:col-span-2">
              <CardContent className="p-8 text-center text-xs text-slate-500">
                No product SKUs saved yet. Tap &ldquo;Add Entry&rdquo; to add
                panel grades and thicknesses.
              </CardContent>
            </Card>
          )}
          {products
            .filter(
              (p) =>
                !q ||
                p.category.toLowerCase().includes(q) ||
                p.name.toLowerCase().includes(q)
            )
            .map((p) => (
              <Card key={p.id}>
                <CardContent className="p-4 flex items-start justify-between gap-3">
                  <div className="text-xs space-y-1">
                    <Badge variant="gold">{p.category}</Badge>
                    <p className="text-sm font-bold text-[#0B1D3A]">{p.name}</p>
                    <p className="text-slate-500">
                      Size: {p.standard_size} • Thickness:{" "}
                      {p.thickness_mm || "—"} mm • ~
                      {p.approx_sheet_weight_kg || "—"} kg/sheet
                    </p>
                  </div>
                  {canEdit && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        openEditModal(p as unknown as Record<string, unknown>)
                      }
                    >
                      Edit
                    </Button>
                  )}
                </CardContent>
              </Card>
            ))}
        </TabsContent>

        {/* 8. EMPLOYEES */}
        <TabsContent value="employees" className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {employees.map((emp) => (
            <Card key={emp.id}>
              <CardContent className="p-4 flex items-center justify-between gap-3">
                <div className="text-xs space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-extrabold text-[#0B1D3A]">
                      {emp.full_name}
                    </span>
                    <Badge variant="default">{getRoleLabel(emp.role)}</Badge>
                  </div>
                  <p className="text-slate-600">
                    {emp.email} • {emp.phone}
                  </p>
                  <p className="text-slate-500">{emp.designation}</p>
                </div>
                {isAdmin && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      openEditModal(emp as unknown as Record<string, unknown>)
                    }
                  >
                    Edit Role
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </TabsContent>

        {/* 9. ROUTE-WISE FREIGHT HISTORY & RATE LOOKUP */}
        <TabsContent value="rates">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle>Route-Wise Historical Freight Rate Lookup</CardTitle>
              <CardDescription>
                Compare previous bookings by origin, destination, truck capacity,
                and agency before negotiating new loads.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-xs">
                  <thead className="bg-[#0B1D3A] text-white">
                    <tr>
                      <th className="px-3 py-2.5 text-left">Date</th>
                      <th className="px-3 py-2.5 text-left">Voucher</th>
                      <th className="px-3 py-2.5 text-left">Loading → Destination</th>
                      <th className="px-3 py-2.5 text-left">Capacity</th>
                      <th className="px-3 py-2.5 text-left">Transport Agency</th>
                      <th className="px-3 py-2.5 text-right">Customer Freight</th>
                      {financeVisible && (
                        <>
                          <th className="px-3 py-2.5 text-right">Actual Cost</th>
                          <th className="px-3 py-2.5 text-right">Margin</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {routeHistory.length === 0 && (
                      <tr>
                        <td
                          colSpan={financeVisible ? 8 : 6}
                          className="px-3 py-8 text-center text-slate-500"
                        >
                          No historical route rates yet. Rates appear here
                          automatically as dispatches are booked.
                        </td>
                      </tr>
                    )}
                    {routeHistory.map((r) => (
                      <tr key={r.dispatch_id}>
                        <td className="px-3 py-2.5">
                          {formatDisplayDate(r.dispatch_date)}
                        </td>
                        <td className="px-3 py-2.5 font-bold text-[#0B1D3A]">
                          {r.voucher_number}
                        </td>
                        <td className="px-3 py-2.5">
                          {r.loading_location} →{" "}
                          <strong>{r.destination}</strong>
                        </td>
                        <td className="px-3 py-2.5">{r.vehicle_capacity}</td>
                        <td className="px-3 py-2.5">
                          {r.transport_agency_name || "—"}
                        </td>
                        <td className="px-3 py-2.5 text-right font-bold text-[#0B1D3A]">
                          {formatINR(r.customer_freight)}
                        </td>
                        {financeVisible && (
                          <>
                            <td className="px-3 py-2.5 text-right">
                              {r.actual_transport_cost !== null
                                ? formatINR(r.actual_transport_cost)
                                : "—"}
                            </td>
                            <td className="px-3 py-2.5 text-right font-bold text-emerald-700">
                              {r.expected_margin !== null
                                ? formatINR(r.expected_margin)
                                : "—"}
                            </td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* DYNAMIC CREATE / EDIT MODAL */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="capitalize">
              {formData.id ? "Edit" : "Add"} {activeTab} Record
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSaveMaster} className="space-y-3">
            {activeTab === "customers" && (
              <>
                <div className="space-y-1">
                  <Label>Customer Name *</Label>
                  <Input
                    value={formData.name || ""}
                    onChange={(e) => setField("name", e.target.value)}
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label>Contact Person</Label>
                    <Input
                      value={formData.contact_person || ""}
                      onChange={(e) =>
                        setField("contact_person", e.target.value)
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Phone</Label>
                    <Input
                      value={formData.phone || ""}
                      onChange={(e) => setField("phone", e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>City</Label>
                    <Input
                      value={formData.city || ""}
                      onChange={(e) => setField("city", e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>State</Label>
                    <Input
                      value={formData.state || ""}
                      onChange={(e) => setField("state", e.target.value)}
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label>GSTIN</Label>
                  <Input
                    value={formData.gstin || ""}
                    onChange={(e) => setField("gstin", e.target.value)}
                  />
                </div>
              </>
            )}

            {activeTab === "agencies" && (
              <>
                <div className="space-y-1">
                  <Label>Transport Agency Name *</Label>
                  <Input
                    value={formData.name || ""}
                    onChange={(e) => setField("name", e.target.value)}
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label>Contact Person</Label>
                    <Input
                      value={formData.contact_person || ""}
                      onChange={(e) =>
                        setField("contact_person", e.target.value)
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Phone</Label>
                    <Input
                      value={formData.phone || ""}
                      onChange={(e) => setField("phone", e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>City</Label>
                    <Input
                      value={formData.city || ""}
                      onChange={(e) => setField("city", e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>PAN</Label>
                    <Input
                      value={formData.pan || ""}
                      onChange={(e) => setField("pan", e.target.value)}
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label>Bank Account / UPI Details</Label>
                  <Input
                    value={formData.bank_account_info || ""}
                    onChange={(e) =>
                      setField("bank_account_info", e.target.value)
                    }
                  />
                </div>
              </>
            )}

            {activeTab === "drivers" && (
              <>
                <div className="space-y-1">
                  <Label>Driver Full Name *</Label>
                  <Input
                    value={formData.full_name || ""}
                    onChange={(e) => setField("full_name", e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label>Mobile Number *</Label>
                  <Input
                    type="tel"
                    value={formData.mobile || ""}
                    onChange={(e) => setField("mobile", e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label>Driving License Number</Label>
                  <Input
                    value={formData.license_number || ""}
                    onChange={(e) => setField("license_number", e.target.value)}
                  />
                </div>
              </>
            )}

            {activeTab === "vehicles" && (
              <>
                <div className="space-y-1">
                  <Label>Registration Number *</Label>
                  <Input
                    value={formData.registration_number || ""}
                    onChange={(e) =>
                      setField(
                        "registration_number",
                        e.target.value.toUpperCase()
                      )
                    }
                    placeholder="KL-07-AB-1234"
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label>Capacity (e.g. 19 MT)</Label>
                    <Input
                      value={formData.capacity_label || "19 MT"}
                      onChange={(e) =>
                        setField("capacity_label", e.target.value)
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Vehicle Body Type</Label>
                    <Input
                      value={formData.vehicle_type || "Open Body Taurus"}
                      onChange={(e) => setField("vehicle_type", e.target.value)}
                    />
                  </div>
                </div>
              </>
            )}

            {(activeTab === "loading" || activeTab === "destinations") && (
              <>
                <div className="space-y-1">
                  <Label>Location Display Name *</Label>
                  <Input
                    value={formData.name || ""}
                    onChange={(e) => setField("name", e.target.value)}
                    placeholder={
                      activeTab === "loading"
                        ? "Main Panels Warehouse, Kerala"
                        : "Hyderabad, Telangana"
                    }
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label>City</Label>
                    <Input
                      value={formData.city || ""}
                      onChange={(e) => setField("city", e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>State</Label>
                    <Input
                      value={formData.state || ""}
                      onChange={(e) => setField("state", e.target.value)}
                    />
                  </div>
                </div>
                {activeTab === "destinations" && (
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label>Approx Distance (km)</Label>
                      <Input
                        type="number"
                        value={formData.distance_km || ""}
                        onChange={(e) =>
                          setField("distance_km", e.target.value)
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Benchmark Customer Freight (INR)</Label>
                      <Input
                        type="number"
                        value={formData.standard_customer_rate || ""}
                        onChange={(e) =>
                          setField("standard_customer_rate", e.target.value)
                        }
                      />
                    </div>
                  </div>
                )}
              </>
            )}

            {activeTab === "products" && (
              <>
                <div className="space-y-1">
                  <Label>Product Category *</Label>
                  <Input
                    value={formData.category || ""}
                    onChange={(e) => setField("category", e.target.value)}
                    placeholder="Commercial Plywood"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label>Product Name / Grade *</Label>
                  <Input
                    value={formData.name || ""}
                    onChange={(e) => setField("name", e.target.value)}
                    placeholder="MR Grade Commercial Plywood 12mm"
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label>Thickness (mm)</Label>
                    <Input
                      type="number"
                      step="0.25"
                      value={formData.thickness_mm || "12"}
                      onChange={(e) => setField("thickness_mm", e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Approx Sheet Weight (kg)</Label>
                    <Input
                      type="number"
                      step="0.1"
                      value={formData.approx_sheet_weight_kg || "16"}
                      onChange={(e) =>
                        setField("approx_sheet_weight_kg", e.target.value)
                      }
                    />
                  </div>
                </div>
              </>
            )}

            {activeTab === "employees" && (
              <>
                <div className="space-y-1">
                  <Label>Employee Full Name *</Label>
                  <Input
                    value={formData.full_name || ""}
                    onChange={(e) => setField("full_name", e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label>Work Email *</Label>
                  <Input
                    type="email"
                    value={formData.email || ""}
                    onChange={(e) => setField("email", e.target.value)}
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label>Role *</Label>
                    <select
                      value={formData.role || "dispatch_operator"}
                      onChange={(e) => setField("role", e.target.value)}
                      className="flex h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm"
                    >
                      <option value="administrator">Administrator</option>
                      <option value="dispatch_operator">
                        Dispatch Operator
                      </option>
                      <option value="accounts">Accounts &amp; Finance</option>
                      <option value="viewer">Read-Only Viewer</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label>Designation</Label>
                    <Input
                      value={formData.designation || ""}
                      onChange={(e) => setField("designation", e.target.value)}
                    />
                  </div>
                </div>
              </>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setModalOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="gold">
                Save Record
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
