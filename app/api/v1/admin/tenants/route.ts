import { NextResponse } from "next/server";
import type { TenantPlan, TenantStatus } from "@/db/schema";
import { adminError, guardAdmin, readJsonBody } from "@/lib/admin-http";
import { createTenant, listTenants, updateTenant, type CreateTenantInput } from "@/lib/admin-server";
import type { AdminTenantsResponse } from "@/lib/admin";

/**
 * GET /api/v1/admin/tenants — platform-admin tenant oversight with filters.
 * Called with no argument by the legacy Phase 5 integration suite.
 */
export async function GET(request?: Request): Promise<NextResponse> {
  const guard = await guardAdmin();
  if (!guard.ok) return guard.response;

  const params = request ? new URL(request.url).searchParams : new URLSearchParams();
  try {
    const { mode, tenants } = await listTenants({
      search: params.get("search") ?? undefined,
      plan: params.get("plan") ?? undefined,
      status: params.get("status") ?? undefined,
      businessType: params.get("businessType") ?? undefined,
    });
    const now = Date.now();
    return NextResponse.json<AdminTenantsResponse>({
      mode,
      tenants,
      kpis: {
        totalTenants: tenants.length,
        activeTrials: tenants.filter(
          (tenant) =>
            tenant.status === "active" && tenant.trialEndsAt && new Date(tenant.trialEndsAt).getTime() > now,
        ).length,
        paidSubscriptions: tenants.filter(
          (tenant) =>
            tenant.status === "active" &&
            (!tenant.trialEndsAt || new Date(tenant.trialEndsAt).getTime() <= now),
        ).length,
        totalEmployees: tenants.reduce((total, tenant) => total + tenant.staffCount, 0),
      },
    });
  } catch (error) {
    return adminError(error);
  }
}

/** POST /api/v1/admin/tenants — create a store and provision its owner. */
export async function POST(request: Request): Promise<NextResponse> {
  const guard = await guardAdmin();
  if (!guard.ok) return guard.response;

  try {
    const body = await readJsonBody<CreateTenantInput>(request);
    const result = await createTenant(body, guard.actor);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return adminError(error);
  }
}

/** PATCH /api/v1/admin/tenants — legacy plan/status update by `tenantId` body. */
export async function PATCH(request: Request): Promise<NextResponse> {
  const guard = await guardAdmin();
  if (!guard.ok) return guard.response;

  try {
    const body = await readJsonBody<{ tenantId?: string; plan?: TenantPlan; status?: TenantStatus }>(request);
    if (!body.tenantId) return NextResponse.json({ error: "tenantId is required" }, { status: 400 });
    if (!body.plan && !body.status) {
      return NextResponse.json({ error: "Provide a plan or status change" }, { status: 400 });
    }
    const result = await updateTenant(
      body.tenantId,
      { ...(body.plan ? { plan: body.plan } : {}), ...(body.status ? { status: body.status } : {}) },
      guard.actor,
    );
    return NextResponse.json({ ok: true, mode: result.mode, tenantId: body.tenantId, tenant: result.tenant });
  } catch (error) {
    return adminError(error);
  }
}
