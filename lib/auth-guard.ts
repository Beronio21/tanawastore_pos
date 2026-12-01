/**
 * Server-only API authorization guard.
 *
 * Kept out of `lib/auth-roles.ts` so client components can import the pure
 * role/permission model without pulling Clerk's server-only modules into the
 * browser bundle.
 */
import type { PermissionFlag } from "./rbac";
import { getRequestTenantContext, type TenantContext } from "./tenant";

export type PermissionGuardResult =
  | { ok: true; context: TenantContext }
  | { ok: false; status: 401 | 403; error: string };

export type PlatformAdminGuardResult =
  | { ok: true; context: TenantContext }
  | { ok: false; status: 401 | 403; error: string };

/**
 * Resolve the Clerk/register tenant context and enforce an optional Position
 * permission. Suspended stores and accounts fail closed with 403.
 */
export async function requireTenantPermission(
  permissionKey?: PermissionFlag,
): Promise<PermissionGuardResult> {
  const context = await getRequestTenantContext();
  if (!context) return { ok: false, status: 401, error: "Authentication required" };
  if (context.membershipStatus === "suspended" || context.tenantStatus === "suspended") {
    return { ok: false, status: 403, error: "This store or account is suspended" };
  }
  if (permissionKey && !context.permissions[permissionKey]) {
    return { ok: false, status: 403, error: `Permission denied: ${permissionKey}` };
  }
  return { ok: true, context };
}

/**
 * Platform-admin guard for `/api/v1/admin/*`. Every non-admin caller — store
 * owners and employees included — fails closed with 403 Forbidden.
 */
export async function requirePlatformAdmin(): Promise<PlatformAdminGuardResult> {
  const guard = await requireTenantPermission();
  if (!guard.ok) return guard;
  if (!guard.context.isPlatformAdmin) {
    return { ok: false, status: 403, error: "Forbidden: platform admin access required" };
  }
  return { ok: true, context: guard.context };
}
