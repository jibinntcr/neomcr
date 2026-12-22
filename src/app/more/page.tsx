"use client";

import React from "react";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  ClipboardCheck,
  Database,
  LogOut,
  RefreshCw,
  RotateCcw,
  Shield,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useFleet } from "@/context/fleet-context";
import { getRoleLabel } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function MoreMenuPage() {
  const {
    dataMode,
    currentUser,
    employees,
    isOffline,
    simulatedOffline,
    offlineQueueCount,
    switchDemoProfile,
    toggleSimulatedOffline,
    triggerOfflineSync,
    resetDemoData,
    signOut,
  } = useFleet();

  return (
    <div className="space-y-5 max-w-3xl mx-auto">
      <div className="rounded-2xl bg-[#0B1D3A] text-white p-5 border-b-4 border-[#C89B3C]">
        <span className="text-[11px] font-bold uppercase tracking-widest text-[#E3BC63]">
          LORRYFLEET • MODULES &amp; SYSTEM CONTROLS
        </span>
        <h1 className="text-xl sm:text-2xl font-extrabold mt-0.5">
          Operations Hub &amp; Settings
        </h1>
        <p className="text-xs sm:text-sm text-slate-300 mt-0.5">
          Access dispatch release control, master directories, CSV reports,
          offline night-yard sync, and role access settings.
        </p>
      </div>

      {/* Primary Quick Modules */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Link
          href="/dispatch-control"
          className="rounded-2xl border border-slate-200 bg-white p-4 hover:border-[#C89B3C] transition flex flex-col justify-between gap-3 shadow-2xs"
        >
          <div className="h-10 w-10 rounded-xl bg-[#0B1D3A] text-[#E3BC63] flex items-center justify-center">
            <ClipboardCheck className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-[#0B1D3A] flex items-center justify-between">
              Dispatch Control
              <ArrowRight className="h-4 w-4 text-[#C89B3C]" />
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              7-point truck release checklist &amp; admin exception approvals.
            </p>
          </div>
        </Link>

        <Link
          href="/masters"
          className="rounded-2xl border border-slate-200 bg-white p-4 hover:border-[#C89B3C] transition flex flex-col justify-between gap-3 shadow-2xs"
        >
          <div className="h-10 w-10 rounded-xl bg-[#0B1D3A] text-[#E3BC63] flex items-center justify-center">
            <Database className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-[#0B1D3A] flex items-center justify-between">
              Master Database
              <ArrowRight className="h-4 w-4 text-[#C89B3C]" />
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Customers, agencies, vehicles, drivers, products &amp; route rates.
            </p>
          </div>
        </Link>

        <Link
          href="/reports"
          className="rounded-2xl border border-slate-200 bg-white p-4 hover:border-[#C89B3C] transition flex flex-col justify-between gap-3 shadow-2xs"
        >
          <div className="h-10 w-10 rounded-xl bg-[#0B1D3A] text-[#E3BC63] flex items-center justify-center">
            <BarChart3 className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-[#0B1D3A] flex items-center justify-between">
              Reports &amp; CSV
              <ArrowRight className="h-4 w-4 text-[#C89B3C]" />
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              8 operational &amp; margin reconciliation reports with CSV export.
            </p>
          </div>
        </Link>
      </div>

      {/* Offline Night-Yard Capability & Sync */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2">
            {isOffline ? (
              <WifiOff className="h-4 w-4 text-amber-600" />
            ) : (
              <Wifi className="h-4 w-4 text-emerald-600" />
            )}
            Night-Yard Offline Drafts &amp; Background Sync
          </CardTitle>
          <CardDescription>
            Test offline dispatch queueing on mobile or sync queued dispatches
            when internet returns.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs space-y-1">
            <p>
              Network State:{" "}
              <Badge variant={isOffline ? "warning" : "success"}>
                {isOffline ? "Offline Queue Active" : "Online & Connected"}
              </Badge>
            </p>
            <p className="text-slate-500">
              Pending Offline Dispatches in Queue:{" "}
              <strong className="text-[#0B1D3A]">{offlineQueueCount}</strong>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant={simulatedOffline ? "gold" : "outline"}
              onClick={() => toggleSimulatedOffline(!simulatedOffline)}
            >
              {simulatedOffline
                ? "Go Back Online & Auto-Sync"
                : "Simulate Offline Mode"}
            </Button>
            {offlineQueueCount > 0 && !isOffline && (
              <Button
                size="sm"
                variant="default"
                onClick={() => triggerOfflineSync()}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Sync Queue Now
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Active Account & Demo Sandbox Controls */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-[#C89B3C]" />
            Session, Role Access &amp; Database Mode
          </CardTitle>
          <CardDescription>
            Active User: <strong>{currentUser?.full_name}</strong> (
            {currentUser ? getRoleLabel(currentUser.role) : ""}) • Mode:{" "}
            <strong>
              {dataMode === "postgres"
                ? "Neon Serverless PostgreSQL (Cloud Production + pg_trgm Search)"
                : dataMode === "supabase"
                ? "Supabase PostgreSQL (Production)"
                : "Local Workspace Mode (Isolated Sandbox)"}
            </strong>
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {dataMode !== "supabase" && employees.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase text-slate-500">
                Active Operator Profiles ({employees.length})
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {employees.map((emp) => (
                  <button
                    key={emp.id}
                    type="button"
                    onClick={() => switchDemoProfile(emp.id)}
                    className={`rounded-xl border p-3 text-left text-xs transition cursor-pointer ${
                      currentUser?.id === emp.id
                        ? "border-[#0B1D3A] bg-[#0B1D3A] text-white"
                        : "border-slate-200 bg-slate-50 text-slate-800 hover:border-[#C89B3C]"
                    }`}
                  >
                    <p className="font-bold">{emp.full_name}</p>
                    <p
                      className={
                        currentUser?.id === emp.id
                          ? "text-[#E3BC63]"
                          : "text-slate-500"
                      }
                    >
                      {getRoleLabel(emp.role)}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
            {dataMode === "demo" && (
              <Button variant="outline" size="sm" onClick={resetDemoData}>
                <RotateCcw className="h-3.5 w-3.5" />
                Clear All Local Data
              </Button>
            )}
            <Button variant="destructive" size="sm" onClick={signOut}>
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
