/**
 * Three-tier role model and server-side API authorization.
 *
 * `admin` is a platform operator, `tenant_owner` owns exactly one store, and
 * `employee` is scoped to their employer's tenant through an Access → Position.
 * Clerk organization switching is never consulted when resolving a tenant.
 */
import type { PermissionFlag, PermissionSet } from "./rbac";

export type SystemRole = "admin" | "tenant_owner" | "employee";
export type MembershipRole = "tenant_owner" | "employee";
export type MembershipStatus = "active" | "invited" | "suspended";

export const ALL_PERMISSIONS: PermissionFlag[] = [
  "canViewReports",
  "canViewFinances",
  "canEditMenu",
  "canManageInventory",
  "canManageMarketing",
  "canManageAccess",
  "canEditSettings",
  "canRefundOrders",
  "canApplyDiscounts",
];

/** Least privilege for a PIN-only employee without an assigned position. */
export const LEAST_PRIVILEGE_PERMISSIONS: PermissionSet = Object.fromEntries(
  ALL_PERMISSIONS.map((flag) => [flag, false]),
) as PermissionSet;

export function fullPermissions(): PermissionSet {
  return Object.fromEntries(ALL_PERMISSIONS.map((flag) => [flag, true])) as PermissionSet;
}

/** Map a positions.permissions JSONB row onto the canonical flag set. */
export function permissionsFromPositionRow(
  permissions: Record<string, unknown> | null | undefined,
): PermissionSet {
  if (!permissions) return { ...LEAST_PRIVILEGE_PERMISSIONS };
  return Object.fromEntries(
    ALL_PERMISSIONS.map((flag) => [flag, permissions[flag] === true]),
  ) as PermissionSet;
}

/** Owners/admins get every permission; employees only their position's flags. */
export function permissionsForRole(
  role: SystemRole,
  positionPermissions?: Record<string, unknown> | null,
): PermissionSet {
  if (role === "admin" || role === "tenant_owner") return fullPermissions();
  return permissionsFromPositionRow(positionPermissions);
}

export const DEFAULT_CASHIER_PERMISSIONS: PermissionSet = {
  ...LEAST_PRIVILEGE_PERMISSIONS,
  canApplyDiscounts: false,
};

/** A console-only employee may have no section permissions and belongs on /pos. */
export function hasConsoleAccess(permissions: PermissionSet): boolean {
  return (
    permissions.canViewReports ||
    permissions.canViewFinances ||
    permissions.canEditMenu ||
    permissions.canManageInventory ||
    permissions.canManageMarketing ||
    permissions.canManageAccess ||
    permissions.canEditSettings
  );
}

function envList(name: string): string[] {
  return (process.env[name] ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

/**
 * Read `role` from a Clerk session claim bag, accepting both a custom JWT
 * template (`metadata.role`) and Clerk Public Metadata (`publicMetadata.role`).
 */
export function roleFromClaims(claims: unknown): string | null {
  if (!claims || typeof claims !== "object") return null;
  const record = claims as Record<string, unknown>;
  for (const key of ["metadata", "publicMetadata"] as const) {
    const metadata = record[key];
    if (!metadata || typeof metadata !== "object") continue;
    const role = (metadata as Record<string, unknown>).role;
    if (typeof role === "string" && role.trim()) return role.trim();
  }
  return null;
}

/**
 * Platform admins are recognized by any of: Clerk role metadata, a
 * `PLATFORM_ADMIN_EMAILS` match, or a `PLATFORM_ADMIN_USER_IDS` match.
 */
export function isPlatformAdminUser(
  userId: string | null | undefined,
  metadataRole: string | null | undefined,
  email?: string | null,
): boolean {
  if (metadataRole === "admin") return true;

  const normalizedEmail = email?.trim().toLowerCase();
  if (normalizedEmail) {
    const emails = envList("PLATFORM_ADMIN_EMAILS").map((entry) => entry.toLowerCase());
    if (emails.includes(normalizedEmail)) return true;
  }

  if (!userId) return false;
  return envList("PLATFORM_ADMIN_USER_IDS").includes(userId);
}

export type MembershipDescriptor = {
  id: string;
  tenantId: string;
  userId: string | null;
  email: string;
  role: MembershipRole;
  employeeId: string | null;
  status: MembershipStatus;
};

export type TenantDescriptor = {
  id: string;
  name: string;
  ownerUserId: string | null;
  status?: string | null;
};

export type ResolvedMembership = {
  membership: MembershipDescriptor;
  /** True when an `invited` row was claimed by the signed-in email. */
  claimedInvite: boolean;
};

/**
 * Pick the membership for a user: a signed-in binding first, then an unclaimed
 * invitation matching the verified email. Never consults Clerk orgId.
 */
export function chooseMembership(
  memberships: MembershipDescriptor[],
  userId: string | null,
  email: string | null,
): ResolvedMembership | null {
  const normalizedEmail = email?.trim().toLowerCase() || null;
  const byUser = userId
    ? memberships.find((row) => row.userId === userId && row.status !== "suspended")
    : undefined;
  if (byUser) return { membership: byUser, claimedInvite: false };

  if (normalizedEmail) {
    const invited = memberships.find(
      (row) =>
        row.email.toLowerCase() === normalizedEmail &&
        row.status === "invited" &&
        !row.userId,
    );
    if (invited) return { membership: invited, claimedInvite: true };
  }
  return null;
}

/** Resolve a signed-in user to exactly one tenant + role, or fail closed. */
export function resolveRoleForUser(input: {
  isPlatformAdmin: boolean;
  membership: MembershipDescriptor | null;
}): SystemRole {
  if (input.isPlatformAdmin) return "admin";
  return input.membership?.role === "tenant_owner" ? "tenant_owner" : "employee";
}

export class CrossTenantAccessError extends Error {
  status = 403 as const;
  constructor(message = "Cross-tenant access denied") {
    super(message);
    this.name = "CrossTenantAccessError";
  }
}

/**
 * Reject any client-supplied tenantId that differs from the server-resolved
 * tenant. A missing requested tenant is allowed (server value is used).
 */
export function assertSameTenant(
  contextTenantId: string | null | undefined,
  requestedTenantId: unknown,
): void {
  if (typeof requestedTenantId !== "string" || requestedTenantId.trim() === "") return;
  if (!contextTenantId || requestedTenantId.trim() !== contextTenantId) {
    throw new CrossTenantAccessError();
  }
}

/** Pull a client-supplied tenantId from a query string or parsed body. */
export function requestedTenantIdFrom(input: {
  url?: string;
  body?: unknown;
}): string | undefined {
  try {
    if (input.url) {
      const value = new URL(input.url, "http://localhost").searchParams.get("tenantId");
      if (value) return value;
    }
  } catch {
    // Ignore malformed URLs; body lookup below still applies.
  }
  if (input.body && typeof input.body === "object") {
    const record = input.body as Record<string, unknown>;
    const value = record.tenantId ?? record.tenant_id;
    if (typeof value === "string") return value;
  }
  return undefined;
}

/** Map a mutation slice to the permission an employee needs to write it. */
export function permissionForStateSlice(slice: string): PermissionFlag | null {
  switch (slice) {
    case "general":
    case "receipt":
    case "delivery":
    case "security":
    case "loyalty":
      return "canEditSettings";
    case "menu":
    case "catalogItems":
      return "canEditMenu";
    case "stock":
    case "stockBalances":
    case "stockMovements":
      return "canManageInventory";
    case "employees":
    case "positions":
    case "registers":
      return "canManageAccess";
    case "customers":
    case "customerGroups":
      return "canManageMarketing";
    default:
      return null;
  }
}
