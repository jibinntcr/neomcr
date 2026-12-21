"use client";

import React, { useMemo, useState } from "react";
import {
  Download,
  History,
  IndianRupee,
  Lock,
  PlusCircle,
  Search,
  Settings2,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { useFleet } from "@/context/fleet-context";
import { exportRowsToCsv } from "@/lib/csv";
import {
  calculateFreightMargin,
  canManageCollections,
  canViewInternalFinancials,
  formatDisplayDate,
  formatINR,
  getRoleLabel,
  getTodayISO,
} from "@/lib/format";
import {
  adjustFreightSettlement,
  recordMarginCollection,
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
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type {
  CollectionMethod,
  CollectionStatus,
  DispatchRecord,
  FreightSettlement,
} from "@/types/fleet";

const COLLECTION_STATUSES: Array<"ALL" | CollectionStatus> = [
  "ALL",
  "Pending",
  "Partially collected",
  "Fully collected",
  "Reconciled",
  "Disputed",
];

const PAYMENT_METHODS: CollectionMethod[] = [
  "Cash",
  "Bank Transfer",
  "UPI",
  "Cheque",
  "Agency Adjustment",
  "Other",
];

function collectionBadgeVariant(status: CollectionStatus) {
  switch (status) {
    case "Reconciled":
    case "Fully collected":
      return "success";
    case "Partially collected":
      return "info";
    case "Disputed":
      return "danger";
    default:
      return "warning";
  }
}

export default function CollectionsPage() {
  const {
    currentUser,
    dispatches,
    settlements,
    collections,
    auditLogs,
    employees,
    refreshData,
  } = useFleet();

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | CollectionStatus>(
    "ALL"
  );
  const [periodView, setPeriodView] = useState<"daily" | "weekly" | "monthly">(
    "daily"
  );

  // Record Collection Modal state
  const [collectTarget, setCollectTarget] = useState<{
    settlement: FreightSettlement;
    dispatch?: DispatchRecord;
  } | null>(null);
  const [collectAmount, setCollectAmount] = useState("");
  const [collectDate, setCollectDate] = useState(getTodayISO());
  const [collectMethod, setCollectMethod] =
    useState<CollectionMethod>("Cash");
  const [collectRef, setCollectRef] = useState("");
  const [collectedByName, setCollectedByName] = useState("");
  const [collectRemarks, setCollectRemarks] = useState("");
  const [markReconciled, setMarkReconciled] = useState(false);

  // Authorized Adjustment Modal state
  const [adjustTarget, setAdjustTarget] = useState<{
    settlement: FreightSettlement;
    dispatch?: DispatchRecord;
  } | null>(null);
  const [adjActualCost, setAdjActualCost] = useState("");
  const [adjManualDelta, setAdjManualDelta] = useState("0");
  const [adjStatus, setAdjStatus] = useState<CollectionStatus>("Pending");
  const [adjReason, setAdjReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const financeAllowed = currentUser
    ? canViewInternalFinancials(currentUser.role)
    : false;
  const canWrite = currentUser ? canManageCollections(currentUser.role) : false;

  const dispatchMap = useMemo(
    () => new Map(dispatches.map((d) => [d.id, d])),
    [dispatches]
  );

  const joinedSettlements = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return settlements
      .map((s) => ({
        settlement: s,
        dispatch: dispatchMap.get(s.dispatch_id),
      }))
      .filter(({ settlement, dispatch }) => {
        if (dispatch?.status === "cancelled") return false;
        if (
          statusFilter !== "ALL" &&
          settlement.collection_status !== statusFilter
        ) {
          return false;
        }
        if (!q) return true;
        return (
          dispatch?.dispatch_number.toLowerCase().includes(q) ||
          dispatch?.voucher_number.toLowerCase().includes(q) ||
          dispatch?.vehicle_number.toLowerCase().includes(q) ||
          dispatch?.destination.toLowerCase().includes(q) ||
          dispatch?.customer_name.toLowerCase().includes(q) ||
          dispatch?.transport_agency_name.toLowerCase().includes(q)
        );
      });
  }, [dispatchMap, searchQuery, settlements, statusFilter]);

  const summaryTotals = useMemo(() => {
    return joinedSettlements.reduce(
      (acc, { settlement }) => {
        acc.customer += settlement.customer_freight;
        acc.actual += settlement.actual_transport_cost;
        acc.expected += settlement.expected_margin;
        acc.collected += settlement.amount_collected;
        acc.pending += settlement.pending_balance;
        return acc;
      },
      { customer: 0, actual: 0, expected: 0, collected: 0, pending: 0 }
    );
  }, [joinedSettlements]);

  // Daily / Weekly / Monthly Collection Period Report
  const periodReceipts = useMemo(() => {
    const today = new Date(`${getTodayISO()}T23:59:59`);
    return collections.filter((c) => {
      const cDate = new Date(`${c.collection_date}T12:00:00`);
      const diffDays =
        (today.getTime() - cDate.getTime()) / (1000 * 60 * 60 * 24);
      if (periodView === "daily") return c.collection_date === getTodayISO();
      if (periodView === "weekly") return diffDays >= -1 && diffDays <= 7;
      return diffDays >= -1 && diffDays <= 31;
    });
  }, [collections, periodView]);

  const financialAuditLogs = useMemo(
    () => auditLogs.filter((a) => a.is_financial),
    [auditLogs]
  );

  if (!financeAllowed) {
    return (
      <Card className="max-w-xl mx-auto mt-8 border-amber-300">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Lock className="h-5 w-5 text-[#C89B3C]" />
            Confidential Financial Module Restricted
          </CardTitle>
          <CardDescription>
            Internal transport costs, expected freight margins, and collection
            settlements are accessible only to{" "}
            <strong>Administrator</strong> and{" "}
            <strong>Accounts &amp; Finance</strong> roles.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const openCollectModal = (
    settlement: FreightSettlement,
    dispatch?: DispatchRecord
  ) => {
    setCollectTarget({ settlement, dispatch });
    setCollectAmount(
      String(settlement.pending_balance > 0 ? settlement.pending_balance : "")
    );
    setCollectDate(getTodayISO());
    setCollectMethod("Cash");
    setCollectRef("");
    setCollectedByName(currentUser?.full_name || "Accounts");
    setCollectRemarks("");
    setMarkReconciled(false);
  };

  const openAdjustModal = (
    settlement: FreightSettlement,
    dispatch?: DispatchRecord
  ) => {
    setAdjustTarget({ settlement, dispatch });
    setAdjActualCost(String(settlement.actual_transport_cost));
    setAdjManualDelta(String(settlement.manual_adjustment || 0));
    setAdjStatus(settlement.collection_status);
    setAdjReason("");
  };

  const handleRecordCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !collectTarget) return;
    setSubmitting(true);
    try {
      await recordMarginCollection({
        settlementId: collectTarget.settlement.id,
        amount: Number(collectAmount),
        collectionDate: collectDate,
        collectionMethod: collectMethod,
        referenceNumber: collectRef,
        collectedByName: collectedByName || currentUser.full_name,
        remarks: collectRemarks,
        markReconciled,
        actor: currentUser,
      });
      await refreshData();
      toast.success("Margin collection recorded and audit log updated.");
      setCollectTarget(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to record receipt");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !adjustTarget) return;
    setSubmitting(true);
    try {
      await adjustFreightSettlement({
        settlementId: adjustTarget.settlement.id,
        actualTransportCost: Number(adjActualCost) || 0,
        manualAdjustment: Number(adjManualDelta) || 0,
        collectionStatus: adjStatus,
        reason: adjReason,
        actor: currentUser,
      });
      await refreshData();
      toast.success("Freight settlement adjusted and logged to audit trail.");
      setAdjustTarget(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Adjustment failed");
    } finally {
      setSubmitting(false);
    }
  };

  const exportPeriodCollectionsCsv = () => {
    exportRowsToCsv(
      `NEOM-FLEET-Collections-${periodView}-${getTodayISO()}.csv`,
      [
        "Collection Date",
        "Dispatch ID",
        "Voucher Number",
        "Vehicle",
        "Route",
        "Method",
        "Reference",
        "Collected By",
        "Amount (INR)",
        "Remarks",
      ],
      periodReceipts.map((c) => {
        const d = dispatchMap.get(c.dispatch_id);
        return [
          c.collection_date,
          d?.dispatch_number || c.dispatch_id,
          d?.voucher_number || "",
          d?.vehicle_number || "",
          d ? `${d.loading_location} -> ${d.destination}` : "",
          c.collection_method,
          c.reference_number || "",
          c.collected_by_name,
          c.amount,
          c.remarks || "",
        ];
      })
    );
    toast.success(`Exported ${periodView} collection report CSV.`);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="rounded-2xl bg-[#0B1D3A] text-white p-5 border-b-4 border-[#C89B3C] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-widest text-[#E3BC63]">
              CONFIDENTIAL INTERNAL ACCOUNTS MODULE
            </span>
            <Badge className="bg-white/15 text-[#E3BC63] text-[10px]">
              <ShieldCheck className="h-3 w-3" /> Private Margin Ledger
            </Badge>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold mt-0.5">
            Freight Margin &amp; Collection Reconciliation
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 mt-0.5">
            Track expected margins, record verified cash/bank collections, and
            audit every settlement modification.
          </p>
        </div>
      </div>

      {/* KPI Totals Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-bold uppercase text-slate-500">
              Customer Freight
            </p>
            <p className="text-lg font-extrabold text-[#0B1D3A] mt-1">
              {formatINR(summaryTotals.customer)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-bold uppercase text-slate-500">
              Actual Transport Cost
            </p>
            <p className="text-lg font-extrabold text-slate-800 mt-1">
              {formatINR(summaryTotals.actual)}
            </p>
          </CardContent>
        </Card>
        <Card className="bg-[#0B1D3A] text-white">
          <CardContent className="p-4">
            <p className="text-[11px] font-bold uppercase text-[#E3BC63]">
              Expected Margin
            </p>
            <p className="text-lg font-black text-white mt-1">
              {formatINR(summaryTotals.expected)}
            </p>
          </CardContent>
        </Card>
        <Card className="border-emerald-200 bg-emerald-50/50">
          <CardContent className="p-4">
            <p className="text-[11px] font-bold uppercase text-emerald-700">
              Amount Collected
            </p>
            <p className="text-lg font-extrabold text-emerald-800 mt-1">
              {formatINR(summaryTotals.collected)}
            </p>
          </CardContent>
        </Card>
        <Card className="col-span-2 lg:col-span-1 border-amber-200 bg-amber-50/50">
          <CardContent className="p-4">
            <p className="text-[11px] font-bold uppercase text-amber-800">
              Pending Balance
            </p>
            <p className="text-lg font-extrabold text-amber-900 mt-1">
              {formatINR(summaryTotals.pending)}
            </p>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="settlements">
        <TabsList>
          <TabsTrigger value="settlements">
            Dispatch Margin Ledger ({joinedSettlements.length})
          </TabsTrigger>
          <TabsTrigger value="reports">
            Daily / Weekly / Monthly Collections
          </TabsTrigger>
          <TabsTrigger value="audit">
            Settlement Audit Log ({financialAuditLogs.length})
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: DISPATCH SETTLEMENTS */}
        <TabsContent value="settlements" className="space-y-4">
          <Card>
            <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-8 relative">
                <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-4" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by Dispatch ID, vehicle #, route, or transport agency..."
                  className="pl-10"
                />
              </div>
              <div className="sm:col-span-4">
                <select
                  aria-label="Filter collection status"
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(e.target.value as "ALL" | CollectionStatus)
                  }
                  className="flex h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800"
                >
                  {COLLECTION_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st === "ALL" ? "All Collection Statuses" : st}
                    </option>
                  ))}
                </select>
              </div>
            </CardContent>
          </Card>

          <div className="space-y-3">
            {joinedSettlements.length === 0 ? (
              <Card>
                <CardContent className="p-8 text-center text-xs text-slate-500">
                  No freight margin settlement records found yet. Settlements are
                  created automatically whenever a truck dispatch is booked.
                </CardContent>
              </Card>
            ) : (
              joinedSettlements.map(({ settlement, dispatch }) => (
              <Card
                key={settlement.id}
                className="hover:border-[#C89B3C] transition"
              >
                <CardContent className="p-4 sm:p-5 space-y-3">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-black text-[#0B1D3A]">
                          {dispatch?.dispatch_number || settlement.dispatch_id}
                        </span>
                        <span className="text-xs text-slate-500 font-semibold">
                          ({dispatch?.voucher_number})
                        </span>
                        <Badge variant="default">
                          {dispatch?.vehicle_number}
                        </Badge>
                        <Badge
                          variant={collectionBadgeVariant(
                            settlement.collection_status
                          )}
                        >
                          {settlement.collection_status}
                        </Badge>
                      </div>

                      <p className="text-sm font-bold text-slate-800 mt-1">
                        {dispatch?.loading_location} →{" "}
                        <span className="text-[#0B1D3A]">
                          {dispatch?.destination}
                        </span>
                      </p>

                      <p className="text-xs text-slate-500 mt-0.5">
                        Agency:{" "}
                        <strong>
                          {dispatch?.transport_agency_name || "Direct Driver"}
                        </strong>{" "}
                        • Customer: {dispatch?.customer_name} • Dispatch Date:{" "}
                        {formatDisplayDate(dispatch?.dispatch_date)}
                        {settlement.last_collection_date && (
                          <>
                            {" "}
                            • Last Receipt:{" "}
                            <strong>
                              {formatDisplayDate(
                                settlement.last_collection_date
                              )}
                            </strong>{" "}
                            ({settlement.last_collection_method} by{" "}
                            {settlement.last_collected_by_name})
                          </>
                        )}
                      </p>
                    </div>

                    {canWrite && (
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          size="sm"
                          variant="gold"
                          onClick={() => openCollectModal(settlement, dispatch)}
                        >
                          <PlusCircle className="h-3.5 w-3.5" />
                          Record Collection
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openAdjustModal(settlement, dispatch)}
                        >
                          <Settings2 className="h-3.5 w-3.5" />
                          Adjust / Status
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* 5 Financial Columns */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs">
                    <div>
                      <span className="text-slate-500 block">
                        Customer Freight
                      </span>
                      <span className="text-sm font-bold text-[#0B1D3A]">
                        {formatINR(settlement.customer_freight)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">
                        Actual Transport Cost
                      </span>
                      <span className="text-sm font-bold text-slate-800">
                        {formatINR(settlement.actual_transport_cost)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">
                        Expected Margin
                      </span>
                      <span className="text-sm font-extrabold text-[#0B1D3A]">
                        {formatINR(settlement.expected_margin)}
                        {settlement.manual_adjustment !== 0 && (
                          <span className="text-[10px] text-[#9A7120] ml-1">
                            (Adj{" "}
                            {settlement.manual_adjustment > 0 ? "+" : ""}
                            {formatINR(settlement.manual_adjustment)})
                          </span>
                        )}
                      </span>
                    </div>
                    <div>
                      <span className="text-emerald-700 block">
                        Amount Collected
                      </span>
                      <span className="text-sm font-extrabold text-emerald-700">
                        {formatINR(settlement.amount_collected)}
                      </span>
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <span className="text-amber-800 block">
                        Pending Balance
                      </span>
                      <span className="text-sm font-black text-amber-900">
                        {formatINR(settlement.pending_balance)}
                      </span>
                    </div>
                  </div>
                </CardContent>
              </Card>
              ))
            )}
          </div>
        </TabsContent>

        {/* TAB 2: DAILY, WEEKLY & MONTHLY COLLECTION REPORTS */}
        <TabsContent value="reports" className="space-y-4">
          <Card>
            <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Wallet className="h-4 w-4 text-[#C89B3C]" />
                  Collection Receipts Report ({periodView.toUpperCase()})
                </CardTitle>
                <CardDescription>
                  Total collected in selected window:{" "}
                  <strong className="text-emerald-700">
                    {formatINR(
                      periodReceipts.reduce((s, r) => s + r.amount, 0)
                    )}
                  </strong>{" "}
                  across {periodReceipts.length} receipt(s).
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-xl bg-slate-100 p-1">
                  {(["daily", "weekly", "monthly"] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPeriodView(p)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-bold capitalize cursor-pointer ${
                        periodView === p
                          ? "bg-[#0B1D3A] text-white"
                          : "text-slate-600"
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
                <Button
                  size="sm"
                  variant="gold"
                  onClick={exportPeriodCollectionsCsv}
                >
                  <Download className="h-3.5 w-3.5" />
                  Export CSV
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {periodReceipts.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">
                  No collection receipts recorded in this {periodView} period.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-xs">
                    <thead className="bg-[#0B1D3A] text-white">
                      <tr>
                        <th className="px-3 py-2.5 text-left">Date</th>
                        <th className="px-3 py-2.5 text-left">Dispatch / Vehicle</th>
                        <th className="px-3 py-2.5 text-left">Route</th>
                        <th className="px-3 py-2.5 text-left">Method & Ref</th>
                        <th className="px-3 py-2.5 text-left">Collected By</th>
                        <th className="px-3 py-2.5 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {periodReceipts.map((c) => {
                        const d = dispatchMap.get(c.dispatch_id);
                        return (
                          <tr key={c.id}>
                            <td className="px-3 py-2.5 font-medium">
                              {formatDisplayDate(c.collection_date)}
                            </td>
                            <td className="px-3 py-2.5 font-bold text-[#0B1D3A]">
                              {d?.dispatch_number} ({d?.vehicle_number})
                            </td>
                            <td className="px-3 py-2.5">
                              {d?.destination || "—"}
                            </td>
                            <td className="px-3 py-2.5">
                              <Badge variant="neutral">
                                {c.collection_method}
                              </Badge>
                              {c.reference_number && (
                                <span className="ml-1.5 text-slate-500">
                                  {c.reference_number}
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2.5">
                              {c.collected_by_name}
                            </td>
                            <td className="px-3 py-2.5 text-right font-extrabold text-emerald-700">
                              {formatINR(c.amount)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 3: IMMUTABLE SETTLEMENT AUDIT LOG */}
        <TabsContent value="audit" className="space-y-3">
          {financialAuditLogs.length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center text-xs text-slate-500">
                No financial settlement modifications or collection receipts
                logged yet.
              </CardContent>
            </Card>
          ) : (
            financialAuditLogs.map((log) => (
              <Card key={log.id}>
                <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <History className="h-3.5 w-3.5 text-[#C89B3C]" />
                      <span className="font-extrabold text-[#0B1D3A]">
                        {log.reference_code}
                      </span>
                      <Badge variant="neutral">{log.entity_type}</Badge>
                      <span className="text-slate-400">
                        {new Date(log.created_at).toLocaleString()}
                      </span>
                    </div>
                    <p className="font-semibold text-slate-800">{log.action}</p>
                    {log.reason && (
                      <p className="text-slate-600">
                        Reason: <em>&ldquo;{log.reason}&rdquo;</em>
                      </p>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-bold text-[#0B1D3A]">{log.actor_name}</p>
                    <p className="text-[11px] text-slate-500">
                      {getRoleLabel(log.actor_role)}
                    </p>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </TabsContent>
      </Tabs>

      {/* RECORD COLLECTION RECEIPT MODAL */}
      <Dialog
        open={Boolean(collectTarget)}
        onOpenChange={(open) => {
          if (!open) setCollectTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <IndianRupee className="h-5 w-5 text-[#C89B3C]" />
              Record Margin Collection —{" "}
              {collectTarget?.dispatch?.dispatch_number}
            </DialogTitle>
            <DialogDescription>
              Vehicle {collectTarget?.dispatch?.vehicle_number} • Expected
              Margin:{" "}
              <strong>
                {formatINR(collectTarget?.settlement.expected_margin)}
              </strong>{" "}
              • Pending:{" "}
              <strong>
                {formatINR(collectTarget?.settlement.pending_balance)}
              </strong>
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleRecordCollection} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="collectAmount">Amount Collected (INR) *</Label>
                <Input
                  id="collectAmount"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  step="0.01"
                  value={collectAmount}
                  onChange={(e) => setCollectAmount(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="collectDate">Collection Date *</Label>
                <Input
                  id="collectDate"
                  type="date"
                  value={collectDate}
                  onChange={(e) => setCollectDate(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="collectMethod">Collection Method *</Label>
                <select
                  id="collectMethod"
                  value={collectMethod}
                  onChange={(e) =>
                    setCollectMethod(e.target.value as CollectionMethod)
                  }
                  className="flex h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="collectedBy">Collected By Employee *</Label>
                <Input
                  id="collectedBy"
                  list="neom-emp-list"
                  value={collectedByName}
                  onChange={(e) => setCollectedByName(e.target.value)}
                  required
                />
                <datalist id="neom-emp-list">
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.full_name} />
                  ))}
                </datalist>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="collectRef">
                Bank UTR / Cash Voucher Reference
              </Label>
              <Input
                id="collectRef"
                value={collectRef}
                onChange={(e) => setCollectRef(e.target.value)}
                placeholder="e.g. UTR635519820411 or Cash Slip #104"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="collectRemarks">Settlement Remarks</Label>
              <Input
                id="collectRemarks"
                value={collectRemarks}
                onChange={(e) => setCollectRemarks(e.target.value)}
                placeholder="Notes for Accounts audit log..."
              />
            </div>

            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={markReconciled}
                onChange={(e) => setMarkReconciled(e.target.checked)}
                className="h-4 w-4 accent-[#0B1D3A]"
              />
              Mark settlement status as Reconciled
            </label>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCollectTarget(null)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="gold" disabled={submitting}>
                Save Collection Receipt
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* AUTHORIZED SETTLEMENT ADJUSTMENT MODAL */}
      <Dialog
        open={Boolean(adjustTarget)}
        onOpenChange={(open) => {
          if (!open) setAdjustTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Authorized Settlement Modification —{" "}
              {adjustTarget?.dispatch?.dispatch_number}
            </DialogTitle>
            <DialogDescription>
              Customer Freight:{" "}
              <strong>
                {formatINR(adjustTarget?.settlement.customer_freight)}
              </strong>
              . Every modification requires a reason and records a permanent
              audit trail entry.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveAdjustment} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="adjActualCost">
                  Actual Transport Cost (INR)
                </Label>
                <Input
                  id="adjActualCost"
                  type="number"
                  inputMode="numeric"
                  value={adjActualCost}
                  onChange={(e) => setAdjActualCost(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="adjManualDelta">
                  Manual Margin Adjustment (+ / -)
                </Label>
                <Input
                  id="adjManualDelta"
                  type="number"
                  inputMode="numeric"
                  value={adjManualDelta}
                  onChange={(e) => setAdjManualDelta(e.target.value)}
                />
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs flex items-center justify-between">
              <span>Recalculated Expected Margin:</span>
              <strong className="text-base text-[#0B1D3A]">
                {formatINR(
                  calculateFreightMargin(
                    adjustTarget?.settlement.customer_freight || 0,
                    Number(adjActualCost) || 0,
                    Number(adjManualDelta) || 0
                  )
                )}
              </strong>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="adjStatus">Collection Status</Label>
              <select
                id="adjStatus"
                value={adjStatus}
                onChange={(e) =>
                  setAdjStatus(e.target.value as CollectionStatus)
                }
                className="flex h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm"
              >
                {(
                  [
                    "Pending",
                    "Partially collected",
                    "Fully collected",
                    "Reconciled",
                    "Disputed",
                  ] as CollectionStatus[]
                ).map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="adjReasonModal">
                Mandatory Authorization Reason *
              </Label>
              <Input
                id="adjReasonModal"
                value={adjReason}
                onChange={(e) => setAdjReason(e.target.value)}
                placeholder="Explain rate revision, halting allowance, or dispute..."
                required
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setAdjustTarget(null)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="gold" disabled={submitting}>
                Authorize &amp; Log Modification
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
