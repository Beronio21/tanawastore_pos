import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { assertSameTenant, CrossTenantAccessError } from "@/lib/auth-roles";
import { requireTenantPermission } from "@/lib/auth-guard";

type MemberBody = {
  id?: string;
  name?: string;
  email?: string;
  login?: string;
  position?: string;
  role?: "tenant_owner" | "employee";
  status?: "active" | "suspended";
  pin?: string;
  tenantId?: string;
};

/**
 * POST /api/v1/access/members — create/update an employee and (when an email
 * is supplied) their tenant membership. Owner or `canManageAccess` only.
 */
export async function POST(request: Request) {
  let body: MemberBody;
  try {
    body = (await request.json()) as MemberBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const guard = await requireTenantPermission("canManageAccess");
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });
  const tenant = guard.context;

  try {
    assertSameTenant(tenant.tenantId, body.tenantId);
  } catch (error) {
    if (error instanceof CrossTenantAccessError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    throw error;
  }

  const name = body.name?.trim();
  const pin = body.pin?.trim() ?? "";
  if (!name || !/^\d{4}$/.test(pin)) {
    return NextResponse.json({ error: "Name and a 4-digit PIN are required" }, { status: 400 });
  }

  const email = body.email?.trim().toLowerCase() || null;
  const role = body.role === "tenant_owner" ? "tenant_owner" : "employee";
  const status = body.status === "suspended" ? "suspended" : "active";

  const db = getDb();
  if (!db) {
    return NextResponse.json({ ok: true, mode: "local", tenantId: tenant.tenantId });
  }

  const [duplicatePin] = await db
    .select({ id: schema.employees.id })
    .from(schema.employees)
    .where(and(
      eq(schema.employees.tenantId, tenant.tenantId),
      eq(schema.employees.pin, pin),
      body.id ? ne(schema.employees.id, body.id) : undefined,
    ))
    .limit(1);
  if (duplicatePin) {
    return NextResponse.json({ error: "That 4-digit PIN is already in use" }, { status: 409 });
  }

  let positionId: string | null = null;
  if (body.position) {
    const [position] = await db
      .select({ id: schema.positions.id })
      .from(schema.positions)
      .where(and(
        eq(schema.positions.tenantId, tenant.tenantId),
        eq(schema.positions.title, body.position),
      ))
      .limit(1);
    positionId = position?.id ?? null;
  }

  const employeeId = body.id?.trim() || randomUUID();
  if (body.id?.trim()) {
    const [existingEmployee] = await db
      .select({ tenantId: schema.employees.tenantId })
      .from(schema.employees)
      .where(eq(schema.employees.id, employeeId))
      .limit(1);
    if (existingEmployee && existingEmployee.tenantId !== tenant.tenantId) {
      return NextResponse.json({ error: "Cross-tenant access denied" }, { status: 403 });
    }
  }
  await db
    .insert(schema.employees)
    .values({
      id: employeeId,
      tenantId: tenant.tenantId,
      name,
      email,
      role,
      status,
      pin,
      positionId,
    })
    .onConflictDoUpdate({
      target: schema.employees.id,
      set: { name, email, role, status, pin, positionId },
    });

  let membershipStatus: "active" | "invited" | "suspended" | null = null;
  if (email) {
    const [existing] = await db
      .select()
      .from(schema.tenantMemberships)
      .where(and(
        eq(schema.tenantMemberships.tenantId, tenant.tenantId),
        eq(schema.tenantMemberships.email, email),
      ))
      .limit(1);
    membershipStatus = status === "suspended" ? "suspended" : existing?.userId ? "active" : "invited";
    await db
      .insert(schema.tenantMemberships)
      .values({
        id: existing?.id ?? randomUUID(),
        tenantId: tenant.tenantId,
        userId: existing?.userId ?? null,
        email,
        role,
        employeeId,
        status: membershipStatus,
      })
      .onConflictDoUpdate({
        target: [schema.tenantMemberships.tenantId, schema.tenantMemberships.email],
        set: { role, employeeId, status: membershipStatus },
      });
  }

  return NextResponse.json({
    ok: true,
    mode: "postgres",
    tenantId: tenant.tenantId,
    employeeId,
    membershipStatus,
  });
}
