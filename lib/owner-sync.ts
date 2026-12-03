/**
 * Keep the tenant Owner employee row in sync with the signed-in Clerk user.
 *
 * Tenant bootstrap used to seed the Owner with the store slug (`kape`) as its
 * name and login. This helper replaces those placeholders with the Clerk
 * profile (`fullName`, primary email, phone) and stamps `lastLoginAt` on every
 * owner session, so Access → Employees always shows the real person.
 */
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { Database } from "@/db";
import { schema } from "@/db";

function normalizeEmail(value: string | null | undefined): string | null {
  const email = value?.trim().toLowerCase();
  return email ? email : null;
}

type ClerkIdentity = {
  userId: string;
  fullName: string | null;
  email: string | null;
  phone: string | null;
};

async function clerkIdentity(): Promise<ClerkIdentity | null> {
  try {
    const { currentUser } = await import("@clerk/nextjs/server");
    const user = await currentUser();
    if (!user) return null;
    const email = normalizeEmail(user.primaryEmailAddress?.emailAddress);
    const fullName =
      user.fullName?.trim() ||
      [user.firstName, user.lastName].filter(Boolean).join(" ").trim() ||
      (email ? email.split("@")[0] : null);
    const phone = user.primaryPhoneNumber?.phoneNumber?.trim() || null;
    return { userId: user.id, fullName, email, phone };
  } catch {
    return null;
  }
}

function looksLikePlaceholder(value: string | null | undefined, tenantName: string): boolean {
  if (!value) return true;
  const normalized = value.trim().toLowerCase();
  if (!normalized.includes("@")) {
    return (
      normalized === tenantName.trim().toLowerCase() ||
      normalized === tenantName.trim().toLowerCase().replace(/\s+/g, "") ||
      normalized.length <= 4
    );
  }
  return false;
}

/**
 * Claim an employee record that was added with an email address but has never
 * signed in. Returns the now-active membership row so tenant resolution can
 * attach the Clerk session to the employer's store and apply the assigned
 * Position's console/POS permissions. Never throws.
 */
export async function claimEmployeeMembership(
  db: Database,
  userId: string,
  email: string | null,
): Promise<typeof schema.tenantMemberships.$inferSelect | null> {
  const normalized = normalizeEmail(email);
  if (!normalized) return null;
  try {
    const candidates = await db
      .select()
      .from(schema.employees)
      .where(and(
        eq(schema.employees.email, normalized),
        eq(schema.employees.status, "active"),
      ));
    // Only claim an unlinked row, or the row already linked to this Clerk user.
    const employee = candidates.find((row) => !row.clerkUserId || row.clerkUserId === userId);
    if (!employee) return null;

    const now = new Date();
    const [membership] = await db
      .insert(schema.tenantMemberships)
      .values({
        id: randomUUID(),
        tenantId: employee.tenantId,
        userId,
        email: normalized,
        role: employee.role === "tenant_owner" ? "tenant_owner" : "employee",
        employeeId: employee.id,
        status: "active",
      })
      .onConflictDoUpdate({
        target: [schema.tenantMemberships.tenantId, schema.tenantMemberships.email],
        set: { userId, employeeId: employee.id, status: "active" },
      })
      .returning();

    await db
      .update(schema.employees)
      .set({ clerkUserId: employee.clerkUserId ?? userId, lastLoginAt: now })
      .where(eq(schema.employees.id, employee.id));

    return membership ?? null;
  } catch {
    return null;
  }
}

/** Stamp `lastLoginAt` whenever an employee opens the console/POS. */
export async function touchEmployeeLogin(
  db: Database,
  tenantId: string,
  employeeId: string | null,
): Promise<void> {
  if (!employeeId) return;
  try {
    await db
      .update(schema.employees)
      .set({ lastLoginAt: new Date() })
      .where(and(
        eq(schema.employees.tenantId, tenantId),
        eq(schema.employees.id, employeeId),
      ));
  } catch {
    // Never block bootstrap on a login timestamp.
  }
}

/**
 * Sync the owner employee row for `tenantId`. Returns the owner's employee id
 * when one exists or was just created; never throws (bootstrap must not fail
 * because Clerk's profile is unavailable).
 */
export async function syncOwnerIdentity(
  db: Database,
  tenantId: string,
  tenantName: string,
): Promise<string | null> {
  try {
    const identity = await clerkIdentity();
    if (!identity) return null;

    const [ownerMembership] = await db
      .select()
      .from(schema.tenantMemberships)
      .where(and(
        eq(schema.tenantMemberships.tenantId, tenantId),
        eq(schema.tenantMemberships.role, "tenant_owner"),
      ))
      .limit(1);

    let employeeId = ownerMembership?.employeeId ?? null;
    let employee = employeeId
      ? (
          await db
            .select()
            .from(schema.employees)
            .where(and(eq(schema.employees.tenantId, tenantId), eq(schema.employees.id, employeeId)))
            .limit(1)
        )[0]
      : undefined;

    if (!employee) {
      [employee] = await db
        .select()
        .from(schema.employees)
        .where(and(
          eq(schema.employees.tenantId, tenantId),
          eq(schema.employees.clerkUserId, identity.userId),
        ))
        .limit(1);
    }

    const now = new Date();
    const name = identity.fullName || identity.email?.split("@")[0] || "Owner";
    const login = identity.email ?? employee?.login ?? null;

    if (!employee) {
      // A legacy tenant may predate the seeded Owner employee row.
      employeeId = randomUUID();
      await db.insert(schema.employees).values({
        id: employeeId,
        tenantId,
        clerkUserId: identity.userId,
        name,
        email: identity.email,
        login,
        phone: identity.phone,
        role: "tenant_owner",
        status: "active",
        pin: "0000",
        lastLoginAt: now,
      });
      if (ownerMembership) {
        await db
          .update(schema.tenantMemberships)
          .set({ employeeId })
          .where(eq(schema.tenantMemberships.id, ownerMembership.id));
      }
      return employeeId;
    }

    const shouldSyncName = looksLikePlaceholder(employee.name, tenantName) || employee.name !== name;
    const shouldSyncLogin =
      looksLikePlaceholder(employee.login, tenantName) ||
      Boolean(identity.email && employee.login !== identity.email);
    const shouldSyncEmail = Boolean(identity.email && employee.email !== identity.email);

    await db
      .update(schema.employees)
      .set({
        clerkUserId: employee.clerkUserId ?? identity.userId,
        role: "tenant_owner",
        ...(shouldSyncName ? { name } : {}),
        ...(shouldSyncLogin ? { login } : {}),
        ...(shouldSyncEmail ? { email: identity.email } : {}),
        ...(identity.phone && employee.phone !== identity.phone ? { phone: identity.phone } : {}),
        lastLoginAt: now,
      })
      .where(eq(schema.employees.id, employee.id));

    if (ownerMembership && !ownerMembership.employeeId) {
      await db
        .update(schema.tenantMemberships)
        .set({ employeeId: employee.id })
        .where(eq(schema.tenantMemberships.id, ownerMembership.id));
    }
    return employee.id;
  } catch {
    return null;
  }
}
