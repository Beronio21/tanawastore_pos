import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, hasDatabase, schema } from "@/db";
import type { TenantPlan } from "@/db/schema";
import {
  assertSameTenant,
  CrossTenantAccessError,
  permissionForStateSlice,
} from "@/lib/auth-roles";
import { REGISTER_COOKIE, cookieFromRequest, getRequestTenantContext } from "@/lib/tenant";

type StateSyncBody = {
  tenantId?: string;
  general?: Record<string, unknown>;
  delivery?: Record<string, unknown>;
  security?: Record<string, unknown>;
  receipt?: Record<string, unknown>;
  loyalty?: Record<string, unknown>;
  plan?: TenantPlan;
  onboardingCompleted?: boolean;
};

/** Persist console mutations scoped to the resolved tenant. */
export async function POST(request: Request) {
  let body: StateSyncBody;
  try {
    body = (await request.json()) as StateSyncBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const tenant = await getRequestTenantContext(cookieFromRequest(request, REGISTER_COOKIE));
  if (!tenant) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  try {
    assertSameTenant(tenant.tenantId, body.tenantId);
  } catch (error) {
    if (error instanceof CrossTenantAccessError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    throw error;
  }
  if (tenant.membershipStatus === "suspended" || tenant.tenantStatus === "suspended") {
    return NextResponse.json({ error: "This store or account is suspended" }, { status: 403 });
  }

  const slices = ["general", "delivery", "security", "receipt", "loyalty"] as const;
  for (const slice of slices) {
    if (!body[slice]) continue;
    const permission = permissionForStateSlice(slice);
    if (tenant.role === "employee" && permission && !tenant.permissions[permission]) {
      return NextResponse.json({ error: `Permission denied: ${permission}` }, { status: 403 });
    }
  }
  if ((body.plan || body.onboardingCompleted !== undefined) && tenant.role === "employee") {
    return NextResponse.json({ error: "Only the store owner can change the subscription" }, { status: 403 });
  }

  // POS-only employees (Storekeeper, Waiter, …) have no writable slice here;
  // acknowledge the heartbeat without touching tenant settings.
  const touchesSettings = slices.some((slice) => body[slice]);
  const touchesPlan = Boolean(body.plan) || body.onboardingCompleted !== undefined;
  if (!touchesSettings && !touchesPlan) {
    return NextResponse.json({ ok: true, mode: hasDatabase() ? "postgres" : "local", tenantId: tenant.tenantId });
  }

  const db = getDb();
  if (!db) {
    return NextResponse.json({ ok: true, mode: "local", tenantId: tenant.tenantId });
  }

  if (touchesSettings) {
    const general = body.general ?? {};
    const delivery = body.delivery ?? {};
    const security = body.security ?? {};
    const receipt = body.receipt ?? {};
    const loyalty = body.loyalty ?? {};

    await db.insert(schema.tenantSettings).values({
      tenantId: tenant.tenantId,
      general,
      delivery,
      security,
      receipt,
      loyalty,
      updatedAt: new Date(),
    }).onConflictDoUpdate({
      target: schema.tenantSettings.tenantId,
      set: {
        ...(body.general ? { general } : {}),
        ...(body.delivery ? { delivery } : {}),
        ...(body.security ? { security } : {}),
        ...(body.receipt ? { receipt } : {}),
        ...(body.loyalty ? { loyalty } : {}),
        updatedAt: new Date(),
      },
    });
  }

  if (touchesPlan) {
    await db.update(schema.tenants)
      .set({
        ...(body.plan ? { plan: body.plan } : {}),
        ...(body.onboardingCompleted !== undefined ? { onboardingCompleted: body.onboardingCompleted } : {}),
      })
      .where(eq(schema.tenants.id, tenant.tenantId));
  }

  return NextResponse.json({ ok: true, mode: "postgres", tenantId: tenant.tenantId });
}
