"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Lock,
  ShieldAlert,
  Truck,
} from "lucide-react";
import { toast } from "sonner";
import { useFleet } from "@/context/fleet-context";
import {
  canApproveReleaseException,
  canCreateOrEditDispatch,
  canViewInternalFinancials,
  formatDisplayDate,
  formatINR,
} from "@/lib/format";
import { updateDispatchChecklist } from "@/lib/repository";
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
import type { DispatchRecord } from "@/types/fleet";

export default function DispatchControlPage() {
  const { currentUser, dispatches, settlements, refreshData } = useFleet();
  const [filterStatus, setFilterStatus] = useState<"ALL" | "PENDING" | "RELEASED">(
    "ALL"
  );
  const [exceptionTarget, setExceptionTarget] = useState<DispatchRecord | null>(
    null
  );
  const [exceptionReason, setExceptionReason] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const canModify = currentUser
    ? canCreateOrEditDispatch(currentUser.role)
    : false;
  const isAdmin = currentUser
    ? canApproveReleaseException(currentUser.role)
    : false;
  const financeAllowed = currentUser
    ? canViewInternalFinancials(currentUser.role)
    : false;

  const settlementMap = useMemo(
    () => new Map(settlements.map((s) => [s.dispatch_id, s])),
    [settlements]
  );

  const filteredDispatches = useMemo(() => {
    return dispatches.filter((d) => {
      if (d.status === "cancelled") return false;
      if (filterStatus !== "ALL" && d.release_status !== filterStatus) {
        return false;
      }
      return true;
    });
  }, [dispatches, filterStatus]);

  const handleToggleCheck = async (
    dispatch: DispatchRecord,
    field:
      | "chk_vehicle_entered"
      | "chk_weight_confirmed"
      | "chk_freight_confirmed"
      | "chk_voucher_generated"
      | "chk_voucher_shared"
      | "chk_release_approved",
    nextVal: boolean
  ) => {
    if (!currentUser || !canModify) return;

    if (
      field === "chk_release_approved" &&
      nextVal &&
      !dispatch.chk_collection_settled &&
      !dispatch.exception_approved
    ) {
      toast.error(
        "Cannot approve final release until Margin Collection is settled OR an Administrator Exception is documented."
      );
      return;
    }

    setBusyId(dispatch.id);
    try {
      await updateDispatchChecklist({
        dispatchId: dispatch.id,
        checks: { [field]: nextVal },
        actor: currentUser,
      });
      await refreshData();
      toast.success("Dispatch checklist updated.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    } finally {
      setBusyId(null);
    }
  };

  const handleApproveException = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !exceptionTarget) return;
    if (!exceptionReason.trim()) {
      toast.error("Please provide a mandatory reason for this exception.");
      return;
    }

    setBusyId(exceptionTarget.id);
    try {
      await updateDispatchChecklist({
        dispatchId: exceptionTarget.id,
        checks: { chk_release_approved: true },
        approveException: true,
        exceptionReason: exceptionReason.trim(),
        actor: currentUser,
      });
      await refreshData();
      toast.success(
        `Release exception documented for ${exceptionTarget.dispatch_number}. Collection remains Pending.`
      );
      setExceptionTarget(null);
      setExceptionReason("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Exception approval failed");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="rounded-2xl bg-[#0B1D3A] text-white p-5 border-b-4 border-[#C89B3C] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-widest text-[#E3BC63]">
            GATE & YARD GOVERNANCE
          </span>
          <h1 className="text-xl sm:text-2xl font-extrabold mt-0.5">
            Dispatch Release Control Checklist
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 mt-0.5">
            7-point mandatory release verification. Exceptions require
            Administrator authorization without falsely marking collections
            complete.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-white/10 p-1 self-start sm:self-center">
          {(["ALL", "PENDING", "RELEASED"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilterStatus(tab)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                filterStatus === tab
                  ? "bg-[#C89B3C] text-[#0B1D3A]"
                  : "text-slate-200 hover:text-white"
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {/* Checklist Cards */}
      <div className="space-y-4">
        {filteredDispatches.length === 0 ? (
          <Card>
            <CardContent className="p-8 text-center text-xs text-slate-500">
              No active truck dispatches matching this release filter.
            </CardContent>
          </Card>
        ) : (
          filteredDispatches.map((d) => {
          const settlement = settlementMap.get(d.id);
          const check6Satisfied = Boolean(
            d.chk_collection_settled || d.exception_approved
          );
          const completedCount = [
            d.chk_vehicle_entered,
            d.chk_weight_confirmed,
            d.chk_freight_confirmed,
            d.chk_voucher_generated,
            d.chk_voucher_shared,
            check6Satisfied,
            d.chk_release_approved,
          ].filter(Boolean).length;

          return (
            <Card
              key={d.id}
              className={
                d.release_status === "RELEASED"
                  ? "border-l-4 border-l-emerald-600"
                  : "border-l-4 border-l-amber-500"
              }
            >
              <CardHeader className="pb-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle className="text-base">
                        {d.voucher_number} • {d.vehicle_number}
                      </CardTitle>
                      <Badge
                        variant={
                          d.release_status === "RELEASED"
                            ? "success"
                            : "warning"
                        }
                        className="text-xs font-extrabold px-3 py-0.5"
                      >
                        {d.release_status === "RELEASED"
                          ? "RELEASED"
                          : "PENDING"}
                      </Badge>
                      <span className="text-xs font-semibold text-slate-500">
                        ({completedCount}/7 Checks Complete)
                      </span>
                    </div>
                    <CardDescription className="mt-1">
                      {formatDisplayDate(d.dispatch_date)} •{" "}
                      <strong>{d.customer_name}</strong> • {d.loading_location} →{" "}
                      <strong>{d.destination}</strong> • Driver: {d.driver_name}{" "}
                      ({d.driver_mobile})
                    </CardDescription>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/vouchers?q=${d.voucher_number}`}>
                        <FileText className="h-3.5 w-3.5" />
                        Voucher
                      </Link>
                    </Button>
                    {financeAllowed && !d.chk_collection_settled && (
                      <Button asChild size="sm" variant="outline">
                        <Link href="/collections">Settle Margin</Link>
                      </Button>
                    )}
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-3">
                {/* 7 Required Checklist Items */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {[
                    {
                      key: "chk_vehicle_entered" as const,
                      label: "1. Vehicle information entered",
                      checked: d.chk_vehicle_entered,
                    },
                    {
                      key: "chk_weight_confirmed" as const,
                      label: `2. Weight confirmed (${d.total_weight_mt} MT)`,
                      checked: d.chk_weight_confirmed,
                    },
                    {
                      key: "chk_freight_confirmed" as const,
                      label: `3. Freight confirmed (${formatINR(
                        d.customer_freight
                      )})`,
                      checked: d.chk_freight_confirmed,
                    },
                    {
                      key: "chk_voucher_generated" as const,
                      label: "4. Voucher generated",
                      checked: d.chk_voucher_generated,
                    },
                    {
                      key: "chk_voucher_shared" as const,
                      label: "5. Voucher shared with driver",
                      checked: d.chk_voucher_shared,
                    },
                  ].map((item) => (
                    <label
                      key={item.key}
                      className={`flex items-center gap-2.5 rounded-xl border p-3 text-xs font-semibold transition ${
                        item.checked
                          ? "border-emerald-200 bg-emerald-50/60 text-emerald-900"
                          : "border-slate-200 bg-slate-50 text-slate-700"
                      } ${canModify ? "cursor-pointer" : "opacity-80"}`}
                    >
                      <input
                        type="checkbox"
                        checked={item.checked}
                        disabled={!canModify || busyId === d.id}
                        onChange={(e) =>
                          handleToggleCheck(d, item.key, e.target.checked)
                        }
                        className="h-4 w-4 accent-[#0B1D3A] rounded"
                      />
                      <span>{item.label}</span>
                    </label>
                  ))}

                  {/* Check 6: Collection Settlement OR Authorized Exception */}
                  <div
                    className={`flex flex-col justify-center rounded-xl border p-3 text-xs ${
                      d.chk_collection_settled
                        ? "border-emerald-200 bg-emerald-50/60 text-emerald-900"
                        : d.exception_approved
                        ? "border-amber-300 bg-amber-50 text-amber-900"
                        : "border-red-200 bg-red-50/50 text-red-900"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-semibold">
                      <span>6. Collection or Exception</span>
                      {d.chk_collection_settled ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                      ) : d.exception_approved ? (
                        <Badge variant="gold">Exception Approved</Badge>
                      ) : (
                        <AlertTriangle className="h-4 w-4 text-red-500 shrink-0" />
                      )}
                    </div>
                    <p className="text-[11px] mt-1">
                      {d.chk_collection_settled
                        ? "Margin collection verified in Accounts."
                        : d.exception_approved
                        ? `Exception by ${d.exception_approved_by_name}: "${d.exception_reason}" (Collection still Pending)`
                        : financeAllowed && settlement
                        ? `Pending collection: ${formatINR(
                            settlement.pending_balance
                          )}`
                        : "Awaiting Accounts collection settlement or Admin exception."}
                    </p>
                  </div>
                </div>

                {/* Check 7 & Exception Authorization Bar */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-slate-50 border border-slate-200 p-3.5">
                  <label
                    className={`flex items-center gap-2.5 text-xs sm:text-sm font-bold text-[#0B1D3A] ${
                      canModify ? "cursor-pointer" : ""
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={d.chk_release_approved}
                      disabled={!canModify || busyId === d.id}
                      onChange={(e) =>
                        handleToggleCheck(
                          d,
                          "chk_release_approved",
                          e.target.checked
                        )
                      }
                      className="h-4.5 w-4.5 accent-[#0B1D3A] rounded"
                    />
                    <span>7. Final Dispatch Release Approved</span>
                  </label>

                  <div className="flex flex-wrap items-center gap-2">
                    {!d.chk_collection_settled && !d.exception_approved && (
                      isAdmin ? (
                        <Button
                          size="sm"
                          variant="gold"
                          onClick={() => {
                            setExceptionTarget(d);
                            setExceptionReason("");
                          }}
                        >
                          <ShieldAlert className="h-3.5 w-3.5" />
                          Approve Admin Exception
                        </Button>
                      ) : (
                        <span className="text-[11px] text-slate-500 flex items-center gap-1">
                          <Lock className="h-3 w-3" />
                          Administrator required for release exception
                        </span>
                      )
                    )}

                    {d.released_by_name && d.release_status === "RELEASED" && (
                      <span className="text-xs text-emerald-700 font-semibold flex items-center gap-1">
                        <Truck className="h-3.5 w-3.5" />
                        Released by {d.released_by_name}
                      </span>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
            );
          })
        )}
      </div>

      {/* Administrator Exception Modal */}
      <Dialog
        open={Boolean(exceptionTarget)}
        onOpenChange={(open) => {
          if (!open) setExceptionTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ClipboardCheck className="h-5 w-5 text-[#C89B3C]" />
              Authorize Dispatch Release Exception
            </DialogTitle>
            <DialogDescription>
              Approving an exception releases truck{" "}
              <strong>{exceptionTarget?.vehicle_number}</strong> (
              {exceptionTarget?.voucher_number}) for departure while keeping its
              freight margin collection truthfully marked as{" "}
              <strong>Pending</strong> in Accounts.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleApproveException} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="exceptionReason">
                Mandatory Exception Reason (Logged to Audit Trail) *
              </Label>
              <Input
                id="exceptionReason"
                value={exceptionReason}
                onChange={(e) => setExceptionReason(e.target.value)}
                placeholder="e.g. Approved 24-hr agency NEFT credit window for night highway crossing"
                required
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setExceptionTarget(null)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="gold">
                Approve Exception & Release
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
