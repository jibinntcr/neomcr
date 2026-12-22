"use client";

import React, { useState } from "react";
import {
  Building2,
  CheckCircle2,
  Lock,
  ShieldCheck,
  Truck,
  UserCheck,
} from "lucide-react";
import { toast } from "sonner";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { UserRole } from "@/types/fleet";

export function LoginScreen() {
  const { dataMode, employees, signIn, signUp, switchDemoProfile } = useFleet();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("muneerkh786@gmail.com");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState<UserRole>("dispatch_operator");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (mode === "signin") {
        await signIn(email, password);
        toast.success("Welcome to LORRYFLEET");
      } else {
        await signUp({ email, password, fullName, role });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B1D3A] text-white flex flex-col justify-center px-4 py-10">
      <div className="mx-auto w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        {/* Brand Identity Panel */}
        <div className="lg:col-span-6 space-y-5">
          <div className="inline-flex items-center gap-3 rounded-2xl bg-white/10 border border-[#C89B3C]/40 px-4 py-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#C89B3C] text-[#0B1D3A] font-black text-lg">
              LF
            </div>
            <div>
              <p className="text-xs font-bold tracking-widest text-[#E3BC63] uppercase">
                INTERSTATE CARGO &amp; PANEL LOGISTICS
              </p>
              <h1 className="text-xl font-extrabold tracking-tight text-white">
                LORRYFLEET
              </h1>
            </div>
          </div>

          <h2 className="text-2xl sm:text-3xl font-bold leading-snug text-white">
            Interstate Truck Dispatch, Lorry Hire Vouchers & Freight Margin Control
          </h2>

          <p className="text-sm text-slate-300 leading-relaxed">
            Engineered wood panels logistics platform built for fast night-yard
            mobile dispatch, customer-safe A4 PDF lorry hire vouchers, and
            confidential freight margin reconciliation.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            <div className="rounded-xl bg-white/5 border border-white/10 p-3.5">
              <div className="flex items-center gap-2 text-[#E3BC63] font-semibold text-xs mb-1">
                <Truck className="h-4 w-4" />
                A4 Lorry Hire Vouchers
              </div>
              <p className="text-xs text-slate-300">
                Instant print, download & Android WhatsApp PDF share with zero internal margin exposure.
              </p>
            </div>
            <div className="rounded-xl bg-white/5 border border-white/10 p-3.5">
              <div className="flex items-center gap-2 text-[#E3BC63] font-semibold text-xs mb-1">
                <ShieldCheck className="h-4 w-4" />
                Role-Gated Financials
              </div>
              <p className="text-xs text-slate-300">
                Row-level separation between customer freight and internal transport settlements.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            {dataMode === "postgres" ? (
              <Badge variant="success">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Production Cloud: Neon PostgreSQL + pg_trgm Search Connected
              </Badge>
            ) : dataMode === "supabase" ? (
              <Badge variant="success">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Production Mode: Supabase PostgreSQL Connected
              </Badge>
            ) : (
              <Badge className="bg-[#C89B3C] text-[#0B1D3A] font-bold">
                <Building2 className="h-3.5 w-3.5" />
                Local Workspace Mode
              </Badge>
            )}
          </div>
        </div>

        {/* Sign-In Card */}
        <div className="lg:col-span-6">
          <Card className="border-0 shadow-2xl">
            <CardHeader className="pb-4">
              <div className="flex items-center justify-between">
                <CardTitle className="text-xl">
                  {mode === "signin" ? "Sign in to LORRYFLEET" : "Create Operator Account"}
                </CardTitle>
                <Lock className="h-5 w-5 text-[#C89B3C]" />
              </div>
              <CardDescription>
                {dataMode === "supabase"
                  ? "Authenticate with your LORRYFLEET Supabase credentials."
                  : "Sign in below or tap any role profile to enter Local Demo Mode."}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <form onSubmit={handleSubmit} className="space-y-3.5">
                {mode === "signup" && (
                  <>
                    <div className="space-y-1.5">
                      <Label htmlFor="fullName">Employee Full Name</Label>
                      <Input
                        id="fullName"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Rahul Nair"
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="role">Assigned Role</Label>
                      <select
                        id="role"
                        value={role}
                        onChange={(e) => setRole(e.target.value as UserRole)}
                        className="flex h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900"
                      >
                        <option value="dispatch_operator">Dispatch Operator</option>
                        <option value="accounts">Accounts & Finance</option>
                        <option value="administrator">Administrator</option>
                        <option value="viewer">Viewer (Read-Only)</option>
                      </select>
                    </div>
                  </>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="email">Work Email</Label>
                  <Input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.com"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="password">Password</Label>
                  <Input
                    id="password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    required
                  />
                </div>

                <Button
                  type="submit"
                  variant="gold"
                  size="lg"
                  className="w-full"
                  disabled={submitting}
                >
                  {submitting
                    ? "Authenticating..."
                    : mode === "signin"
                    ? "Sign In to Operations Console"
                    : "Register & Continue"}
                </Button>
              </form>

              {dataMode === "supabase" && (
                <div className="text-center">
                  <button
                    type="button"
                    onClick={() =>
                      setMode(mode === "signin" ? "signup" : "signin")
                    }
                    className="text-xs font-semibold text-[#0B1D3A] underline cursor-pointer"
                  >
                    {mode === "signin"
                      ? "Need an operator login? Create account"
                      : "Already registered? Back to Sign In"}
                  </button>
                </div>
              )}

              {dataMode === "demo" && employees.length > 0 && (
                <div className="border-t border-slate-200 pt-4 space-y-2.5">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <UserCheck className="h-3.5 w-3.5 text-[#C89B3C]" />
                    Quick Demo Role Access (Test RBAC Permissions)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {employees.map((emp) => (
                      <button
                        key={emp.id}
                        type="button"
                        onClick={() => switchDemoProfile(emp.id)}
                        className="flex flex-col items-start rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-left transition hover:border-[#C89B3C] hover:bg-amber-50/40 cursor-pointer"
                      >
                        <span className="text-xs font-bold text-[#0B1D3A]">
                          {emp.full_name}
                        </span>
                        <span className="text-[11px] font-medium text-slate-600">
                          {getRoleLabel(emp.role)}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
