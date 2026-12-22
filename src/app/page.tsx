"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  FileText,
  IndianRupee,
  Lock,
  PlusCircle,
  TrendingUp,
  Truck,
  Wallet,
} from "lucide-react";
import { useFleet } from "@/context/fleet-context";
import {
  canCreateOrEditDispatch,
  canViewInternalFinancials,
  formatDisplayDate,
  formatINR,
  formatNumberIN,
} from "@/lib/format";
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
import type { VoucherRecord } from "@/types/fleet";

export default function DashboardPage() {
  const { currentUser, dispatches, vouchers, settlements, metrics } =
    useFleet();
  const [previewVoucher, setPreviewVoucher] = useState<VoucherRecord | null>(
    null
  );

  const financeAllowed = currentUser
    ? canViewInternalFinancials(currentUser.role)
    : false;
  const canCreate = currentUser
    ? canCreateOrEditDispatch(currentUser.role)
    : false;

  const latestVoucherMap = useMemo(() => {
    const map = new Map<string, VoucherRecord>();
    for (const v of vouchers) {
      if (v.is_latest) map.set(v.dispatch_id, v);
    }
    return map;
  }, [vouchers]);

  const settlementMap = useMemo(() => {
    return new Map(settlements.map((s) => [s.dispatch_id, s]));
  }, [settlements]);

  const pendingVoucherDispatches = useMemo(() => {
    return dispatches.filter((d) => {
      if (d.status === "cancelled") return false;
      const lv = latestVoucherMap.get(d.id);
      return !lv || lv.status === "Draft";
    });
  }, [dispatches, latestVoucherMap]);

  const pendingCollectionItems = useMemo(() => {
    if (!financeAllowed) return [];
    return settlements
      .filter(
        (s) =>
          s.pending_balance > 0 &&
          s.collection_status !== "Reconciled"
      )
      .map((s) => ({
        settlement: s,
        dispatch: dispatches.find((d) => d.id === s.dispatch_id),
      }))
      .filter((x) => x.dispatch && x.dispatch.status !== "cancelled");
  }, [dispatches, financeAllowed, settlements]);

  return (
    <div className="space-y-6">
      {/* Executive Top Hero Banner */}
      <div className="lf-hero text-white p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="min-h-8 leading-4 text-[11px] font-bold uppercase tracking-widest text-[#E3BC63]">
              LORRYFLEET • INTERSTATE DISPATCH COMMAND
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
            Fleet Operations Dashboard
          </h1>
          <p className="text-xs sm:text-sm text-slate-300">
            Live dispatches, A4 lorry hire vouchers & reconciliation for{" "}
            <strong className="text-white">
              {formatDisplayDate(metrics.todayDate)}
            </strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canCreate && (
            <Button asChild variant="gold" size="lg" className="w-full sm:w-auto">
              <Link href="/dispatch/new">
                <PlusCircle className="h-5 w-5" />
                Quick Create Dispatch
              </Link>
            </Button>
          )}
          <Button
            asChild
            variant="outline"
            size="lg"
            className="w-full sm:w-auto bg-white/10 text-white border-white/20 hover:bg-white/20 hover:text-white"
          >
            <Link href="/vouchers">
              <FileText className="h-4 w-4" />
              All Vouchers
            </Link>
          </Button>
        </div>
      </div>

      {/* ===================================================================
          OPERATIONAL KPI CARDS (4 Required Operational Metrics)
      =================================================================== */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <Card className="border-l-4 border-l-[#0B1D3A]">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Today&apos;s Trucks Booked
              </span>
              <div className="h-9 w-9 rounded-xl bg-[#0B1D3A]/10 text-[#0B1D3A] flex items-center justify-center">
                <Truck className="h-4 w-4" />
              </div>
            </div>
            <p className="text-2xl sm:text-3xl font-black text-[#0B1D3A] mt-2">
              {metrics.todaysTrucksBooked}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              Booked for {formatDisplayDate(metrics.todayDate)}
            </p>
          </CardContent>
        </Card>

        <Card className="border-l-4 border-l-emerald-600">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Trucks Dispatched
              </span>
              <div className="h-9 w-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <CheckCircle2 className="h-4 w-4" />
              </div>
            </div>
            <p className="text-2xl sm:text-3xl font-black text-emerald-700 mt-2">
              {metrics.trucksDispatched}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              Active interstate movements
            </p>
          </CardContent>
        </Card>

        <Card className="border-l-4 border-l-[#C89B3C]">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Vouchers Generated
              </span>
              <div className="h-9 w-9 rounded-xl bg-amber-50 text-[#9A7120] flex items-center justify-center">
                <FileText className="h-4 w-4" />
              </div>
            </div>
            <p className="text-2xl sm:text-3xl font-black text-[#0B1D3A] mt-2">
              {metrics.vouchersGenerated}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              Issued A4 lorry hire vouchers
            </p>
          </CardContent>
        </Card>

        <Card className="border-l-4 border-l-amber-500">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Vouchers Pending
              </span>
              <div className="h-9 w-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
                <Clock className="h-4 w-4" />
              </div>
            </div>
            <p className="text-2xl sm:text-3xl font-black text-amber-700 mt-2">
              {metrics.vouchersPending}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              Drafts awaiting final PDF issue
            </p>
          </CardContent>
        </Card>
      </div>

      {/* ===================================================================
          FINANCIAL SUMMARY STRIP (5 Required Freight & Margin Metrics)
      =================================================================== */}
      <Card>
        <CardHeader className="pb-3 flex flex-row items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <IndianRupee className="h-4 w-4 text-[#C89B3C]" />
              Freight & Internal Margin Summary
            </CardTitle>
            <CardDescription>
              {financeAllowed
                ? "Private internal reconciliation across Customer Freight, Actual Transport Cost, and Margin Collections."
                : "Customer-facing freight total. Internal transport cost and freight margin are restricted to Administrator & Accounts roles."}
            </CardDescription>
          </div>
          {financeAllowed ? (
            <Badge variant="gold">Authorized Internal View</Badge>
          ) : (
            <Badge variant="neutral">
              <Lock className="h-3 w-3" /> Restricted Role
            </Badge>
          )}
        </CardHeader>
        <CardContent>
          {financeAllowed ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
                <p className="min-h-8 leading-4 text-[11px] font-bold uppercase text-slate-500">
                  Total Customer Freight
                </p>
                <p className="text-xl font-extrabold text-[#0B1D3A] mt-1">
                  {formatINR(metrics.totalCustomerFreight)}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Shown on vouchers
                </p>
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
                <p className="min-h-8 leading-4 text-[11px] font-bold uppercase text-slate-500">
                  Total Actual Transport Cost
                </p>
                <p className="text-xl font-extrabold text-slate-800 mt-1">
                  {formatINR(metrics.totalActualTransportCost)}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Private agency/driver rate
                </p>
              </div>

              <div className="rounded-xl bg-[#0B1D3A] text-white p-4">
                <p className="min-h-8 leading-4 text-[11px] font-bold uppercase text-[#E3BC63] flex items-start gap-1">
                  <TrendingUp className="h-3.5 w-3.5" />
                  Total Freight Margin
                </p>
                <p className="text-xl font-black text-white mt-1">
                  {formatINR(metrics.totalFreightMargin)}
                </p>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  Customer − Actual Cost
                </p>
              </div>

              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4">
                <p className="min-h-8 leading-4 text-[11px] font-bold uppercase text-emerald-700 flex items-start gap-1">
                  <Wallet className="h-3.5 w-3.5" />
                  Margin Collected
                </p>
                <p className="text-xl font-extrabold text-emerald-800 mt-1">
                  {formatINR(metrics.marginCollected)}
                </p>
                <p className="text-[11px] text-emerald-700/80 mt-0.5">
                  Verified cash/bank receipts
                </p>
              </div>

              <div className="rounded-xl bg-amber-50 border border-amber-200 p-4">
                <p className="min-h-8 leading-4 text-[11px] font-bold uppercase text-amber-800">
                  Margin Pending Collection
                </p>
                <p className="text-xl font-extrabold text-amber-900 mt-1">
                  {formatINR(metrics.marginPendingCollection)}
                </p>
                <p className="text-[11px] text-amber-800/80 mt-0.5">
                  Requires settlement receipt
                </p>
              </div>
            </div>
          ) : (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase text-slate-500">
                  Total Customer Lorry Hire Freight
                </p>
                <p className="text-2xl font-extrabold text-[#0B1D3A] mt-1">
                  {formatINR(metrics.totalCustomerFreight)}
                </p>
              </div>
              <p className="text-xs text-slate-500 max-w-md">
                Internal actual transport costs and freight margin totals are
                strictly hidden for your current role.
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ===================================================================
          ALERTS ROW: Pending Voucher Alerts + Pending Collection Alerts
      =================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Pending Voucher Alerts */}
        <Card className="border-amber-200">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-amber-900">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                Pending Voucher Alerts ({pendingVoucherDispatches.length})
              </CardTitle>
              <Link
                href="/vouchers"
                className="text-xs font-bold text-[#0B1D3A] hover:underline flex items-center gap-1"
              >
                Manage <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <CardDescription>
              Booked trucks awaiting official Lorry Hire Voucher PDF generation.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {pendingVoucherDispatches.length === 0 ? (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs text-emerald-800 font-medium">
                All active truck dispatches have generated Lorry Hire Vouchers.
              </div>
            ) : (
              pendingVoucherDispatches.slice(0, 4).map((d) => {
                const lv = latestVoucherMap.get(d.id);
                return (
                  <div
                    key={d.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/50 p-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-[#0B1D3A] truncate">
                        {d.voucher_number} • {d.vehicle_number}
                      </p>
                      <p className="text-xs text-slate-600 truncate">
                        {d.customer_name} → {d.destination}
                      </p>
                    </div>
                    {lv ? (
                      <Button
                        size="sm"
                        variant="gold"
                        onClick={() => setPreviewVoucher(lv)}
                      >
                        Issue PDF
                      </Button>
                    ) : (
                      <Button asChild size="sm" variant="gold">
                        <Link href={`/dispatch/new?edit=${d.id}`}>
                          Complete
                        </Link>
                      </Button>
                    )}
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        {/* Pending Collection Alerts */}
        <Card className="border-slate-200">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <Wallet className="h-4 w-4 text-[#C89B3C]" />
                Pending Collection Alerts (
                {financeAllowed ? pendingCollectionItems.length : "Restricted"})
              </CardTitle>
              {financeAllowed && (
                <Link
                  href="/collections"
                  className="text-xs font-bold text-[#0B1D3A] hover:underline flex items-center gap-1"
                >
                  Collect <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              )}
            </div>
            <CardDescription>
              Unsettled freight margins awaiting agency/driver payment receipt.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {!financeAllowed ? (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs text-slate-600 flex items-center gap-2">
                <Lock className="h-4 w-4 text-slate-400 shrink-0" />
                Switch to Administrator or Accounts role to monitor pending
                freight margin collections.
              </div>
            ) : pendingCollectionItems.length === 0 ? (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs text-emerald-800 font-medium">
                All expected freight margins are collected and reconciled.
              </div>
            ) : (
              pendingCollectionItems.slice(0, 4).map(({ settlement, dispatch }) => (
                <div
                  key={settlement.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-xs font-extrabold text-[#0B1D3A]">
                        {dispatch?.voucher_number} • {dispatch?.vehicle_number}
                      </p>
                      <Badge variant="warning">
                        {settlement.collection_status}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-600 truncate mt-0.5">
                      {dispatch?.transport_agency_name || dispatch?.driver_name} •{" "}
                      {dispatch?.destination}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-black text-amber-800">
                      {formatINR(settlement.pending_balance)}
                    </p>
                    <Link
                      href="/collections"
                      className="text-[11px] font-bold text-[#0B1D3A] underline"
                    >
                      Settle Now
                    </Link>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* ===================================================================
          RECENT DISPATCH LIST (Live Database Records)
      =================================================================== */}
      <Card>
        <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <CardTitle>Recent Truck Dispatches</CardTitle>
            <CardDescription>
              Tap any record to preview/print its A4 Lorry Hire Voucher, inspect
              release checklist, or duplicate as a new draft.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href="/dispatch-control">
                <ClipboardCheck className="h-4 w-4" />
                Release Control
              </Link>
            </Button>
            {canCreate && (
              <Button asChild variant="default" size="sm">
                <Link href="/dispatch/new">
                  <PlusCircle className="h-4 w-4" />
                  New Dispatch
                </Link>
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          {dispatches.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-8 text-center space-y-3">
              <div className="mx-auto h-12 w-12 rounded-2xl bg-[#0B1D3A]/10 text-[#0B1D3A] flex items-center justify-center">
                <Truck className="h-6 w-6" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-bold text-[#0B1D3A]">
                  No Truck Dispatches Recorded Yet
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Tap the New Dispatch button or the center + button on mobile
                  to book your first truck and generate an A4 Lorry Hire Voucher.
                </p>
              </div>
              {canCreate && (
                <Button asChild variant="gold" size="default">
                  <Link href="/dispatch/new">
                    <PlusCircle className="h-4 w-4" />
                    Create First Dispatch
                  </Link>
                </Button>
              )}
            </div>
          ) : (
            dispatches.map((d) => {
              const lv = latestVoucherMap.get(d.id);
              const settlement = settlementMap.get(d.id);
              return (
                <div
                  key={d.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 hover:border-[#C89B3C] transition shadow-2xs"
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <span className="text-sm font-black text-[#0B1D3A]">
                          {d.voucher_number}
                        </span>
                        <span className="text-xs font-semibold text-slate-400">
                          ({d.dispatch_number})
                        </span>
                        <Badge variant="default">{d.vehicle_number}</Badge>
                        <Badge
                          variant={
                            d.release_status === "RELEASED"
                              ? "success"
                              : "warning"
                          }
                        >
                          {d.release_status}
                        </Badge>
                        {lv && (
                          <Badge variant="gold">
                            Voucher: {lv.status}
                            {lv.version > 1 ? ` (v${lv.version})` : ""}
                          </Badge>
                        )}
                      </div>

                      <p className="text-sm font-bold text-slate-800 break-words">
                        {d.customer_name}{" "}
                        <span className="text-slate-400 font-normal">•</span>{" "}
                        <span className="text-xs font-medium text-slate-600">
                          {d.loading_location} →{" "}
                          <strong className="text-[#0B1D3A]">
                            {d.destination}
                          </strong>
                        </span>
                      </p>

                      <p className="text-xs text-slate-500 break-words">
                        {formatDisplayDate(d.dispatch_date)} • Driver:{" "}
                        <strong className="text-slate-700">
                          {d.driver_name}
                        </strong>{" "}
                        ({d.driver_mobile}) • {d.material_summary} •{" "}
                        <strong>{formatNumberIN(d.total_sheets)} sheets</strong>{" "}
                        ({d.total_weight_mt} MT)
                      </p>
                    </div>

                    {/* Financial & Action Strip */}
                    <div className="flex flex-wrap items-center justify-between lg:justify-end gap-3 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                      <div className="flex items-center gap-4">
                        <div>
                          <span className="block text-[10px] font-bold uppercase text-slate-400">
                            Customer Freight
                          </span>
                          <span className="text-sm font-extrabold text-[#0B1D3A]">
                            {formatINR(d.customer_freight)}
                          </span>
                        </div>

                        {financeAllowed && settlement && (
                          <>
                            <div>
                              <span className="block text-[10px] font-bold uppercase text-slate-400">
                                Actual Cost
                              </span>
                              <span className="text-sm font-bold text-slate-700">
                                {formatINR(settlement.actual_transport_cost)}
                              </span>
                            </div>
                            <div>
                              <span className="block text-[10px] font-bold uppercase text-[#9A7120]">
                                Margin
                              </span>
                              <span className="text-sm font-extrabold text-emerald-700">
                                {formatINR(settlement.expected_margin)}
                              </span>
                            </div>
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        {lv && (
                          <Button
                            size="sm"
                            variant="gold"
                            onClick={() => setPreviewVoucher(lv)}
                          >
                            <FileText className="h-3.5 w-3.5" />
                            Voucher PDF
                          </Button>
                        )}
                        {canCreate && (
                          <Button asChild size="sm" variant="outline">
                            <Link
                              href={`/dispatch/new?duplicate=${d.id}`}
                              title="Duplicate as new draft"
                            >
                              <Copy className="h-3.5 w-3.5" />
                              Duplicate
                            </Link>
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      <VoucherPreviewModal
        voucher={previewVoucher}
        open={Boolean(previewVoucher)}
        onOpenChange={(open) => {
          if (!open) setPreviewVoucher(null);
        }}
      />
    </div>
  );
}
