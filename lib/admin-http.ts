/** Small HTTP helpers shared by the `/api/v1/admin/*` route handlers. */
import { NextResponse } from "next/server";
import { requirePlatformAdmin } from "./auth-guard";
import { AdminApiError, type AdminActor } from "./admin-server";
import type { TenantContext } from "./tenant";

export type AdminGuard =
  | { ok: true; actor: AdminActor; context: TenantContext }
  | { ok: false; response: NextResponse };

export async function guardAdmin(): Promise<AdminGuard> {
  const guard = await requirePlatformAdmin();
  if (!guard.ok) {
    return { ok: false, response: NextResponse.json({ error: guard.error }, { status: guard.status }) };
  }
  return {
    ok: true,
    context: guard.context,
    actor: { userId: guard.context.userId, email: guard.context.email },
  };
}

export function adminError(error: unknown): NextResponse {
  if (error instanceof AdminApiError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  return NextResponse.json({ error: "Admin request failed" }, { status: 500 });
}

export async function readJsonBody<T>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    throw new AdminApiError("Invalid JSON body");
  }
}
