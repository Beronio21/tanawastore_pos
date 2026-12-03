/**
 * Server tenant context resolution and signed register pairing sessions.
 *
 * Tenant naming/storage helpers live in `lib/tenant-keys.ts` so client bundles
 * never import Clerk's server-only modules.
 */
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { cache } from "react";
import { connection } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import {
  fullPermissions,
  isPlatformAdminUser,
  permissionsForRole,
  roleFromClaims,
  resolveRoleForUser,
  DEFAULT_CASHIER_PERMISSIONS,
  type MembershipDescriptor,
  type MembershipStatus,
  type SystemRole,
} from "./auth-roles";
import { permissionsFromStructuredConsole, type PermissionSet, type StructuredConsolePermissions } from "./rbac";
import { claimEmployeeMembership } from "./owner-sync";
import {
  ONBOARDING_COOKIE,
  REGISTER_COOKIE,
  resolveTenantId,
  resolveTenantRole,
  tenantStorageKeys,
  type RegisterSession,
  type TenantRole,
} from "./tenant-keys";

export {
  ONBOARDING_COOKIE,
  REGISTER_COOKIE,
  resolveTenantId,
  resolveTenantRole,
  tenantStorageKeys,
};
export type { RegisterSession, TenantRole };

export type TenantContext = {
  tenantId: string;
  userId: string | null;
  orgId: string | null;
  orgRole: string | null;
  /** Single resolved tier: platform admin, store owner, or scoped employee. */
  role: SystemRole;
  email: string | null;
  tenantName: string | null;
  isPlatformAdmin: boolean;
  employeeId: string | null;
  employeeName: string | null;
  positionId: string | null;
  positionTitle: string | null;
  permissions: PermissionSet;
  /** Raw Position console matrix; null for owners/admins (full access). */
  consoleAccess: StructuredConsolePermissions | null;
  membershipStatus: MembershipStatus | null;
  tenantStatus: string | null;
  /** True when the caller is a paired register device rather than a Clerk user. */
  registerSession: RegisterSession | null;
};

function sessionSecret(): string {
  return process.env.REGISTER_SESSION_SECRET ?? process.env.CLERK_SECRET_KEY ?? "tanawa-dev-register-secret";
}

function base64url(value: string): string {
  return Buffer.from(value, "utf8").toString("base64url");
}

function sign(value: string): string {
  return createHmac("sha256", sessionSecret()).update(value).digest("base64url");
}

/** Sign a register device payload for the HttpOnly pairing cookie. */
export function signRegisterSession(session: RegisterSession): string {
  const payload = base64url(JSON.stringify(session));
  return `${payload}.${sign(payload)}`;
}

/** Verify and decode a register pairing cookie. Returns null when tampered. */
export function verifyRegisterSession(raw: string | undefined | null): RegisterSession | null {
  if (!raw) return null;
  const [payload, signature] = raw.split(".");
  if (!payload || !signature) return null;
  const expected = sign(payload);
  const given = Buffer.from(signature);
  const wanted = Buffer.from(expected);
  if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Partial<RegisterSession>;
    if (!parsed.tenantId || !parsed.locationId || !parsed.registerId) return null;
    return {
      tenantId: parsed.tenantId,
      locationId: parsed.locationId,
      registerId: parsed.registerId,
      registerTitle: parsed.registerTitle ?? "Register",
    };
  } catch {
    return null;
  }
}

