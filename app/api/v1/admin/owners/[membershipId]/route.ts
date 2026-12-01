import { NextResponse } from "next/server";
import { adminError, guardAdmin, readJsonBody } from "@/lib/admin-http";
import { deleteOwner, updateOwner, type UpdateOwnerInput } from "@/lib/admin-server";

type RouteContext = { params: Promise<{ membershipId: string }> };

/** PATCH /api/v1/admin/owners/[membershipId] — edit, re-role, suspend or transfer. */
export async function PATCH(request: Request, { params }: RouteContext): Promise<NextResponse> {
  const guard = await guardAdmin();
  if (!guard.ok) return guard.response;

  try {
    const { membershipId } = await params;
    const body = await readJsonBody<UpdateOwnerInput>(request);
    return NextResponse.json(await updateOwner(membershipId, body, guard.actor));
  } catch (error) {
    return adminError(error);
  }
}

/** DELETE /api/v1/admin/owners/[membershipId] — remove access, never the last owner. */
export async function DELETE(_request: Request, { params }: RouteContext): Promise<NextResponse> {
  const guard = await guardAdmin();
  if (!guard.ok) return guard.response;

  try {
    const { membershipId } = await params;
    return NextResponse.json(await deleteOwner(membershipId, guard.actor));
  } catch (error) {
    return adminError(error);
  }
}
