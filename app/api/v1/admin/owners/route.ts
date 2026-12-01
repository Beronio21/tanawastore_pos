import { NextResponse } from "next/server";
import { adminError, guardAdmin, readJsonBody } from "@/lib/admin-http";
import { createOwner, listOwners, listTenantOptions, type CreateOwnerInput } from "@/lib/admin-server";
import type { AdminOwnersResponse } from "@/lib/admin";

/** GET /api/v1/admin/owners — tenant owners and staff across all stores. */
export async function GET(request?: Request): Promise<NextResponse> {
  const guard = await guardAdmin();
  if (!guard.ok) return guard.response;

  const params = request ? new URL(request.url).searchParams : new URLSearchParams();
  try {
    const [{ mode, owners }, tenants] = await Promise.all([
      listOwners({
        search: params.get("search") ?? undefined,
        role: params.get("role") ?? undefined,
        status: params.get("status") ?? undefined,
        tenantId: params.get("tenantId") ?? undefined,
      }),
      listTenantOptions(),
    ]);
    return NextResponse.json<AdminOwnersResponse & { tenants: { id: string; name: string }[] }>({
      mode,
      owners,
      tenants,
    });
  } catch (error) {
    return adminError(error);
  }
}

/** POST /api/v1/admin/owners — add or invite an owner / staff member. */
export async function POST(request: Request): Promise<NextResponse> {
  const guard = await guardAdmin();
  if (!guard.ok) return guard.response;

  try {
    const body = await readJsonBody<CreateOwnerInput>(request);
    return NextResponse.json(await createOwner(body, guard.actor), { status: 201 });
  } catch (error) {
    return adminError(error);
  }
}