function claimString(claims: unknown, key: string): string | null {
  if (!claims || typeof claims !== "object") return null;
  const value = (claims as Record<string, unknown>)[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function metadataRole(claims: unknown): string | null {
  return roleFromClaims(claims);
}

function normalizeEmail(value: string | null | undefined): string | null {
  const email = value?.trim().toLowerCase();
  return email ? email : null;
}

/**
 * Test-only platform-admin preview used by the Phase 6 e2e suite. It is
 * ignored outside `E2E_TEST_MODE` and never enabled in production.
 */
async function e2eAdminPreview(): Promise<boolean> {
  if (process.env.E2E_TEST_MODE !== "1" || process.env.NODE_ENV === "production") return false;
  try {
    const { cookies } = await import("next/headers");
    const store = await cookies();
    return store.get("tanawa_e2e_admin")?.value === "1";
  } catch {
    return false;
  }
}

/** Server-only email fallback: Clerk's primary verified address. */
async function primaryEmail(): Promise<string | null> {
  try {
    const { currentUser } = await import("@clerk/nextjs/server");
    const user = await currentUser();
    return normalizeEmail(user?.primaryEmailAddress?.emailAddress);
  } catch {
    return null;
  }
}

type AdminSignals = { role: string | null; email: string | null };

/**
 * Fallback admin signals read from Clerk's Backend API when the session token
 * carries no role claim. This makes Clerk Public Metadata work immediately
 * without configuring a custom JWT template.
 *
 * Wrapped in React's `cache()` so `currentUser()` is deduplicated within a
 * single request/render without relying on `Date.now()` (which breaks Next.js
 * Cache Components prerendering).
 */
const cachedClerkAdminSignals = cache(async (userId: string): Promise<AdminSignals> => {
  let signals: AdminSignals = { role: null, email: null };
  try {
    const { currentUser } = await import("@clerk/nextjs/server");
    const user = await currentUser();
    if (user) {
      const role = (user.publicMetadata as Record<string, unknown> | undefined)?.role;
      signals = {
        role: typeof role === "string" && role.trim() ? role.trim() : null,
        email: normalizeEmail(user.primaryEmailAddress?.emailAddress),
      };
    }
  } catch {
    return signals;
  }
  return signals;
});

async function clerkAdminSignals(userId: string): Promise<AdminSignals> {
  return cachedClerkAdminSignals(userId);
}

function toMembership(row: typeof schema.tenantMemberships.$inferSelect): MembershipDescriptor {
  return {
    id: row.id,
    tenantId: row.tenantId,
    userId: row.userId,
    email: row.email,
    role: row.role,
    employeeId: row.employeeId,
    status: row.status,
  };
}

/**
 * Resolve the caller's single tenant, role and Position permissions on the
 * server. Clerk organization switching (`orgId`) is never used to pick a
 * tenant: membership rows in PostgreSQL are the only source of truth.
 */
export async function getServerTenantContext(): Promise<TenantContext> {
  try {
    await connection();
  } catch {
    // Outside a Next.js request scope (e.g. Vitest) connection() throws; ignore.
  }
  const { auth } = await import("@clerk/nextjs/server");
  const session = await auth();
  const orgId = session.orgId ?? null;
  const userId = session.userId ?? null;
  const claims = session.sessionClaims;
  const claimsRole = metadataRole(claims);
  let email = normalizeEmail(claimString(claims, "email"));
  let admin = isPlatformAdminUser(userId, claimsRole, email) || (await e2eAdminPreview());

  // Fall back to Clerk's Backend API so Public Metadata admins and admins
  // allow-listed by email are detected even without a custom JWT template.
  if (!admin && userId) {
    const fallback = await clerkAdminSignals(userId);
    if (!email) email = fallback.email;
    admin = isPlatformAdminUser(userId, fallback.role ?? claimsRole, email);
  }

  const base: TenantContext = {
    tenantId: resolveTenantId(userId),
    userId,
    orgId,
    orgRole: session.orgRole ?? null,
    role: admin ? "admin" : "tenant_owner",
    email,
    tenantName: null,
    isPlatformAdmin: admin,
    employeeId: null,
    employeeName: null,
    positionId: null,
    positionTitle: null,
    permissions: fullPermissions(),
    consoleAccess: null,
    membershipStatus: null,
    tenantStatus: null,
    registerSession: null,
  };

  const db = getDb();
  if (!db || !userId) return base;

  try {
    let rows = await db
      .select()
      .from(schema.tenantMemberships)
      .where(eq(schema.tenantMemberships.userId, userId))
      .limit(1);

    if (rows.length === 0) {
      if (!email) email = await primaryEmail();
      if (email) {
        const [invited] = await db
          .select()
          .from(schema.tenantMemberships)
          .where(and(
            eq(schema.tenantMemberships.email, email),
            eq(schema.tenantMemberships.status, "invited"),
            isNull(schema.tenantMemberships.userId),
          ))
          .limit(1);
        if (invited) {
          // Claim the invitation: bind the Clerk user to the employer's tenant.
          await db.update(schema.tenantMemberships)
            .set({ userId, status: "active" })
            .where(eq(schema.tenantMemberships.id, invited.id));
          if (invited.employeeId) {
            await db.update(schema.employees)
              .set({ clerkUserId: userId, email })
              .where(and(
                eq(schema.employees.tenantId, invited.tenantId),
                eq(schema.employees.id, invited.employeeId),
              ));
          }
          rows = [{ ...invited, userId, status: "active" }];
        }
      }
    }

    if (rows.length === 0) {
      // An employee added with an email address but never signed in before
      // memberships were created: bind the Clerk user to that store so the
      // Position's console/POS permissions apply on this first sign-in.
      if (!email) email = await primaryEmail();
      const claimed = await claimEmployeeMembership(db, userId, email);
      if (claimed) rows = [claimed];
    }

    if (rows.length === 0) {
      // Legacy owners created a tenants row before memberships existed.
      const [owned] = await db
        .select()
        .from(schema.tenants)
        .where(eq(schema.tenants.ownerUserId, userId))
        .limit(1);
      if (owned) {
        if (!email) email = await primaryEmail();
        const membershipEmail = email ?? `owner-${userId}@tanawa.local`;
        const [created] = await db
          .insert(schema.tenantMemberships)
          .values({
            id: randomUUID(),
            tenantId: owned.id,
            userId,
            email: membershipEmail,
            role: "tenant_owner",
            status: "active",
          })
          .onConflictDoUpdate({
            target: [schema.tenantMemberships.tenantId, schema.tenantMemberships.email],
            set: { userId, role: "tenant_owner", status: "active" },
          })
          .returning();
        if (created) rows = [created];
      }
    }

    if (rows.length === 0) return { ...base, email };

    const membership = toMembership(rows[0]);
    const role = resolveRoleForUser({ isPlatformAdmin: admin, membership });
    const [tenantRow] = await db
      .select()
      .from(schema.tenants)
      .where(eq(schema.tenants.id, membership.tenantId))
      .limit(1);

    let employeeId = membership.employeeId;
    let employeeName: string | null = null;
    let positionId: string | null = null;
    let positionTitle: string | null = null;
    let positionPermissions: Record<string, unknown> | null = null;
    let positionConsolePermissions: Record<string, "none" | "view" | "full"> | null = null;

    const [employee] = await db
      .select()
      .from(schema.employees)
      .where(and(
        eq(schema.employees.tenantId, membership.tenantId),
        employeeId
          ? eq(schema.employees.id, employeeId)
          : eq(schema.employees.clerkUserId, userId),
      ))
      .limit(1);
    if (employee) {
      employeeId = employee.id;
      employeeName = employee.name;
      positionId = employee.positionId;
      if (employee.status === "suspended" && membership.status !== "suspended") {
        membership.status = "suspended";
      }
      if (positionId) {
        const [position] = await db
          .select()
          .from(schema.positions)
          .where(and(
            eq(schema.positions.tenantId, membership.tenantId),
            eq(schema.positions.id, positionId),
          ))
          .limit(1);
        if (position) {
          positionTitle = position.title;
          positionPermissions = position.permissions;
          positionConsolePermissions = position.consolePermissions;
        }
      }
    }

    return {
      ...base,
      tenantId: membership.tenantId,
      email: membership.email,
      tenantName: tenantRow?.name ?? null,
      role,
      employeeId,
      employeeName,
      positionId,
      positionTitle,
      permissions: role === "employee"
        ? positionConsolePermissions && Object.values(positionConsolePermissions).some((level) => level !== "none")
          ? permissionsFromStructuredConsole(positionConsolePermissions)
          : permissionsForRole("employee", positionPermissions)
        : fullPermissions(),
      consoleAccess: role === "employee" ? positionConsolePermissions : null,
      membershipStatus: membership.status,
      tenantStatus: tenantRow?.status ?? null,
    };
  } catch {
    // Fail closed: a database error must never escalate the caller to owner.
    return {
      ...base,
      role: "employee",
      permissions: { ...DEFAULT_CASHIER_PERMISSIONS },
      membershipStatus: null,
    };
  }
}

export function cookieFromRequest(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

/** Resolve a tenant for API calls authenticated by either Clerk or a register cookie. */
export async function getRequestTenantContext(rawCookie?: string | null): Promise<TenantContext | null> {
  const registerSession = verifyRegisterSession(rawCookie);
  if (registerSession) {
    return {
      tenantId: registerSession.tenantId,
      userId: null,
      orgId: null,
      orgRole: "register",
      role: "employee",
      email: null,
      tenantName: null,
      isPlatformAdmin: false,
      employeeId: null,
      employeeName: null,
      positionId: null,
      positionTitle: null,
      permissions: { ...DEFAULT_CASHIER_PERMISSIONS },
      consoleAccess: null,
      membershipStatus: "active",
      tenantStatus: null,
      registerSession,
    };
  }
  const context = await getServerTenantContext();
  // Platform admins authenticate by role even when a test harness has no Clerk user.
  if (!context.userId && !context.isPlatformAdmin) return null;
  return context;
}
