import type { ReactNode } from "react";
import { PosStoreProvider } from "@/lib/pos-store";
import { SessionProvider } from "@/lib/session-context";
import { getServerTenantContext } from "@/lib/tenant";

/**
 * Resolves the signed-in user's single tenant + role on the server and
 * re-hydrates the POS/console store under that tenant namespace. The resolved
 * session is also exposed to client components (sidebar role badge, nav
 * filtering, Access guards) without any Clerk organization switching.
 */
export async function TenantProvider({ children }: { children: ReactNode }) {
  const tenant = await getServerTenantContext();
  return (
    <SessionProvider
      value={{
        role: tenant.role,
        isPlatformAdmin: tenant.isPlatformAdmin,
        tenantId: tenant.tenantId,
        tenantName: tenant.tenantName ?? "",
        employeeName: tenant.employeeName,
        positionTitle: tenant.positionTitle,
        permissions: tenant.permissions,
        consoleAccess: tenant.consoleAccess,
        membershipStatus: tenant.membershipStatus,
        tenantStatus: tenant.tenantStatus === "suspended" ? "suspended" : "active",
      }}
    >
      <PosStoreProvider tenantId={tenant.tenantId}>{children}</PosStoreProvider>
    </SessionProvider>
  );
}
