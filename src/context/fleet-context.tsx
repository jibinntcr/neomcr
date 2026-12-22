"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { toast } from "sonner";
import {
  computeDashboardMetrics,
  fetchAllFleetData,
  getDemoActiveProfileId,
  getOfflineQueue,
  getSimulatedOffline,
  isCurrentlyOffline,
  loadDemoDb,
  resetDemoDatabase,
  setDemoActiveProfileId,
  setSimulatedOffline,
  syncOfflineQueue,
} from "@/lib/repository";
import {
  getActiveDataMode,
  getSupabaseBrowserClient,
} from "@/lib/supabase/client";
import type {
  AuditLogRecord,
  CollectionRecord,
  Customer,
  DashboardMetrics,
  DataMode,
  DispatchRecord,
  Driver,
  FreightSettlement,
  LocationRecord,
  Product,
  Profile,
  TransportAgency,
  UserRole,
  Vehicle,
  VoucherRecord,
} from "@/types/fleet";

const DEMO_LOGGED_OUT_KEY = "lorryfleet_demo_logged_out_v3";

interface FleetContextValue {
  dataMode: DataMode;
  loading: boolean;
  currentUser: Profile | null;
  isOffline: boolean;
  simulatedOffline: boolean;
  offlineQueueCount: number;
  dispatches: DispatchRecord[];
  vouchers: VoucherRecord[];
  settlements: FreightSettlement[];
  collections: CollectionRecord[];
  auditLogs: AuditLogRecord[];
  customers: Customer[];
  agencies: TransportAgency[];
  drivers: Driver[];
  vehicles: Vehicle[];
  locations: LocationRecord[];
  products: Product[];
  employees: Profile[];
  metrics: DashboardMetrics;
  refreshData: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (params: {
    email: string;
    password: string;
    fullName: string;
    role: UserRole;
  }) => Promise<void>;
  signOut: () => Promise<void>;
  switchDemoProfile: (profileId: string) => void;
  toggleSimulatedOffline: (offline: boolean) => void;
  triggerOfflineSync: () => Promise<void>;
  resetDemoData: () => Promise<void>;
}

const FleetContext = createContext<FleetContextValue | null>(null);

