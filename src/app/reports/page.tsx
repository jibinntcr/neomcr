"use client";

import React, { useMemo, useState } from "react";
import { BarChart3, Calendar, Download, Lock } from "lucide-react";
import { toast } from "sonner";
import { useFleet } from "@/context/fleet-context";
import { exportRowsToCsv } from "@/lib/csv";
import {
  canViewInternalFinancials,
  formatDisplayDate,
  formatINR,
  formatNumberIN,
  getTodayISO,
} from "@/lib/format";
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

type ReportType =
  | "daily_dispatch"
  | "customer_wise"
  | "route_wise"
  | "agency_wise"
  | "vehicle_wise"
  | "monthly_margin"
  | "collection_pending"
  | "collection_reconciliation";

const REPORT_CATALOG: Array<{
  id: ReportType;
  title: string;
  description: string;
  financeOnly?: boolean;
}> = [
  {
    id: "daily_dispatch",
    title: "1. Daily Truck Dispatch Report",
    description:
      "Line-by-line log of truck bookings, vehicles, panels loaded, and customer lorry hire.",
  },
  {
    id: "customer_wise",
    title: "2. Customer-Wise Dispatch Report",
    description:
      "Aggregated truck count, sheets, tonnage (MT), and freight billed per consignee.",
  },
  {
    id: "route_wise",
    title: "3. Route-Wise Freight Report",
    description:
      "Origin-to-destination corridor volumes, average freight rates, and total tonnage.",
  },
  {
    id: "agency_wise",
    title: "4. Transport Agency-Wise Report",
    description:
      "Trucks placed, tonnage hauled, and freight volume by transport agency.",
  },
  {
    id: "vehicle_wise",
    title: "5. Vehicle-Wise Dispatch Report",
    description:
      "Trip count, last route, total sheets/weight, and freight generated per truck.",
  },
  {
    id: "monthly_margin",
    title: "6. Monthly Freight Margin Report",
    description:
      "Month-by-month comparison of customer freight, actual transport cost, and net margin.",
    financeOnly: true,
  },
  {
    id: "collection_pending",
    title: "7. Collection Pending Report",
    description:
      "All dispatches with unpaid or partially collected internal freight margin balances.",
    financeOnly: true,
  },
  {
    id: "collection_reconciliation",
    title: "8. Collection Reconciliation Report",
    description:
      "Complete audit reconciliation matching expected margin, receipts, and settlement status.",
    financeOnly: true,
  },
];

