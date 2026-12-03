import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireTenantPermission } from "@/lib/auth-guard";
import { assertSameTenant, CrossTenantAccessError } from "@/lib/auth-roles";
import { positionColumnsFromPayload, type PositionPayload } from "@/lib/position-payload";

/** PATCH /api/v1/positions/[id] — persist the full permission matrix. */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const guard = await requireTenantPermission("canManageAccess");
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });
  const tenant = guard.context;
  const { id } = await params;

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

  const [existing] = await db
    .select()
    .from(schema.positions)
    .where(and(eq(schema.positions.tenantId, tenant.tenantId), eq(schema.positions.id, id)))
    .limit(1);
  if (!existing) return NextResponse.json({ error: "Position not found" }, { status: 404 });
  if (existing.isSystem || existing.title === "Owner") {
    return NextResponse.json({ error: "The Owner system role cannot be edited" }, { status: 403 });
  }

  await db
    .update(schema.positions)
    .set({
      title: columns.title,
      color: columns.color,
      posPermissions: columns.posPermissions,
      consolePermissions: columns.consolePermissions,
      integrationsPermissions: columns.integrationsPermissions,
      permissions: columns.permissions,
    })
    .where(and(eq(schema.positions.tenantId, tenant.tenantId), eq(schema.positions.id, id)));

  return NextResponse.json({ ok: true, mode: "postgres", tenantId: tenant.tenantId, positionId: id });
}
