import { NextResponse } from "next/server";
import { adminError, guardAdmin, readJsonBody } from "@/lib/admin-http";
import { deleteTenant, getTenant, updateTenant, type UpdateTenantInput } from "@/lib/admin-server";

type RouteContext = { params: Promise<{ tenantId: string }> };

/** GET /api/v1/admin/tenants/[tenantId] — full store profile. */
export async function GET(_request: Request, { params }: RouteContext): Promise<NextResponse> {
  const guard = await guardAdmin();
  if (!guard.ok) return guard.response;

  try {
    const { tenantId } = await params;
    return NextResponse.json(await getTenant(tenantId));
  } catch (error) {
    return adminError(error);
  }
}

/** PATCH /api/v1/admin/tenants/[tenantId] — update store, plan, status or owner. */
export async function PATCH(request: Request, { params }: RouteContext): Promise<NextResponse> {
  const guard = await guardAdmin();
  if (!guard.ok) return guard.response;

  try {
    const { tenantId } = await params;
    const body = await readJsonBody<UpdateTenantInput>(request);
    return NextResponse.json(await updateTenant(tenantId, body, guard.actor));
  } catch (error) {
    return adminError(error);
  }
}

/** DELETE /api/v1/admin/tenants/[tenantId] — cascading delete behind a name check. */
export async function DELETE(request: Request, { params }: RouteContext): Promise<NextResponse> {
  const guard = await guardAdmin();
  if (!guard.ok) return guard.response;

  try {
    const { tenantId } = await params;
    const body = await readJsonBody<{ confirmName?: string }>(request);
    return NextResponse.json(await deleteTenant(tenantId, body.confirmName, guard.actor));
  } catch (error) {
    return adminError(error);
  }
}
