"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Database,
  FileText,
  Home,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  PlusCircle,
  RefreshCw,
  Search,
  Shield,
  User,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useFleet } from "@/context/fleet-context";
import { canViewInternalFinancials, getRoleLabel } from "@/lib/format";
import { cn } from "@/lib/utils";
import { LoginScreen } from "@/components/auth/login-screen";
import { GlobalSearchModal } from "@/components/search/global-search-modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const DESKTOP_NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/dispatch/new", label: "New Dispatch", icon: PlusCircle },
  { href: "/vouchers", label: "Lorry Vouchers", icon: FileText },
  { href: "/collections", label: "Margin & Collections", icon: IndianRupee },
  { href: "/dispatch-control", label: "Dispatch Control", icon: ClipboardCheck },
  { href: "/masters", label: "Master Database", icon: Database },
  { href: "/reports", label: "Reports & CSV", icon: BarChart3 },
  { href: "/more", label: "More & Settings", icon: Menu },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    dataMode,
    loading,
    currentUser,
    isOffline,
    simulatedOffline,
    offlineQueueCount,
    metrics,
    toggleSimulatedOffline,
    triggerOfflineSync,
    signOut,
  } = useFleet();

  const [collapsed, setCollapsed] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  if (loading) {
    return (
      <div className="min-h-dvh bg-[#0B1D3A] flex flex-col items-center justify-center gap-3 text-white">
        <div className="h-12 w-12 rounded-2xl lf-3d-fab text-[#0B1D3A] font-black text-xl flex items-center justify-center animate-pulse">
          LF
        </div>
        <p className="text-sm font-semibold tracking-wide text-slate-200">
          Loading LORRYFLEET...
        </p>
      </div>
    );
  }

  if (!currentUser) {
    return <LoginScreen />;
  }

  const isTabActive = (tab: "home" | "vouchers" | "new" | "collections" | "more") => {
    switch (tab) {
      case "home":
        return pathname === "/";
      case "vouchers":
        return pathname.startsWith("/vouchers");
      case "new":
        return pathname.startsWith("/dispatch/new");
      case "collections":
        return pathname.startsWith("/collections");
      case "more":
        return (
          pathname.startsWith("/more") ||
          pathname.startsWith("/masters") ||
          pathname.startsWith("/reports") ||
          pathname.startsWith("/dispatch-control")
        );
    }
  };

  const isDesktopActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname.startsWith(href);
  };

  const hasPendingVouchers = metrics.vouchersPending > 0;
  const hasPendingCollections =
    (metrics.marginPendingCollection ?? 0) > 0;

  return (
    <div className="min-h-dvh flex bg-[#F4F6F9] text-slate-900 overflow-x-hidden">
      {/* ===================================================================
          DESKTOP COLLAPSIBLE SIDEBAR
      =================================================================== */}
      <aside
        className={cn(
          "no-print hidden md:flex flex-col bg-[#0B1D3A] text-white border-r border-slate-800 transition-all duration-200 shrink-0 sticky top-0 h-screen",
          collapsed ? "w-20" : "w-68"
        )}
      >
        <div className="flex items-center justify-between px-4 h-16 border-b border-white/10">
          <Link href="/" className="flex items-center gap-3 overflow-hidden">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#C89B3C] text-[#0B1D3A] font-black text-base shadow-sm">
              LF
            </div>
            {!collapsed && (
              <div className="truncate">
                <div className="text-base font-extrabold tracking-tight text-white leading-none">
                  LORRYFLEET
                </div>
                <div className="text-[10px] font-bold tracking-widest text-[#E3BC63] uppercase mt-1">
                  INTERSTATE DISPATCH HUB
                </div>
              </div>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>
        </div>

        {!collapsed && (
          <div className="px-4 py-3 border-b border-white/10">
            {dataMode === "postgres" ? (
              <div className="rounded-xl bg-emerald-500/15 border border-emerald-400/30 px-3 py-2">
                <p className="text-[11px] font-bold text-emerald-300 uppercase tracking-wider">
                  Neon PostgreSQL Live
                </p>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  Cloud DB + pg_trgm / BM25 Search
                </p>
              </div>
            ) : dataMode === "demo" ? (
              <div className="rounded-xl bg-[#C89B3C]/15 border border-[#C89B3C]/40 px-3 py-2">
                <p className="text-[11px] font-bold text-[#E3BC63] uppercase tracking-wider">
                  Local Storage Mode
                </p>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  Offline browser sandbox
                </p>
              </div>
            ) : (
              <div className="rounded-xl bg-emerald-500/15 border border-emerald-400/30 px-3 py-2">
                <p className="text-[11px] font-bold text-emerald-300 uppercase tracking-wider">
                  Production Cloud
                </p>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  Supabase PostgreSQL Live
                </p>
              </div>
            )}
          </div>
        )}

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {DESKTOP_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isDesktopActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                title={collapsed ? item.label : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-all",
                  active
                    ? "bg-[#C89B3C] text-[#0B1D3A] shadow-xs"
                    : "text-slate-200 hover:bg-white/10 hover:text-white",
                  collapsed && "justify-center px-2"
                )}
              >
                <Icon className="h-5 w-5 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-3 space-y-2.5">
          {!collapsed && (
            <div className="rounded-xl bg-white/5 px-3 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-white truncate">
                  {currentUser.full_name}
                </p>
                <Shield className="h-3.5 w-3.5 text-[#E3BC63] shrink-0" />
              </div>
              <p className="text-[11px] text-[#E3BC63] font-medium mt-0.5">
                {getRoleLabel(currentUser.role)}
              </p>
              {!canViewInternalFinancials(currentUser.role) && (
                <p className="text-[10px] text-slate-400 mt-0.5">
                  Internal margins hidden
                </p>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => signOut()}
            className={cn(
              "flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer",
              collapsed && "justify-center"
            )}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* ===================================================================
          MAIN CONTENT COLUMN + CLEAN MOBILE TOP BAR + 3D FLOATING CONTROL DOCK
      =================================================================== */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Mobile-Optimized Top Header */}
        <header className="no-print sticky top-0 z-30 bg-white/92 backdrop-blur-md border-b border-slate-200/80 px-3.5 sm:px-6 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link href="/" className="flex md:hidden items-center gap-2 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#0B1D3A] text-[#E3BC63] font-black text-xs border border-[#C89B3C]/50 shadow-2xs">
                LF
              </div>
              <div className="leading-tight truncate">
                <div className="text-sm font-black tracking-tight text-[#0B1D3A] truncate">
                  LORRYFLEET
                </div>
                <div className="text-[9px] font-bold tracking-widest text-[#9A7120] uppercase">
                  DISPATCH HUB
                </div>
              </div>
            </Link>

            <div className="hidden md:flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                LORRYFLEET • Interstate Fleet Console
              </span>
              {dataMode === "postgres" ? (
                <Badge variant="success">PostgreSQL Cloud Live</Badge>
              ) : (
                dataMode === "demo" && (
                  <Badge variant="gold">Local Workspace</Badge>
                )
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Global BM25 + Fuzzy Omnisearch Trigger (⌘K) */}
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Open Global Search"
              className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 hover:bg-slate-200/80 border border-slate-200/90 px-2.5 sm:px-3 py-1 text-[11px] font-semibold text-slate-700 transition cursor-pointer"
            >
              <Search className="h-3.5 w-3.5 text-[#0B1D3A]" />
              <span className="hidden sm:inline">Search</span>
              <kbd className="hidden lg:inline rounded bg-white px-1.5 py-0.2 text-[10px] font-bold text-slate-500 border border-slate-200">
                ⌘K
              </kbd>
            </button>
            {/* Compact Online / Offline Pill */}
            <button
              type="button"
              onClick={() => toggleSimulatedOffline(!simulatedOffline)}
              title="Tap to toggle offline queue mode"
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold border transition cursor-pointer",
                isOffline
                  ? "bg-amber-50 text-amber-900 border-amber-300"
                  : "bg-emerald-50 text-emerald-800 border-emerald-200"
              )}
            >
              {isOffline ? (
                <>
                  <WifiOff className="h-3 w-3 text-amber-600" />
                  <span>Offline</span>
                </>
              ) : (
                <>
                  <Wifi className="h-3 w-3 text-emerald-600" />
                  <span className="hidden xs:inline sm:inline">Online</span>
                </>
              )}
              {offlineQueueCount > 0 && (
                <span className="rounded-full bg-[#0B1D3A] text-white px-1.5 text-[10px]">
                  {offlineQueueCount}
                </span>
              )}
            </button>

            {offlineQueueCount > 0 && !isOffline && (
              <Button
                variant="gold"
                size="sm"
                className="h-8 px-2.5 text-xs"
                onClick={() => triggerOfflineSync()}
              >
                <RefreshCw className="h-3 w-3" />
                Sync
              </Button>
            )}

            {/* Compact Admin / Profile Chip */}
            <Link
              href="/more"
              className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 hover:bg-slate-200/80 border border-slate-200/90 px-2.5 py-1 text-[11px] font-bold text-[#0B1D3A] transition max-w-[140px] sm:max-w-[200px]"
            >
              <User className="h-3 w-3 text-[#9A7120] shrink-0" />
              <span className="truncate">{currentUser.full_name}</span>
            </Link>
          </div>
        </header>

        {/* Page Main Body (Extra bottom clearance on mobile for floating 3D dock) */}
        <main className="flex-1 px-3.5 sm:px-6 lg:px-8 py-4 sm:py-6 pb-30 md:pb-10 max-w-7xl w-full mx-auto">
          {children}
        </main>

        {/* ===================================================================
            3D FLOATING MOBILE CONTROL BAR (FB / Instagram Style Dock)
            5 balanced actions with elevated 3D center '+' Dispatch button:
            Home | Vouchers | [ + Dispatch ] | Collections | More
        =================================================================== */}
        <div className="no-print md:hidden fixed inset-x-0 dock-safe-bottom z-40 px-3 pointer-events-none flex justify-center">
          <nav
            aria-label="Mobile Control Bar"
            className="pointer-events-auto w-full max-w-md lf-3d-dock rounded-[28px] px-2 py-1.5"
          >
            <div className="grid grid-cols-5 items-center">
              {/* 1. Dashboard (Home) */}
              <Link
                href="/"
                className="group flex flex-col items-center justify-center py-1 select-none"
              >
                <div
                  className={cn(
                    "relative flex h-9 w-12 items-center justify-center rounded-2xl transition-all duration-200 group-active:scale-92",
                    isTabActive("home")
                      ? "lf-3d-tab-active text-[#F2CF7D] -translate-y-0.5"
                      : "text-slate-300/85 hover:text-white"
                  )}
                >
                  <Home
                    className={cn(
                      "h-5 w-5 transition-transform",
                      isTabActive("home") && "scale-105"
                    )}
                  />
                </div>
                <span
                  className={cn(
                    "text-[10px] font-semibold tracking-tight leading-none mt-0.5 transition-colors",
                    isTabActive("home") ? "text-[#F2CF7D]" : "text-slate-300/80"
                  )}
                >
                  Home
                </span>
              </Link>

              {/* 2. Vouchers */}
              <Link
                href="/vouchers"
                className="group flex flex-col items-center justify-center py-1 select-none"
              >
                <div
                  className={cn(
                    "relative flex h-9 w-12 items-center justify-center rounded-2xl transition-all duration-200 group-active:scale-92",
                    isTabActive("vouchers")
                      ? "lf-3d-tab-active text-[#F2CF7D] -translate-y-0.5"
                      : "text-slate-300/85 hover:text-white"
                  )}
                >
                  <FileText
                    className={cn(
                      "h-5 w-5 transition-transform",
                      isTabActive("vouchers") && "scale-105"
                    )}
                  />
                  {hasPendingVouchers && (
                    <span className="absolute top-1.5 right-2.5 h-2 w-2 rounded-full bg-amber-400 ring-2 ring-[#0B1D3A]" />
                  )}
                </div>
                <span
                  className={cn(
                    "text-[10px] font-semibold tracking-tight leading-none mt-0.5 transition-colors",
                    isTabActive("vouchers")
                      ? "text-[#F2CF7D]"
                      : "text-slate-300/80"
                  )}
                >
                  Vouchers
                </span>
              </Link>

              {/* 3. Center Elevated 3D '+' New Dispatch Action */}
              <div className="flex flex-col items-center justify-center -mt-6 select-none">
                <Link
                  href="/dispatch/new"
                  aria-label="New Dispatch"
                  className={cn(
                    "lf-3d-fab flex h-13.5 w-13.5 items-center justify-center rounded-2xl text-[#0B1D3A] transition-transform duration-150",
                    isTabActive("new") && "ring-3 ring-[#F2CF7D]/50 scale-105"
                  )}
                >
                  <Plus className="h-7 w-7 stroke-[2.75]" />
                </Link>
                <span
                  className={cn(
                    "text-[10px] font-bold tracking-tight leading-none mt-1.5",
                    isTabActive("new") ? "text-[#F2CF7D]" : "text-white/90"
                  )}
                >
                  Dispatch
                </span>
              </div>

              {/* 4. Collections */}
              <Link
                href="/collections"
                className="group flex flex-col items-center justify-center py-1 select-none"
              >
                <div
                  className={cn(
                    "relative flex h-9 w-12 items-center justify-center rounded-2xl transition-all duration-200 group-active:scale-92",
                    isTabActive("collections")
                      ? "lf-3d-tab-active text-[#F2CF7D] -translate-y-0.5"
                      : "text-slate-300/85 hover:text-white"
                  )}
                >
                  <IndianRupee
                    className={cn(
                      "h-5 w-5 transition-transform",
                      isTabActive("collections") && "scale-105"
                    )}
                  />
                  {hasPendingCollections && (
                    <span className="absolute top-1.5 right-2.5 h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-[#0B1D3A]" />
                  )}
                </div>
                <span
                  className={cn(
                    "text-[10px] font-semibold tracking-tight leading-none mt-0.5 transition-colors",
                    isTabActive("collections")
                      ? "text-[#F2CF7D]"
                      : "text-slate-300/80"
                  )}
                >
                  Collect
                </span>
              </Link>

              {/* 5. More Hub */}
              <Link
                href="/more"
                className="group flex flex-col items-center justify-center py-1 select-none"
              >
                <div
                  className={cn(
                    "relative flex h-9 w-12 items-center justify-center rounded-2xl transition-all duration-200 group-active:scale-92",
                    isTabActive("more")
                      ? "lf-3d-tab-active text-[#F2CF7D] -translate-y-0.5"
                      : "text-slate-300/85 hover:text-white"
                  )}
                >
                  <Menu
                    className={cn(
                      "h-5 w-5 transition-transform",
                      isTabActive("more") && "scale-105"
                    )}
                  />
                </div>
                <span
                  className={cn(
                    "text-[10px] font-semibold tracking-tight leading-none mt-0.5 transition-colors",
                    isTabActive("more") ? "text-[#F2CF7D]" : "text-slate-300/80"
                  )}
                >
                  More
                </span>
              </Link>
            </div>
          </nav>
        </div>

        <GlobalSearchModal open={searchOpen} onOpenChange={setSearchOpen} />
      </div>
    </div>
  );
}
