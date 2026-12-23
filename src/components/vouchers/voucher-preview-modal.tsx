"use client";

import React, { useEffect, useState } from "react";
import {
  Download,
  FileCheck2,
  MessageCircle,
  Printer,
  Share2,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { useFleet } from "@/context/fleet-context";
import {
  canCreateOrEditDispatch,
  formatDisplayDate,
  formatINR,
  formatNumberIN,
} from "@/lib/format";
import { updateVoucherStatus } from "@/lib/repository";
import {
  downloadVoucherPdf,
  generateVoucherPdfBlob,
  printVoucherPdf,
  sanitizeVoucherForCustomer,
  shareVoucherPdfNative,
  shareVoucherViaWhatsApp,
} from "@/lib/voucher-pdf";
import { AUTHORIZED_SIGNATURE_DATA_URL } from "@/lib/signature-asset";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { VoucherRecord } from "@/types/fleet";

interface VoucherPreviewModalProps {
  voucher: VoucherRecord | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function VoucherPreviewModal({
  voucher,
  open,
  onOpenChange,
}: VoucherPreviewModalProps) {
  const { currentUser, refreshData } = useFleet();
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [viewTab, setViewTab] = useState<"sheet" | "pdf">("sheet");
  const [busyAction, setBusyAction] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;

    if (open && voucher) {
      generateVoucherPdfBlob(voucher)
        .then((blob) => {
          if (!active) return;
          createdUrl = URL.createObjectURL(blob);
          setPdfUrl(createdUrl);
        })
        .catch(() => {
          if (active) setPdfUrl(null);
        });
    } else {
      setPdfUrl(null);
    }

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [open, voucher]);

  if (!voucher) return null;
  const safe = sanitizeVoucherForCustomer(voucher);
  const canUpdateStatus =
    currentUser && canCreateOrEditDispatch(currentUser.role);

  const recordStatusIfAllowed = async (
    nextStatus: "Generated" | "Printed" | "Shared",
    note: string
  ) => {
    if (!currentUser || !canUpdateStatus) return;
    if (voucher.status === "Dispatched" || voucher.status === "Cancelled") {
      return;
    }
    await updateVoucherStatus({
      voucherId: voucher.id,
      status: nextStatus,
      actor: currentUser,
      note,
    });
    await refreshData();
  };

  const handleGeneratePdf = async () => {
    setBusyAction("generate");
    try {
      const blob = await generateVoucherPdfBlob(voucher);
      if (pdfUrl) URL.revokeObjectURL(pdfUrl);
      const nextUrl = URL.createObjectURL(blob);
      setPdfUrl(nextUrl);
      setViewTab("pdf");
      if (voucher.status === "Draft") {
        await recordStatusIfAllowed("Generated", "PDF voucher generated");
      }
      toast.success(`A4 Lorry Hire Voucher ${safe.voucher_number} generated.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to generate PDF");
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownload = async () => {
    setBusyAction("download");
    try {
      await downloadVoucherPdf(voucher);
      if (voucher.status === "Draft") {
        await recordStatusIfAllowed("Generated", "Downloaded PDF voucher");
      }
      toast.success(`Downloaded ${safe.voucher_number} A4 PDF.`);
    } finally {
      setBusyAction(null);
    }
  };

  const handlePrint = async () => {
    setBusyAction("print");
    try {
      await printVoucherPdf(voucher);
      await recordStatusIfAllowed("Printed", "Sent A4 PDF voucher to printer");
      toast.success(`Opened print view for ${safe.voucher_number}.`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleAndroidShare = async () => {
    setBusyAction("share");
    try {
      const res = await shareVoucherPdfNative(voucher);
      await recordStatusIfAllowed(
        "Shared",
        "Shared voucher PDF via Android/native share"
      );
      if (res.method === "native") {
        toast.success("Shared PDF attachment via device share sheet.");
      } else {
        toast.info(
          "Native file share unavailable on desktop browser — PDF downloaded automatically."
        );
      }
    } catch (err) {
      if (err instanceof Error && err.name !== "AbortError") {
        toast.error(err.message);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleWhatsAppShare = async () => {
    setBusyAction("whatsapp");
    try {
      const res = await shareVoucherViaWhatsApp(voucher);
      await recordStatusIfAllowed(
        "Shared",
        "Shared voucher via WhatsApp workflow"
      );
      if (res.mode === "native_with_pdf") {
        toast.success("Opened share sheet with WhatsApp message & PDF file.");
      } else {
        toast.success(
          "Downloaded PDF attachment and opened WhatsApp chat with prefilled message."
        );
      }
    } catch (err) {
      if (err instanceof Error && err.name !== "AbortError") {
        toast.error(err.message);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const items =
    safe.items_snapshot.length > 0
      ? safe.items_snapshot
      : [
          {
            product_category: safe.material_description,
            material_description: safe.material_description,
            sheets: safe.total_sheets,
            weight_mt: safe.total_weight_mt,
            remarks: safe.remarks || "",
          },
        ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl p-4 sm:p-6">
        <DialogHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <DialogTitle className="flex items-center gap-2">
                Lorry Hire Voucher — {safe.voucher_number}
                {safe.version > 1 && (
                  <Badge variant="gold">Version {safe.version}</Badge>
                )}
              </DialogTitle>
              <DialogDescription className="flex items-center gap-1.5 mt-1">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                Customer-Safe A4 Document • Zero internal cost or margin fields included
              </DialogDescription>
            </div>
            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setViewTab("sheet")}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  viewTab === "sheet"
                    ? "bg-[#0B1D3A] text-white"
                    : "text-slate-600"
                }`}
              >
                A4 Layout Preview
              </button>
              <button
                type="button"
                onClick={() => setViewTab("pdf")}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  viewTab === "pdf"
                    ? "bg-[#0B1D3A] text-white"
                    : "text-slate-600"
                }`}
              >
                Embedded PDF
              </button>
            </div>
          </div>
        </DialogHeader>

        {/* Action Toolbar */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 pb-2 border-b border-slate-200">
          <Button
            variant="default"
            size="sm"
            onClick={handleGeneratePdf}
            disabled={busyAction !== null}
          >
            <FileCheck2 className="h-4 w-4" />
            Generate PDF
          </Button>
          <Button
            variant="gold"
            size="sm"
            onClick={handleDownload}
            disabled={busyAction !== null}
          >
            <Download className="h-4 w-4" />
            Download PDF
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handlePrint}
            disabled={busyAction !== null}
          >
            <Printer className="h-4 w-4" />
            Print Voucher
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleAndroidShare}
            disabled={busyAction !== null}
          >
            <Share2 className="h-4 w-4" />
            Share PDF
          </Button>
          <Button
            variant="emerald"
            size="sm"
            className="col-span-2 sm:col-span-1"
            onClick={handleWhatsAppShare}
            disabled={busyAction !== null}
          >
            <MessageCircle className="h-4 w-4" />
            WhatsApp Driver + PDF
          </Button>
        </div>

        {viewTab === "pdf" && pdfUrl ? (
          <div className="w-full h-[65vh] rounded-xl overflow-hidden border border-slate-300 bg-slate-100">
            <iframe
              title={`PDF Preview ${safe.voucher_number}`}
              src={pdfUrl}
              className="w-full h-full"
            />
          </div>
        ) : (
          /* Crisp Printable A4 Portrait Preview Sheet */
          <div className="print-only-voucher rounded-xl border-2 border-[#0B1D3A] bg-white p-4 sm:p-7 text-slate-900 space-y-5">
            {/* Brand Header */}
            <div className="rounded-lg bg-[#0B1D3A] text-white p-4 border-b-4 border-[#C89B3C] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-11 w-11 rounded-lg bg-[#C89B3C] text-[#0B1D3A] font-black text-base flex items-center justify-center shrink-0">
                  {(safe.sourcing_company || "LF")
                    .split(/\s+/)
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((w) => w[0])
                    .join("")
                    .toUpperCase() || "LF"}
                </div>
                <div>
                  <h2 className="text-xl font-extrabold tracking-tight">
                    {(safe.sourcing_company || "LORRYFLEET LOGISTICS").toUpperCase()}
                  </h2>
                  <p className="text-xs text-slate-300">
                    Engineered Wood Panels Trading &amp; Interstate Distribution
                  </p>
                </div>
              </div>
              <div className="bg-white text-[#0B1D3A] font-extrabold text-xs sm:text-sm px-3.5 py-2 rounded-lg text-center tracking-wide">
                LORRY HIRE VOUCHER
              </div>
            </div>

            {/* Voucher Meta Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs">
              <div>
                <span className="text-slate-500 uppercase font-semibold block">
                  Voucher Number
                </span>
                <span className="text-sm font-extrabold text-[#0B1D3A]">
                  {safe.voucher_number}
                  {safe.version > 1 ? ` (Rev ${safe.version})` : ""}
                </span>
              </div>
              <div>
                <span className="text-slate-500 uppercase font-semibold block">
                  Voucher Date
                </span>
                <span className="text-sm font-bold text-slate-900">
                  {formatDisplayDate(safe.voucher_date)}
                </span>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <span className="text-slate-500 uppercase font-semibold block">
                  Sourcing Company
                </span>
                <span className="text-sm font-bold text-slate-900">
                  {safe.sourcing_company}
                </span>
              </div>
            </div>

            {/* Two-column Consignee & Vehicle Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="rounded-lg border border-slate-200 overflow-hidden">
                <div className="bg-[#0B1D3A] text-white font-bold px-3 py-1.5 uppercase tracking-wider text-[11px]">
                  Consignee & Route Details
                </div>
                <div className="p-3 space-y-2">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Customer Name:</span>
                    <span className="font-bold text-[#0B1D3A] text-right">
                      {safe.customer_name}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Loading Location:</span>
                    <span className="font-medium text-right">
                      {safe.loading_location}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Destination:</span>
                    <span className="font-bold text-[#0B1D3A] text-right">
                      {safe.destination}
                    </span>
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 overflow-hidden">
                <div className="bg-[#0B1D3A] text-white font-bold px-3 py-1.5 uppercase tracking-wider text-[11px]">
                  Vehicle & Driver Details
                </div>
                <div className="p-3 space-y-2">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Vehicle Number:</span>
                    <span className="font-extrabold text-[#0B1D3A]">
                      {safe.vehicle_number} ({safe.vehicle_capacity})
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Driver Name:</span>
                    <span className="font-bold">{safe.driver_name}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Driver Mobile:</span>
                    <span className="font-semibold">{safe.driver_mobile}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Material Particulars Table */}
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-xs">
                <thead className="bg-[#0B1D3A] text-white">
                  <tr>
                    <th className="px-3 py-2 text-left">#</th>
                    <th className="px-3 py-2 text-left">Category</th>
                    <th className="px-3 py-2 text-left">Material Description</th>
                    <th className="px-3 py-2 text-right">Total Sheets</th>
                    <th className="px-3 py-2 text-right">Total Weight</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {items.map((item, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-2.5">{idx + 1}</td>
                      <td className="px-3 py-2.5 font-medium">
                        {item.product_category}
                      </td>
                      <td className="px-3 py-2.5">
                        {item.material_description}
                        {item.remarks && (
                          <span className="block text-[11px] text-slate-500">
                            {item.remarks}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold">
                        {formatNumberIN(item.sheets)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold">
                        {item.weight_mt} MT
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-50 font-bold text-[#0B1D3A] border-t border-slate-300">
                  <tr>
                    <td colSpan={3} className="px-3 py-2.5">
                      TOTAL LOADED CONSIGNMENT
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {formatNumberIN(safe.total_sheets)} Sheets
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {safe.total_weight_mt} MT
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Prominent Total Lorry Hire Freight Box */}
            <div className="rounded-xl border-2 border-[#0B1D3A] bg-slate-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-l-8 border-l-[#C89B3C]">
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#0B1D3A]">
                  Total Lorry Hire Amount (INR)
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Amount in Words:{" "}
                  <strong className="text-slate-900">
                    {safe.amount_in_words}
                  </strong>
                </p>
              </div>
              <div className="rounded-xl bg-[#0B1D3A] text-white px-5 py-2.5 text-xl font-black tracking-tight text-center shrink-0">
                {formatINR(safe.lorry_hire_amount)}
              </div>
            </div>

            {/* Signature Spaces */}
            <div className="grid grid-cols-2 gap-6 pt-4">
              <div className="flex min-h-[132px] flex-col justify-end rounded-lg border border-slate-300 p-3 text-center">
                <div className="border-t border-slate-400 pt-1.5 text-xs font-bold text-[#0B1D3A]">
                  DRIVER SIGNATURE
                </div>
                <p className="text-[11px] text-slate-500">
                  {safe.driver_name} ({safe.driver_mobile})
                </p>
              </div>
              <div className="flex min-h-[132px] flex-col justify-between rounded-lg border border-slate-300 p-3 text-center">
                <p className="text-[11px] font-bold text-[#0B1D3A]">
                  For {(safe.sourcing_company || "LORRYFLEET LOGISTICS").toUpperCase()}
                </p>
                <div className="flex items-center justify-center py-0.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={AUTHORIZED_SIGNATURE_DATA_URL}
                    alt="Authorized Signatory Signature"
                    className="mx-auto h-16 w-auto object-contain select-none pointer-events-none -mb-1.5"
                  />
                </div>
                <div>
                  <div className="border-t border-slate-400 pt-1.5 text-xs font-bold text-[#0B1D3A]">
                    AUTHORIZED SIGNATORY
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Dispatch &amp; Logistics Control, Kerala
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
