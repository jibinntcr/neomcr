"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Building2,
  FileText,
  IndianRupee,
  Search,
  Sparkles,
  Truck,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { useFleet } from "@/context/fleet-context";
import { canViewInternalFinancials } from "@/lib/format";
import { runGlobalOmnisearch, type GlobalSearchHit } from "@/lib/search-engine";
import { HighlightText } from "@/components/search/highlight-text";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface GlobalSearchModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function HitIcon({ kind }: { kind: GlobalSearchHit["kind"] }) {
  switch (kind) {
    case "voucher":
      return <FileText className="h-4 w-4 text-[#C89B3C]" />;
    case "dispatch":
      return <Truck className="h-4 w-4 text-[#0B1D3A]" />;
    case "collection":
      return <IndianRupee className="h-4 w-4 text-emerald-600" />;
    case "customer":
      return <Users className="h-4 w-4 text-blue-600" />;
    case "vehicle":
      return <Truck className="h-4 w-4 text-amber-700" />;
    case "driver":
      return <UserCheck className="h-4 w-4 text-slate-700" />;
    case "agency":
      return <Building2 className="h-4 w-4 text-indigo-600" />;
  }
}

export function GlobalSearchModal({
  open,
  onOpenChange,
}: GlobalSearchModalProps) {
  const router = useRouter();
  const {
    currentUser,
    vouchers,
    dispatches,
    settlements,
    customers,
    vehicles,
    drivers,
    agencies,
    locations,
    products,
  } = useFleet();

  const [query, setQuery] = useState("");

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onOpenChange, open]);

  const financeAllowed = currentUser
    ? canViewInternalFinancials(currentUser.role)
    : false;

  const hits = useMemo(() => {
    if (!query.trim()) return [];
    return runGlobalOmnisearch({
      query,
      vouchers,
      dispatches,
      settlements,
      customers,
      vehicles,
      drivers,
      agencies,
      locations,
      products,
      financeAllowed,
    });
  }, [
    agencies,
    customers,
    dispatches,
    drivers,
    financeAllowed,
    locations,
    products,
    query,
    settlements,
    vehicles,
    vouchers,
  ]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl p-0 overflow-hidden gap-0">
        <DialogHeader className="sr-only">
          <DialogTitle>Global Omnisearch</DialogTitle>
          <DialogDescription>
            BM25 and fuzzy trigram search across vouchers, dispatches, vehicles,
            customers, and collections.
          </DialogDescription>
        </DialogHeader>

        {/* Search Input Header */}
        <div className="flex items-center gap-2.5 border-b border-slate-200 px-4 py-3.5 bg-slate-50">
          <Search className="h-5 w-5 text-[#0B1D3A] shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search vouchers, truck plates (kl07ab1234), customers, drivers, routes..."
            className="flex-1 bg-transparent text-sm sm:text-base font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Engine Badge Bar */}
        <div className="flex items-center justify-between px-4 py-2 bg-white border-b border-slate-100 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#0B1D3A]">
            <Sparkles className="h-3.5 w-3.5 text-[#C89B3C]" />
            BM25 + Fuzzy Typo-Tolerant Search Index
          </span>
          <span>{query.trim() ? `${hits.length} match(es)` : "Type to search all tables"}</span>
        </div>

        {/* Results Body */}
        <div className="max-h-[60dvh] overflow-y-auto divide-y divide-slate-100 bg-white">
          {!query.trim() ? (
            <div className="p-6 text-center space-y-2 text-xs text-slate-500">
              <p className="font-semibold text-slate-700">
                Instant Multi-Table Search
              </p>
              <p>
                Handles partial vehicle numbers (<code>kl07</code> or{" "}
                <code>1234</code>), typo-tolerant city/customer names (
                <code>hydrabad</code>), driver mobile numbers, and voucher IDs.
              </p>
            </div>
          ) : hits.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No matching records found for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            hits.map((hit) => (
              <button
                key={hit.id}
                type="button"
                onClick={() => {
                  onOpenChange(false);
                  router.push(hit.href);
                }}
                className="w-full px-4 py-3 text-left hover:bg-amber-50/50 transition flex items-center justify-between gap-3 cursor-pointer"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="mt-0.5 h-8 w-8 rounded-xl bg-slate-100 flex items-center justify-center shrink-0">
                    <HitIcon kind={hit.kind} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <HighlightText
                        text={hit.title}
                        query={query}
                        className="text-sm font-extrabold text-[#0B1D3A] truncate"
                      />
                      <Badge variant="gold" className="text-[10px]">
                        {hit.badge}
                      </Badge>
                    </div>
                    <HighlightText
                      text={hit.subtitle}
                      query={query}
                      className="text-xs text-slate-600 block truncate mt-0.5"
                    />
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 text-slate-400 shrink-0" />
              </button>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