export function FleetProvider({ children }: { children: React.ReactNode }) {
  const [dataMode, setDataMode] = useState<DataMode>(getActiveDataMode());
  const [loading, setLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState<Profile | null>(null);
  const [isOffline, setIsOffline] = useState(false);
  const [simulatedOffline, setSimulatedOfflineState] = useState(false);
  const [offlineQueueCount, setOfflineQueueCount] = useState(0);

  const [dispatches, setDispatches] = useState<DispatchRecord[]>([]);
  const [vouchers, setVouchers] = useState<VoucherRecord[]>([]);
  const [settlements, setSettlements] = useState<FreightSettlement[]>([]);
  const [collections, setCollections] = useState<CollectionRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [agencies, setAgencies] = useState<TransportAgency[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [locations, setLocations] = useState<LocationRecord[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [employees, setEmployees] = useState<Profile[]>([]);

  const syncNetworkIndicators = useCallback(() => {
    setIsOffline(isCurrentlyOffline());
    setSimulatedOfflineState(getSimulatedOffline());
    setOfflineQueueCount(getOfflineQueue().length);
  }, []);

  const loadDataForUser = useCallback(async (user: Profile | null) => {
    if (!user) {
      setDispatches([]);
      setVouchers([]);
      setSettlements([]);
      setCollections([]);
      setAuditLogs([]);
      return;
    }
    const all = await fetchAllFleetData(user);
    if (all.dataMode) {
      setDataMode(all.dataMode);
    }
    setDispatches(all.dispatches);
    setVouchers(all.vouchers);
    setSettlements(all.settlements);
    setCollections(all.collections);
    setAuditLogs(all.auditLogs);
    setCustomers(all.customers);
    setAgencies(all.agencies);
    setDrivers(all.drivers);
    setVehicles(all.vehicles);
    setLocations(all.locations);
    setProducts(all.products);
    setEmployees(all.employees);
    return all;
  }, []);

  const resolveSession = useCallback(async () => {
    setLoading(true);
    try {
      if (dataMode === "supabase") {
        const supabase = getSupabaseBrowserClient()!;
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!session?.user) {
          setCurrentUser(null);
          setLoading(false);
          return;
        }
        const { data: profileRow } = await supabase
          .from("profiles")
          .select("*")
          .eq("id", session.user.id)
          .single();

        const userProfile: Profile = (profileRow as Profile) || {
          id: session.user.id,
          employee_code: "EMP-SUPA",
          full_name:
            (session.user.user_metadata?.full_name as string) ||
            session.user.email?.split("@")[0] ||
            "Operator",
          email: session.user.email || "",
          phone: "",
          role:
            (session.user.user_metadata?.role as UserRole) ||
            "dispatch_operator",
          designation: "Fleet User",
          is_active: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        setCurrentUser(userProfile);
        await loadDataForUser(userProfile);
      } else {
        // Cloud PostgreSQL (/api/fleet) or Local Workspace Mode
        const loggedOut =
          typeof window !== "undefined" &&
          window.localStorage.getItem(DEMO_LOGGED_OUT_KEY) === "true";
        const db = loadDemoDb();
        const activeId = getDemoActiveProfileId();
        const fallbackUser =
          db.profiles.find((p) => p.id === activeId) || db.profiles[0];

        if (loggedOut) {
          // Probe backend mode & employees list even while signed out
          const probe = await fetchAllFleetData(fallbackUser);
          if (probe.dataMode) setDataMode(probe.dataMode);
          setEmployees(probe.employees.length > 0 ? probe.employees : db.profiles);
          setCurrentUser(null);
          setLoading(false);
          return;
        }

        const loaded = await loadDataForUser(fallbackUser);
        const empList =
          loaded && loaded.employees.length > 0
            ? loaded.employees
            : db.profiles;
        const resolvedProfile =
          empList.find((p) => p.id === activeId) || empList[0] || fallbackUser;
        setCurrentUser(resolvedProfile);
        if (resolvedProfile.role !== fallbackUser.role) {
          await loadDataForUser(resolvedProfile);
        }
      }
    } finally {
      syncNetworkIndicators();
      setLoading(false);
    }
  }, [dataMode, loadDataForUser, syncNetworkIndicators]);

  const refreshData = useCallback(async () => {
    if (!currentUser) return;
    await loadDataForUser(currentUser);
    syncNetworkIndicators();
  }, [currentUser, loadDataForUser, syncNetworkIndicators]);

  const triggerOfflineSync = useCallback(async () => {
    if (!currentUser) return;
    if (isCurrentlyOffline()) {
      toast.info("Device is currently offline. Queued drafts will sync when online.");
      return;
    }
    const count = await syncOfflineQueue(currentUser);
    syncNetworkIndicators();
    if (count > 0) {
      await loadDataForUser(currentUser);
      toast.success(`Synced ${count} offline dispatch record(s) to database.`);
    }
  }, [currentUser, loadDataForUser, syncNetworkIndicators]);

  useEffect(() => {
    resolveSession();

    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
  }, [resolveSession]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleOnline = () => {
      syncNetworkIndicators();
      triggerOfflineSync();
    };
    const handleOffline = () => {
      syncNetworkIndicators();
    };
    const handleDbUpdate = () => {
      if (currentUser) {
        loadDataForUser(currentUser);
      }
      syncNetworkIndicators();
    };
    const handleAuthUpdate = () => {
      resolveSession();
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("lorryfleet-db-updated", handleDbUpdate);
    window.addEventListener("lorryfleet-network-updated", syncNetworkIndicators);
    window.addEventListener("lorryfleet-auth-updated", handleAuthUpdate);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("lorryfleet-db-updated", handleDbUpdate);
      window.removeEventListener(
        "lorryfleet-network-updated",
        syncNetworkIndicators
      );
      window.removeEventListener("lorryfleet-auth-updated", handleAuthUpdate);
    };
  }, [currentUser, loadDataForUser, resolveSession, syncNetworkIndicators, triggerOfflineSync]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      if (dataMode === "supabase") {
        const supabase = getSupabaseBrowserClient()!;
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (error) throw new Error(error.message);
        await resolveSession();
        return;
      }

      // Cloud Postgres or Local Workspace sign-in by email match
      const pool = employees.length > 0 ? employees : loadDemoDb().profiles;
      const matched =
        pool.find(
          (p) => p.email.toLowerCase() === email.trim().toLowerCase()
        ) || pool[0];
      if (typeof window !== "undefined") {
        window.localStorage.setItem(DEMO_LOGGED_OUT_KEY, "false");
      }
      setDemoActiveProfileId(matched.id);
      await resolveSession();
    },
    [dataMode, employees, resolveSession]
  );

  const signUp = useCallback(
    async (params: {
      email: string;
      password: string;
      fullName: string;
      role: UserRole;
    }) => {
      if (dataMode === "supabase") {
        const supabase = getSupabaseBrowserClient()!;
        const { error } = await supabase.auth.signUp({
          email: params.email,
          password: params.password,
          options: {
            data: {
              full_name: params.fullName,
              role: params.role,
            },
          },
        });
        if (error) throw new Error(error.message);
        toast.success("Account created! Signing in...");
        await resolveSession();
        return;
      }

      toast.info("In Local Demo Mode, select any role profile immediately.");
      await signIn(params.email, params.password);
    },
    [dataMode, resolveSession, signIn]
  );

  const signOut = useCallback(async () => {
    if (dataMode === "supabase") {
      const supabase = getSupabaseBrowserClient()!;
      await supabase.auth.signOut();
      setCurrentUser(null);
      return;
    }
    if (typeof window !== "undefined") {
      window.localStorage.setItem(DEMO_LOGGED_OUT_KEY, "true");
    }
    setCurrentUser(null);
  }, [dataMode]);

  const switchDemoProfile = useCallback(
    (profileId: string) => {
      if (dataMode === "supabase") return;
      if (typeof window !== "undefined") {
        window.localStorage.setItem(DEMO_LOGGED_OUT_KEY, "false");
      }
      setDemoActiveProfileId(profileId);
      const pool = employees.length > 0 ? employees : loadDemoDb().profiles;
      const target = pool.find((p) => p.id === profileId);
      if (target) {
        toast.success(`Switched active role to ${target.full_name} (${target.role})`);
      }
    },
    [dataMode, employees]
  );

  const toggleSimulatedOffline = useCallback(
    (offline: boolean) => {
      setSimulatedOffline(offline);
      syncNetworkIndicators();
      if (!offline) {
        setTimeout(() => {
          triggerOfflineSync();
        }, 150);
      } else {
        toast.warning("Simulated Offline Mode enabled — new dispatches will queue locally.");
      }
    },
    [syncNetworkIndicators, triggerOfflineSync]
  );

  const resetDemoData = useCallback(async () => {
    if (dataMode !== "demo") return;
    resetDemoDatabase();
    await resolveSession();
    toast.success("All local fleet data cleared. Active Admin: Muneer K H.");
  }, [dataMode, resolveSession]);

  const metrics = useMemo(() => {
    const fallbackActor: Profile = currentUser || {
      id: "anon",
      employee_code: "ANON",
      full_name: "Guest",
      email: "",
      phone: "",
      role: "viewer",
      designation: "",
      is_active: true,
      created_at: "",
      updated_at: "",
    };
    return computeDashboardMetrics({
      dispatches,
      vouchers,
      settlements,
      actor: fallbackActor,
    });
  }, [currentUser, dispatches, settlements, vouchers]);

  const value: FleetContextValue = {
    dataMode,
    loading,
    currentUser,
    isOffline,
    simulatedOffline,
    offlineQueueCount,
    dispatches,
    vouchers,
    settlements,
    collections,
    auditLogs,
    customers,
    agencies,
    drivers,
    vehicles,
    locations,
    products,
    employees,
    metrics,
    refreshData,
    signIn,
    signUp,
    signOut,
    switchDemoProfile,
    toggleSimulatedOffline,
    triggerOfflineSync,
    resetDemoData,
  };

  return (
    <FleetContext.Provider value={value}>{children}</FleetContext.Provider>
  );
}

export function useFleet(): FleetContextValue {
  const ctx = useContext(FleetContext);
  if (!ctx) {
    throw new Error("useFleet must be used inside FleetProvider");
  }
  return ctx;
}
