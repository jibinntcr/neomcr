"use client";

import React, { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Copy,
  Download,
  Edit3,
  Eye,
  FileText,
  History,
  MessageCircle,
  Printer,
  Search,
  Sparkles,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { useFleet } from "@/context/fleet-context";
import {
  canCreateOrEditDispatch,
  formatDisplayDate,
  formatINR,
  formatNumberIN,
  getTodayISO,
} from "@/lib/format";
import { updateVoucherStatus } from "@/lib/repository";
import { searchVouchersBM25 } from "@/lib/search-engine";
import {
  downloadVoucherPdf,
  printVoucherPdf,
  shareVoucherViaWhatsApp,
} from "@/lib/voucher-pdf";
import { HighlightText } from "@/components/search/highlight-text";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { VoucherRecord, VoucherStatus } from "@/types/fleet";

const VOUCHER_STATUSES: Array<"ALL" | VoucherStatus> = [
  "ALL",
  "Draft",
  "Generated",
  "Shared",
  "Printed",
  "Dispatched",
  "Cancelled",
];

function statusBadgeVariant(status: VoucherStatus) {
  switch (status) {
    case "Generated":
      return "default";
    case "Shared":
      return "info";
    case "Printed":
      return "gold";
    case "Dispatched":
      return "success";
    case "Cancelled":
      return "danger";
    default:
      return "warning";
  }
}

function VouchersScreenContent() {
  const searchParams = useSearchParams();
  const initialQuery = searchParams.get("q") || "";

  const { dataMode, currentUser, vouchers, refreshData } = useFleet();
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [dateFilter, setDateFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | VoucherStatus>("ALL");
  const [previewVoucher, setPreviewVoucher] = useState<VoucherRecord | null>(
    null
  );
  const [historyVoucherNumber, setHistoryVoucherNumber] = useState<
    string | null
  >(null);

  const canManage = currentUser
    ? canCreateOrEditDispatch(currentUser.role)
    : false;

  // Group all versions by voucher_number for immutable version history access
  const versionsByVoucherNumber = useMemo(() => {
    const map = new Map<string, VoucherRecord[]>();
    for (const v of vouchers) {
      const list = map.get(v.voucher_number) || [];
      list.push(v);
      list.sort((a, b) => b.version - a.version);
      map.set(v.voucher_number, list);
    }
    return map;
  }, [vouchers]);

  const latestVouchers = useMemo(
    () => vouchers.filter((v) => v.is_latest),
    [vouchers]
  );

  // BM25 Okapi + Levenshtein Fuzzy + Compact Plate Search Engine
  const searchResult = useMemo(() => {
    return searchVouchersBM25({
      vouchers: latestVouchers,
      query: searchQuery,
      statusFilter,
      dateFrom: dateFilter || undefined,
      dateTo: dateFilter || undefined,
    });
  }, [dateFilter, latestVouchers, searchQuery, statusFilter]);

  const handleQuickDownload = async (v: VoucherRecord) => {
    await downloadVoucherPdf(v);
    if (canManage && currentUser && v.status === "Draft") {
      await updateVoucherStatus({
        voucherId: v.id,
        status: "Generated",
        actor: currentUser,
        note: "Downloaded PDF voucher",
      });
      await refreshData();
    }
    toast.success(`Downloaded ${v.voucher_number} (v${v.version}) PDF.`);
  };

  const handleQuickReprint = async (v: VoucherRecord) => {
    await printVoucherPdf(v);
    if (
      canManage &&
      currentUser &&
      v.status !== "Dispatched" &&
      v.status !== "Cancelled"
    ) {
      await updateVoucherStatus({
        voucherId: v.id,
        status: "Printed",
        actor: currentUser,
        note: "Reprinted A4 voucher",
      });
      await refreshData();
    }
    toast.success(`Sent ${v.voucher_number} to A4 print view.`);
  };

  const handleQuickWhatsApp = async (v: VoucherRecord) => {
    await shareVoucherViaWhatsApp(v);
    if (
      canManage &&
      currentUser &&
      v.status !== "Dispatched" &&
      v.status !== "Cancelled"
    ) {
      await updateVoucherStatus({
        voucherId: v.id,
        status: "Shared",
        actor: currentUser,
        note: "Shared voucher via WhatsApp",
      });
      await refreshData();
    }
  };

  const handleStatusChange = async (
    v: VoucherRecord,
    nextStatus: VoucherStatus
  ) => {
    if (!currentUser || !canManage) return;
    try {
      await updateVoucherStatus({
        voucherId: v.id,
        status: nextStatus,
        actor: currentUser,
      });
      await refreshData();
      toast.success(`${v.voucher_number} marked as ${nextStatus}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Status update failed");
    }
  };

  const versionHistoryList = historyVoucherNumber
    ? versionsByVoucherNumber.get(historyVoucherNumber) || []
    : [];

  const hasFilters = Boolean(
    searchQuery.trim() || dateFilter || statusFilter !== "ALL"
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="rounded-2xl bg-[#0B1D3A] text-white p-5 border-b-4 border-[#C89B3C]">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-widest text-[#E3BC63]">
            CUSTOMER-SAFE LORRY HIRE DOCUMENTS
          </span>
          <h1 className="text-xl sm:text-2xl font-extrabold mt-0.5">
            Lorry Hire Voucher Ledger
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 mt-0.5">
            Instant BM25 &amp; fuzzy search across voucher #, vehicle plates,
            customers, routes, and immutable version history.
          </p>
        </div>
      </div>

      {/* Upgraded BM25 + Fuzzy Trigram Search & Filter Bar */}
      <Card>
        <CardContent className="p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-6 relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-4" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search voucher #, plate (kl07ab1234), customer, city, driver..."
                className="pl-10 pr-9"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search query"
                  className="absolute right-3 top-3.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <XCircle className="h-5 w-5" />
                </button>
              )}
            </div>

            <div className="sm:col-span-3 flex items-center gap-1.5">
              <Input
                type="date"
                aria-label="Filter by voucher date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="flex-1"
              />
              <Button
                type="button"
                variant={dateFilter === getTodayISO() ? "default" : "outline"}
                size="sm"
                className="h-12 px-2.5 shrink-0"
                onClick={() =>
                  setDateFilter((prev) =>
                    prev === getTodayISO() ? "" : getTodayISO()
                  )
                }
              >
                Today
              </Button>
            </div>

            <div className="sm:col-span-3 flex items-center gap-2">
              <select
                aria-label="Filter by voucher status"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as "ALL" | VoucherStatus)
                }
                className="flex h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800"
              >
                {VOUCHER_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st === "ALL" ? "All Statuses" : st}
                  </option>
                ))}
              </select>

              {hasFilters && (
                <Button
                  variant="ghost"
                  size="icon"
                  title="Reset all filters"
                  onClick={() => {
                    setSearchQuery("");
                    setDateFilter("");
                    setStatusFilter("ALL");
                  }}
                >
                  <XCircle className="h-5 w-5 text-slate-500" />
                </Button>
              )}
            </div>
          </div>

          {/* Search Engine Telemetry & Operator Hints */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-500 border-t border-slate-100">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#0B1D3A]">
              <Sparkles className="h-3.5 w-3.5 text-[#C89B3C]" />
              {dataMode === "postgres"
                ? "PostgreSQL pg_trgm + BM25 Fuzzy Index"
                : "BM25 + Fuzzy Typo-Tolerant Index"}
              <span className="font-normal text-slate-500">
                • {searchResult.hits.length} result(s)
                {searchQuery.trim() ? ` (${searchResult.elapsedMs} ms)` : ""}
              </span>
            </span>
            <span className="text-slate-400">
              Supports unhyphenated plates (<code>kl07ab1234</code>), typos (
              <code>hydrabad</code>), and filters (<code>min:40000</code>,{" "}
              <code>route:pune</code>)
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Voucher Results */}
      <div className="space-y-3">
        {searchResult.hits.length === 0 ? (
          <Card>
            <CardContent className="p-8 text-center text-sm text-slate-500">
              {latestVouchers.length === 0
                ? "No Lorry Hire Vouchers generated yet. Book a dispatch to issue your first voucher."
                : "No Lorry Hire Vouchers matched your search query or date filter."}
            </CardContent>
          </Card>
        ) : (
          searchResult.hits.map(({ voucher: v, matchedFields }) => {
            const allVersions =
              versionsByVoucherNumber.get(v.voucher_number) || [v];
            return (
              <Card
                key={v.id}
                className="hover:border-[#C89B3C] transition shadow-2xs"
              >
                <CardContent className="p-4 sm:p-5">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    {/* Left Info */}
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <HighlightText
                          text={v.voucher_number}
                          query={searchResult.parsed.freeText}
                          className="text-base font-black text-[#0B1D3A]"
                        />
                        <Badge variant={statusBadgeVariant(v.status)}>
                          {v.status}
                        </Badge>
                        <Badge variant="neutral">
                          <HighlightText
                            text={v.vehicle_number}
                            query={searchResult.parsed.freeText}
                          />
                        </Badge>
                        {matchedFields.length > 0 && (
                          <Badge variant="gold" className="text-[10px]">
                            Matched: {matchedFields.join(", ")}
                          </Badge>
                        )}
                        {allVersions.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setHistoryVoucherNumber(v.voucher_number)
                            }
                            className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-[#7A5913] px-2.5 py-0.5 text-xs font-bold hover:bg-amber-200 cursor-pointer"
                          >
                            <History className="h-3 w-3" />
                            v{v.version} ({allVersions.length} versions)
                          </button>
                        )}
                      </div>

                      <p className="text-sm font-bold text-slate-900">
                        <HighlightText
                          text={v.customer_name}
                          query={searchResult.parsed.freeText}
                        />{" "}
                        <span className="text-slate-400 font-normal">•</span>{" "}
                        <span className="text-xs font-medium text-slate-600">
                          <HighlightText
                            text={v.loading_location}
                            query={searchResult.parsed.freeText}
                          />{" "}
                          →{" "}
                          <strong className="text-[#0B1D3A]">
                            <HighlightText
                              text={v.destination}
                              query={searchResult.parsed.freeText}
                            />
                          </strong>
                        </span>
                      </p>

                      <p className="text-xs text-slate-500">
                        Date:{" "}
                        <strong className="text-slate-700">
                          {formatDisplayDate(v.voucher_date)}
                        </strong>{" "}
                        • Driver:{" "}
                        <HighlightText
                          text={v.driver_name}
                          query={searchResult.parsed.freeText}
                        />{" "}
                        (
                        <HighlightText
                          text={v.driver_mobile}
                          query={searchResult.parsed.freeText}
                        />
                        ) •{" "}
                        <HighlightText
                          text={v.material_description}
                          query={searchResult.parsed.freeText}
                        />{" "}
                        ({formatNumberIN(v.total_sheets)} sheets,{" "}
                        {v.total_weight_mt} MT)
                      </p>
                    </div>

                    {/* Right Customer Freight + Actions */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between lg:justify-end gap-3 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                      <div className="sm:text-right">
                        <span className="block text-[10px] font-bold uppercase text-slate-400">
                          Lorry Hire Freight
                        </span>
                        <span className="text-lg font-black text-[#0B1D3A]">
                          {formatINR(v.lorry_hire_amount)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="gold"
                          onClick={() => setPreviewVoucher(v)}
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Preview PDF
                        </Button>

                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleQuickReprint(v)}
                          title="Reprint A4 voucher"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          Print
                        </Button>

                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleQuickDownload(v)}
                          title="Download A4 PDF"
                        >
                          <Download className="h-3.5 w-3.5" />
                          PDF
                        </Button>

                        <Button
                          size="sm"
                          variant="emerald"
                          onClick={() => handleQuickWhatsApp(v)}
                          title="Share via WhatsApp"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                        </Button>

                        {canManage && (
                          <>
                            <Button
                              asChild
                              size="sm"
                              variant="outline"
                              title="Edit & issue new version (preserves history)"
                            >
                              <Link href={`/dispatch/new?edit=${v.dispatch_id}`}>
                                <Edit3 className="h-3.5 w-3.5" />
                              </Link>
                            </Button>

                            <Button
                              asChild
                              size="sm"
                              variant="outline"
                              title="Duplicate as new draft dispatch"
                            >
                              <Link
                                href={`/dispatch/new?duplicate=${v.dispatch_id}`}
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </Link>
                            </Button>

                            <select
                              aria-label={`Change status for ${v.voucher_number}`}
                              value={v.status}
                              onChange={(e) =>
                                handleStatusChange(
                                  v,
                                  e.target.value as VoucherStatus
                                )
                              }
                              className="h-9 rounded-lg border border-slate-300 bg-slate-50 px-2 text-xs font-semibold text-slate-700 cursor-pointer"
                            >
                              {(
                                [
                                  "Draft",
                                  "Generated",
                                  "Shared",
                                  "Printed",
                                  "Dispatched",
                                  "Cancelled",
                                ] as VoucherStatus[]
                              ).map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                          </>
                        )}

                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setHistoryVoucherNumber(v.voucher_number)
                          }
                          title="View immutable version history"
                        >
                          <History className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })
        )}
      </div>

      {/* Voucher Preview & Action Modal */}
      <VoucherPreviewModal
        voucher={previewVoucher}
        open={Boolean(previewVoucher)}
        onOpenChange={(open) => {
          if (!open) setPreviewVoucher(null);
        }}
      />

      {/* Immutable Version History Modal */}
      <Dialog
        open={Boolean(historyVoucherNumber)}
        onOpenChange={(open) => {
          if (!open) setHistoryVoucherNumber(null);
        }}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-[#C89B3C]" />
              Voucher Version History — {historyVoucherNumber}
            </DialogTitle>
            <DialogDescription>
              Issued vouchers are never silently overwritten. Every edit after
              issuance creates a numbered revision preserving prior copies.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            {versionHistoryList.map((ver) => (
              <Card key={ver.id} className="bg-slate-50">
                <CardHeader className="p-3.5 pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm flex items-center gap-2">
                      Version {ver.version}
                      {ver.is_latest && (
                        <Badge variant="gold">Current Latest</Badge>
                      )}
                      <Badge variant={statusBadgeVariant(ver.status)}>
                        {ver.status}
                      </Badge>
                    </CardTitle>
                    <span className="text-sm font-black text-[#0B1D3A]">
                      {formatINR(ver.lorry_hire_amount)}
                    </span>
                  </div>
                  <CardDescription>
                    Issued {new Date(ver.generated_at).toLocaleString()} by{" "}
                    {ver.generated_by_name || "Operator"} •{" "}
                    {ver.change_note || "Snapshot"}
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-3.5 pt-1 flex items-center justify-between text-xs text-slate-600">
                  <span>
                    {ver.vehicle_number} • {ver.customer_name} →{" "}
                    {ver.destination}
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setHistoryVoucherNumber(null);
                        setPreviewVoucher(ver);
                      }}
                    >
                      Preview
                    </Button>
                    <Button
                      size="sm"
                      variant="default"
                      onClick={() => downloadVoucherPdf(ver)}
                    >
                      <Download className="h-3.5 w-3.5" />
                      PDF v{ver.version}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function VouchersPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm text-slate-500">
          Loading vouchers...
        </div>
      }
    >
      <VouchersScreenContent />
    </Suspense>
  );
}
