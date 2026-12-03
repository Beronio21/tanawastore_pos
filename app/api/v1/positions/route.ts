import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireTenantPermission } from "@/lib/auth-guard";
import { assertSameTenant, CrossTenantAccessError } from "@/lib/auth-roles";
import { positionColumnsFromPayload, type PositionPayload } from "@/lib/position-payload";

/** POST /api/v1/positions — create a position and its permission matrix. */
export async function POST(request: Request) {
  const guard = await requireTenantPermission("canManageAccess");
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });
  const tenant = guard.context;

  let body: PositionPayload;
  try {
    body = (await request.json()) as PositionPayload;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  try {
    assertSameTenant(tenant.tenantId, body.tenantId);
  } catch (error) {
    if (error instanceof CrossTenantAccessError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    throw error;
  }

  const columns = positionColumnsFromPayload(body);
  if (!columns.title) {
    return NextResponse.json({ error: "A position title is required" }, { status: 400 });
  }

  const db = getDb();
  if (!db) return NextResponse.json({ ok: true, mode: "local", tenantId: tenant.tenantId });

  const [duplicate] = await db
    .select({ id: schema.positions.id })
    .from(schema.positions)
    .where(and(
      eq(schema.positions.tenantId, tenant.tenantId),
      eq(schema.positions.title, columns.title),
    ))
    .limit(1);
  if (duplicate) {
    return NextResponse.json({ error: `Position "${columns.title}" already exists` }, { status: 409 });
  }

  const id = body.id?.trim() || randomUUID();
  await db.insert(schema.positions).values({
    id,
    tenantId: tenant.tenantId,
    title: columns.title,
    color: columns.color,
    isSystem: false,
    posPermissions: columns.posPermissions,
    consolePermissions: columns.consolePermissions,
    integrationsPermissions: columns.integrationsPermissions,
    permissions: columns.permissions,
  });

  return NextResponse.json({ ok: true, mode: "postgres", tenantId: tenant.tenantId, positionId: id });
}
