import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireTenantPermission } from "@/lib/auth-guard";
import { assertSameTenant, CrossTenantAccessError } from "@/lib/auth-roles";

type EmployeeBody = {
  id?: string;
  tenantId?: string;
  name?: string;
  phone?: string;
  email?: string;
  login?: string;
  position?: string;
  positionId?: string;
  role?: "tenant_owner" | "employee";
  status?: "active" | "suspended";
  pin?: string;
};

/**
 * POST /api/v1/employees — streamlined JSON create/update used by the 4-field
 * Add Employee form. Unique 4-digit PINs are enforced per tenant.
 */
export async function POST(request: Request) {
  let body: EmployeeBody;
  try {
    body = (await request.json()) as EmployeeBody;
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
  if (!name) return NextResponse.json({ error: "Employee name is required" }, { status: 400 });

  const db = getDb();
  if (!db) return NextResponse.json({ ok: true, mode: "local", tenantId: tenant.tenantId });

  let positionId: string | null = null;
  let posAccess = true;
  if (body.positionId || body.position) {
    const [position] = await db
      .select()
      .from(schema.positions)
      .where(and(
        eq(schema.positions.tenantId, tenant.tenantId),
        body.positionId
          ? eq(schema.positions.id, body.positionId)
          : eq(schema.positions.title, body.position ?? ""),
      ))
      .limit(1);
    if (position) {
      positionId = position.id;
      posAccess = position.posPermissions?.posAccess === true || position.permissions?.posAccess === true;
    }
  }

  const rawPin = body.pin?.trim() ?? "";
  const pin = /^\d{4}$/.test(rawPin) ? rawPin : "";
  if (posAccess && !pin) {
    return NextResponse.json({ error: "A 4-digit PIN is required for POS positions" }, { status: 400 });
  }

  const email = body.email?.trim().toLowerCase() || null;
  const login = body.login?.trim() || email || null;
  const role = body.role === "tenant_owner" ? "tenant_owner" : "employee";
  const status = body.status === "suspended" ? "suspended" : "active";

  if (pin) {
    const [duplicatePin] = await db
      .select({ name: schema.employees.name })
      .from(schema.employees)
      .where(and(
        eq(schema.employees.tenantId, tenant.tenantId),
        eq(schema.employees.pin, pin),
        body.id ? ne(schema.employees.id, body.id) : undefined,
      ))
      .limit(1);
    if (duplicatePin) {
      return NextResponse.json(
        { error: `This 4-digit PIN is already assigned to ${duplicatePin.name}`, duplicatePin: true },
        { status: 409 },
      );
    }
  }

  const employeeId = body.id?.trim() || randomUUID();
  if (body.id?.trim()) {
    const [existing] = await db
      .select({ tenantId: schema.employees.tenantId })
      .from(schema.employees)
      .where(eq(schema.employees.id, employeeId))
      .limit(1);
    if (existing && existing.tenantId !== tenant.tenantId) {
      return NextResponse.json({ error: "Cross-tenant access denied" }, { status: 403 });
    }
  }

  await db
    .insert(schema.employees)
    .values({
      id: employeeId,
      tenantId: tenant.tenantId,
      name,
      phone: body.phone?.trim() || null,
      email,
      login,
      role,
      status,
      pin: pin || "0000",
      positionId,
    })
    .onConflictDoUpdate({
      target: schema.employees.id,
      set: {
        name,
        phone: body.phone?.trim() || null,
        email,
        login,
        role,
        status,
        pin: pin || "0000",
        positionId,
      },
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