export default function ReportsPage() {
  const { currentUser, dispatches, settlements } = useFleet();
  const [selectedReport, setSelectedReport] =
    useState<ReportType>("daily_dispatch");
  const [startDate, setStartDate] = useState("2026-12-01");
  const [endDate, setEndDate] = useState(getTodayISO());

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
      if (startDate && d.dispatch_date < startDate) return false;
      if (endDate && d.dispatch_date > endDate) return false;
      return true;
    });
  }, [dispatches, endDate, startDate]);

  const activeMeta = REPORT_CATALOG.find((r) => r.id === selectedReport)!;

  // Build tabular headers, formatted display rows, and raw CSV rows dynamically
  const reportTable = useMemo(() => {
    if (activeMeta.financeOnly && !financeAllowed) {
      return { headers: [], displayRows: [], csvRows: [] };
    }

    switch (selectedReport) {
      case "daily_dispatch": {
        const headers = [
          "Date",
          "Dispatch ID",
          "Voucher No",
          "Vehicle",
          "Customer",
          "Route",
          "Material",
          "Sheets",
          "Weight (MT)",
          "Customer Freight",
          "Release",
        ];
        const csvRows = filteredDispatches.map((d) => [
          d.dispatch_date,
          d.dispatch_number,
          d.voucher_number,
          d.vehicle_number,
          d.customer_name,
          `${d.loading_location} -> ${d.destination}`,
          d.material_summary,
          d.total_sheets,
          d.total_weight_mt,
          d.customer_freight,
          d.release_status,
        ]);
        const displayRows = filteredDispatches.map((d) => [
          formatDisplayDate(d.dispatch_date),
          d.dispatch_number,
          d.voucher_number,
          d.vehicle_number,
          d.customer_name,
          `${d.loading_location} → ${d.destination}`,
          d.material_summary,
          formatNumberIN(d.total_sheets),
          `${d.total_weight_mt} MT`,
          formatINR(d.customer_freight),
          d.release_status,
        ]);
        return { headers, displayRows, csvRows };
      }

      case "customer_wise": {
        const map = new Map<
          string,
          { trucks: number; sheets: number; weight: number; freight: number }
        >();
        for (const d of filteredDispatches) {
          const cur = map.get(d.customer_name) || {
            trucks: 0,
            sheets: 0,
            weight: 0,
            freight: 0,
          };
          cur.trucks += 1;
          cur.sheets += d.total_sheets;
          cur.weight += d.total_weight_mt;
          cur.freight += d.customer_freight;
          map.set(d.customer_name, cur);
        }
        const entries = Array.from(map.entries());
        return {
          headers: [
            "Customer Name",
            "Total Trucks",
            "Total Sheets",
            "Total Weight (MT)",
            "Total Customer Freight",
          ],
          csvRows: entries.map(([name, v]) => [
            name,
            v.trucks,
            v.sheets,
            Math.round(v.weight * 100) / 100,
            v.freight,
          ]),
          displayRows: entries.map(([name, v]) => [
            name,
            String(v.trucks),
            formatNumberIN(v.sheets),
            `${Math.round(v.weight * 100) / 100} MT`,
            formatINR(v.freight),
          ]),
        };
      }

      case "route_wise": {
        const map = new Map<
          string,
          {
            trucks: number;
            weight: number;
            customerFreight: number;
            margin: number;
          }
        >();
        for (const d of filteredDispatches) {
          const key = `${d.loading_location} → ${d.destination}`;
          const cur = map.get(key) || {
            trucks: 0,
            weight: 0,
            customerFreight: 0,
            margin: 0,
          };
          const s = settlementMap.get(d.id);
          cur.trucks += 1;
          cur.weight += d.total_weight_mt;
          cur.customerFreight += d.customer_freight;
          cur.margin += s?.expected_margin || 0;
          map.set(key, cur);
        }
        const entries = Array.from(map.entries());
        const headers = [
          "Interstate Route",
          "Trucks",
          "Total Tonnage (MT)",
          "Avg Customer Freight",
          "Total Customer Freight",
          ...(financeAllowed ? ["Total Margin"] : []),
        ];
        return {
          headers,
          csvRows: entries.map(([route, v]) => [
            route,
            v.trucks,
            Math.round(v.weight * 100) / 100,
            Math.round(v.customerFreight / v.trucks),
            v.customerFreight,
            ...(financeAllowed ? [v.margin] : []),
          ]),
          displayRows: entries.map(([route, v]) => [
            route,
            String(v.trucks),
            `${Math.round(v.weight * 100) / 100} MT`,
            formatINR(Math.round(v.customerFreight / v.trucks)),
            formatINR(v.customerFreight),
            ...(financeAllowed ? [formatINR(v.margin)] : []),
          ]),
        };
      }

      case "agency_wise": {
        const map = new Map<
          string,
          {
            trucks: number;
            weight: number;
            customerFreight: number;
            actualCost: number;
            margin: number;
          }
        >();
        for (const d of filteredDispatches) {
          const agency = d.transport_agency_name || "Direct Driver";
          const cur = map.get(agency) || {
            trucks: 0,
            weight: 0,
            customerFreight: 0,
            actualCost: 0,
            margin: 0,
          };
          const s = settlementMap.get(d.id);
          cur.trucks += 1;
          cur.weight += d.total_weight_mt;
          cur.customerFreight += d.customer_freight;
          cur.actualCost += s?.actual_transport_cost || 0;
          cur.margin += s?.expected_margin || 0;
          map.set(agency, cur);
        }
        const entries = Array.from(map.entries());
        return {
          headers: [
            "Transport Agency",
            "Trucks Placed",
            "Total Weight (MT)",
            "Customer Freight",
            ...(financeAllowed
              ? ["Actual Transport Cost", "Expected Margin"]
              : []),
          ],
          csvRows: entries.map(([name, v]) => [
            name,
            v.trucks,
            Math.round(v.weight * 100) / 100,
            v.customerFreight,
            ...(financeAllowed ? [v.actualCost, v.margin] : []),
          ]),
          displayRows: entries.map(([name, v]) => [
            name,
            String(v.trucks),
            `${Math.round(v.weight * 100) / 100} MT`,
            formatINR(v.customerFreight),
            ...(financeAllowed
              ? [formatINR(v.actualCost), formatINR(v.margin)]
              : []),
          ]),
        };
      }

      case "vehicle_wise": {
        const map = new Map<
          string,
          {
            capacity: string;
            driver: string;
            trips: number;
            sheets: number;
            weight: number;
            freight: number;
          }
        >();
        for (const d of filteredDispatches) {
          const cur = map.get(d.vehicle_number) || {
            capacity: d.vehicle_capacity,
            driver: d.driver_name,
            trips: 0,
            sheets: 0,
            weight: 0,
            freight: 0,
          };
          cur.trips += 1;
          cur.sheets += d.total_sheets;
          cur.weight += d.total_weight_mt;
          cur.freight += d.customer_freight;
          map.set(d.vehicle_number, cur);
        }
        const entries = Array.from(map.entries());
        return {
          headers: [
            "Vehicle Number",
            "Capacity",
            "Primary Driver",
            "Trips",
            "Total Sheets",
            "Total Weight",
            "Customer Freight",
          ],
          csvRows: entries.map(([veh, v]) => [
            veh,
            v.capacity,
            v.driver,
            v.trips,
            v.sheets,
            Math.round(v.weight * 100) / 100,
            v.freight,
          ]),
          displayRows: entries.map(([veh, v]) => [
            veh,
            v.capacity,
            v.driver,
            String(v.trips),
            formatNumberIN(v.sheets),
            `${Math.round(v.weight * 100) / 100} MT`,
            formatINR(v.freight),
          ]),
        };
      }

      case "monthly_margin": {
        const map = new Map<
          string,
          {
            trucks: number;
            customer: number;
            actual: number;
            margin: number;
            collected: number;
            pending: number;
          }
        >();
        for (const d of filteredDispatches) {
          const monthKey = d.dispatch_date.slice(0, 7);
          const s = settlementMap.get(d.id);
          const cur = map.get(monthKey) || {
            trucks: 0,
            customer: 0,
            actual: 0,
            margin: 0,
            collected: 0,
            pending: 0,
          };
          cur.trucks += 1;
          cur.customer += s?.customer_freight ?? d.customer_freight;
          cur.actual += s?.actual_transport_cost ?? 0;
          cur.margin += s?.expected_margin ?? 0;
          cur.collected += s?.amount_collected ?? 0;
          cur.pending += s?.pending_balance ?? 0;
          map.set(monthKey, cur);
        }
        const entries = Array.from(map.entries());
        return {
          headers: [
            "Month",
            "Trucks",
            "Customer Freight",
            "Actual Transport Cost",
            "Expected Margin",
            "Collected",
            "Pending Balance",
          ],
          csvRows: entries.map(([m, v]) => [
            m,
            v.trucks,
            v.customer,
            v.actual,
            v.margin,
            v.collected,
            v.pending,
          ]),
          displayRows: entries.map(([m, v]) => [
            m,
            String(v.trucks),
            formatINR(v.customer),
            formatINR(v.actual),
            formatINR(v.margin),
            formatINR(v.collected),
            formatINR(v.pending),
          ]),
        };
      }

      case "collection_pending": {
        const rows = filteredDispatches
          .map((d) => ({ d, s: settlementMap.get(d.id) }))
          .filter(
            (x): x is { d: (typeof filteredDispatches)[number]; s: NonNullable<typeof x.s> } =>
              Boolean(x.s && x.s.pending_balance > 0)
          );
        return {
          headers: [
            "Date",
            "Dispatch ID",
            "Vehicle",
            "Agency / Driver",
            "Destination",
            "Expected Margin",
            "Collected",
            "Pending Balance",
            "Status",
          ],
          csvRows: rows.map(({ d, s }) => [
            d.dispatch_date,
            d.dispatch_number,
            d.vehicle_number,
            d.transport_agency_name || d.driver_name,
            d.destination,
            s.expected_margin,
            s.amount_collected,
            s.pending_balance,
            s.collection_status,
          ]),
          displayRows: rows.map(({ d, s }) => [
            formatDisplayDate(d.dispatch_date),
            d.dispatch_number,
            d.vehicle_number,
            d.transport_agency_name || d.driver_name,
            d.destination,
            formatINR(s.expected_margin),
            formatINR(s.amount_collected),
            formatINR(s.pending_balance),
            s.collection_status,
          ]),
        };
      }

      case "collection_reconciliation": {
        const rows = filteredDispatches
          .map((d) => ({ d, s: settlementMap.get(d.id) }))
          .filter(
            (x): x is { d: (typeof filteredDispatches)[number]; s: NonNullable<typeof x.s> } =>
              Boolean(x.s)
          );
        return {
          headers: [
            "Date",
            "Dispatch ID",
            "Vehicle",
            "Customer Freight",
            "Actual Cost",
            "Expected Margin",
            "Collected",
            "Pending",
            "Status",
            "Last Payment Method",
            "Collected By",
          ],
          csvRows: rows.map(({ d, s }) => [
            d.dispatch_date,
            d.dispatch_number,
            d.vehicle_number,
            s.customer_freight,
            s.actual_transport_cost,
            s.expected_margin,
            s.amount_collected,
            s.pending_balance,
            s.collection_status,
            s.last_collection_method || "",
            s.last_collected_by_name || "",
          ]),
          displayRows: rows.map(({ d, s }) => [
            formatDisplayDate(d.dispatch_date),
            d.dispatch_number,
            d.vehicle_number,
            formatINR(s.customer_freight),
            formatINR(s.actual_transport_cost),
            formatINR(s.expected_margin),
            formatINR(s.amount_collected),
            formatINR(s.pending_balance),
            s.collection_status,
            s.last_collection_method || "—",
            s.last_collected_by_name || "—",
          ]),
        };
      }
    }
  }, [
    activeMeta.financeOnly,
    filteredDispatches,
    financeAllowed,
    selectedReport,
    settlementMap,
  ]);

  const handleExportCsv = () => {
    if (reportTable.csvRows.length === 0) {
      toast.info("No rows in current date range to export.");
      return;
    }
    exportRowsToCsv(
      `NEOM-FLEET-${selectedReport}-${startDate}-to-${endDate}.csv`,
      reportTable.headers,
      reportTable.csvRows
    );
    toast.success(`Downloaded ${activeMeta.title} CSV.`);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="rounded-2xl bg-[#0B1D3A] text-white p-5 border-b-4 border-[#C89B3C] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-widest text-[#E3BC63]">
            ANALYTICS &amp; CSV EXPORTS
          </span>
          <h1 className="text-xl sm:text-2xl font-extrabold mt-0.5">
            Operational &amp; Financial Reports
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 mt-0.5">
            8 real-time reports across interstate dispatches, routes, vehicles,
            and freight margin reconciliation.
          </p>
        </div>

        <Button
          variant="gold"
          size="lg"
          onClick={handleExportCsv}
          disabled={activeMeta.financeOnly && !financeAllowed}
        >
          <Download className="h-4 w-4" />
          Export Report CSV
        </Button>
      </div>

      {/* Report Selector Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        {REPORT_CATALOG.map((rep) => {
          const active = selectedReport === rep.id;
          return (
            <button
              key={rep.id}
              type="button"
              onClick={() => setSelectedReport(rep.id)}
              className={`rounded-xl border p-3.5 text-left transition cursor-pointer ${
                active
                  ? "bg-[#0B1D3A] text-white border-[#0B1D3A] shadow-sm"
                  : "bg-white text-slate-800 border-slate-200 hover:border-[#C89B3C]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold">{rep.title}</span>
                {rep.financeOnly && (
                  <Badge variant="gold" className="text-[10px]">
                    Finance
                  </Badge>
                )}
              </div>
              <p
                className={`text-[11px] mt-1 line-clamp-2 ${
                  active ? "text-slate-300" : "text-slate-500"
                }`}
              >
                {rep.description}
              </p>
            </button>
          );
        })}
      </div>

      {/* Date Range Filters */}
      <Card>
        <CardContent className="p-4 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="grid grid-cols-2 gap-3 flex-1 max-w-md">
            <div className="space-y-1">
              <Label htmlFor="repStart">From Date</Label>
              <Input
                id="repStart"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="repEnd">To Date</Label>
              <Input
                id="repEnd"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                const t = getTodayISO();
                setStartDate(t);
                setEndDate(t);
              }}
            >
              <Calendar className="h-3.5 w-3.5" />
              Today
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                const t = getTodayISO();
                setStartDate(`${t.slice(0, 7)}-01`);
                setEndDate(t);
              }}
            >
              This Month
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setStartDate("2026-01-01");
                setEndDate("2026-12-31");
              }}
            >
              Full Year
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Active Report Output Table */}
      <Card>
        <CardHeader className="pb-3 flex flex-row items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[#C89B3C]" />
              {activeMeta.title}
            </CardTitle>
            <CardDescription>{activeMeta.description}</CardDescription>
          </div>
          <Badge variant="neutral">
            {reportTable.displayRows.length} row(s)
          </Badge>
        </CardHeader>

        <CardContent>
          {activeMeta.financeOnly && !financeAllowed ? (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-6 text-center space-y-2">
              <Lock className="h-6 w-6 text-[#9A7120] mx-auto" />
              <p className="text-sm font-bold text-[#0B1D3A]">
                Confidential Financial Report Restricted
              </p>
              <p className="text-xs text-slate-600">
                Only Administrator and Accounts roles may view internal freight
                margin and collection reports.
              </p>
            </div>
          ) : reportTable.displayRows.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              No records found for the selected date window.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-xs">
                <thead className="bg-[#0B1D3A] text-white">
                  <tr>
                    {reportTable.headers.map((h) => (
                      <th
                        key={h}
                        className="px-3.5 py-2.5 text-left whitespace-nowrap"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {reportTable.displayRows.map((row, rIdx) => (
                    <tr key={rIdx} className="hover:bg-slate-50">
                      {row.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          className={`px-3.5 py-2.5 whitespace-nowrap ${
                            cIdx === 0 ? "font-bold text-[#0B1D3A]" : ""
                          }`}
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
