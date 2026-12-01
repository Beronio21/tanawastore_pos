"use client";

/**
 * Client-visible slice of the server-resolved tenant context.
 *
 * Hydrated by `TenantProvider` from `getServerTenantContext()` so the sidebar
 * can show the store + role without ever consulting Clerk organizations.
 */
import { createContext, useContext, type ReactNode } from "react";
import { fullPermissions, type SystemRole } from "./auth-roles";
import type { PermissionSet } from "./rbac";

export type SessionContextValue = {
  role: SystemRole;
  isPlatformAdmin: boolean;
  tenantName: string;
  employeeName: string | null;
  positionTitle: string | null;
  permissions: PermissionSet;
  membershipStatus: "active" | "invited" | "suspended" | null;
  tenantStatus: "active" | "suspended" | null;
};

export const DEFAULT_SESSION: SessionContextValue = {
  role: "tenant_owner",
  isPlatformAdmin: false,
  tenantName: "",
  employeeName: null,
  positionTitle: null,
  permissions: fullPermissions(),
  membershipStatus: "active",
  tenantStatus: "active",
};

const SessionContext = createContext<SessionContextValue>(DEFAULT_SESSION);

export function SessionProvider({
  value,
  children,
}: {
  value: SessionContextValue;
  children: ReactNode;
}) {
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  return useContext(SessionContext);
}

/** Color treatment for the sidebar role pill. */
export function roleBadgeLabel(session: SessionContextValue): string {
  if (session.isPlatformAdmin || session.role === "admin") return "Admin";
  if (session.role === "tenant_owner") return "Owner";
  return session.positionTitle || "Employee";
}
