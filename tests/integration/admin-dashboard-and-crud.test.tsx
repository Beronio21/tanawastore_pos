import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { fullPermissions } from "@/lib/auth-roles";
import { resetAdminFallbackStore } from "@/lib/admin-server";

vi.mock("@/lib/tenant", () => ({
  getRequestTenantContext: vi.fn(),
}));

vi.mock("@/db", async () => {
  const schema = await vi.importActual<typeof import("@/db/schema")>("@/db/schema");
  return {
    getDb: () => null,
    hasDatabase: () => false,
    schema,
  };
});

import { getRequestTenantContext } from "@/lib/tenant";
import { GET as getOverview } from "@/app/api/v1/admin/overview/route";
import {
  GET as getTenants,
  PATCH as patchTenantCollection,
  POST as createTenantRoute,
} from "@/app/api/v1/admin/tenants/route";
import {
  DELETE as deleteTenantRoute,
  PATCH as patchTenantRoute,
} from "@/app/api/v1/admin/tenants/[tenantId]/route";
import { GET as getOwners, POST as createOwnerRoute } from "@/app/api/v1/admin/owners/route";
import {
  DELETE as deleteOwnerRoute,
  PATCH as patchOwnerRoute,
} from "@/app/api/v1/admin/owners/[membershipId]/route";

function context(isPlatformAdmin: boolean) {
  return {
    tenantId: isPlatformAdmin ? "personal_admin" : "tenant-a",
    userId: isPlatformAdmin ? "user_admin" : "user_owner",
    orgId: null,
    orgRole: null,
    role: isPlatformAdmin ? ("admin" as const) : ("tenant_owner" as const),
    email: isPlatformAdmin ? "admin@tanawa.test" : "owner@tanawa.test",
    tenantName: isPlatformAdmin ? null : "TanAwa Café",
    isPlatformAdmin,
    employeeId: null,
    employeeName: null,
    positionId: null,
    positionTitle: null,
    permissions: fullPermissions(),
    membershipStatus: "active" as const,
    tenantStatus: "active" as const,
    registerSession: null,
  };
}

function jsonRequest(url: string, method: string, body: unknown): Request {
  return new Request(`http://localhost${url}`, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  resetAdminFallbackStore();
  (getRequestTenantContext as Mock).mockReset();
  (getRequestTenantContext as Mock).mockResolvedValue(context(true));
});

describe("admin API isolation", () => {
  it("returns 403 for every /api/v1/admin/* endpoint when the caller is not an admin", async () => {
    (getRequestTenantContext as Mock).mockResolvedValue(context(false));

    const responses = await Promise.all([
      getOverview(),
      getTenants(),
      getOwners(),
      createTenantRoute(
        jsonRequest("/api/v1/admin/tenants", "POST", {
          name: "Blocked Store",
          businessType: "cafe",
          ownerName: "Blocked Owner",
          ownerEmail: "blocked@tanawa.test",
          plan: "starter",
          trialDays: 14,
        }),
      ),
      patchTenantCollection(
        jsonRequest("/api/v1/admin/tenants", "PATCH", { tenantId: "tenant-a", plan: "pro" }),
      ),
      patchTenantRoute(jsonRequest("/api/v1/admin/tenants/tenant-a", "PATCH", { plan: "pro" }), {
        params: Promise.resolve({ tenantId: "tenant-a" }),
      }),
      deleteTenantRoute(jsonRequest("/api/v1/admin/tenants/tenant-a", "DELETE", { confirmName: "x" }), {
        params: Promise.resolve({ tenantId: "tenant-a" }),
      }),
      createOwnerRoute(
        jsonRequest("/api/v1/admin/owners", "POST", {
          tenantId: "tenant-a",
          name: "Blocked",
          email: "blocked@tanawa.test",
          role: "tenant_owner",
        }),
      ),
      patchOwnerRoute(jsonRequest("/api/v1/admin/owners/mem-1", "PATCH", { role: "owner" }), {
        params: Promise.resolve({ membershipId: "mem-1" }),
      }),
      deleteOwnerRoute(new Request("http://localhost/api/v1/admin/owners/mem-1", { method: "DELETE" }), {
        params: Promise.resolve({ membershipId: "mem-1" }),
      }),
    ]);

    for (const response of responses) expect(response.status).toBe(403);
  });
});

describe("admin store and owner lifecycle", () => {
  it("creates, updates, suspends and deletes a tenant while logging every action", async () => {
    const created = await createTenantRoute(
      jsonRequest("/api/v1/admin/tenants", "POST", {
        name: "Admin Test Café",
        businessType: "cafe",
        ownerName: "Ana Lim",
        ownerEmail: "Ana@Tanawa.test",
        plan: "starter",
        trialDays: 14,
      }),
    );
    expect(created.status).toBe(201);
    const createdPayload = (await created.json()) as {
      tenant: { id: string; name: string; ownerEmail: string };
      provisioned: { registerLogin: string; registerPassword: string };
    };
    const tenantId = createdPayload.tenant.id;
    expect(createdPayload.tenant.ownerEmail).toBe("ana@tanawa.test");
    expect(createdPayload.provisioned.registerLogin).toBeTruthy();

    const listed = await getTenants(
      new Request("http://localhost/api/v1/admin/tenants?search=admin%20test&plan=starter&status=active"),
    );
    expect(listed.status).toBe(200);
    const listedPayload = (await listed.json()) as { tenants: { id: string }[] };
    expect(listedPayload.tenants.some((tenant) => tenant.id === tenantId)).toBe(true);

    const updated = await patchTenantRoute(
      jsonRequest(`/api/v1/admin/tenants/${tenantId}`, "PATCH", {
        plan: "enterprise",
        status: "suspended",
        extendTrialDays: 14,
      }),
      { params: Promise.resolve({ tenantId }) },
    );
    expect(updated.status).toBe(200);
    const updatedPayload = (await updated.json()) as {
      tenant: { plan: string; status: string; trialEndsAt: string | null };
    };
    expect(updatedPayload.tenant.plan).toBe("enterprise");
    expect(updatedPayload.tenant.status).toBe("suspended");
    expect(updatedPayload.tenant.trialEndsAt).not.toBeNull();

    const ownerCreated = await createOwnerRoute(
      jsonRequest("/api/v1/admin/owners", "POST", {
        tenantId,
        name: "Ben Tan",
        email: "ben@tanawa.test",
        role: "employee",
      }),
    );
    expect(ownerCreated.status).toBe(201);
    const ownerPayload = (await ownerCreated.json()) as { owner: { membershipId: string; status: string } };
    expect(ownerPayload.owner.status).toBe("invited");

    const ownerUpdated = await patchOwnerRoute(
      jsonRequest(`/api/v1/admin/owners/${ownerPayload.owner.membershipId}`, "PATCH", {
        name: "Ben Tan Jr",
        role: "tenant_owner",
        status: "active",
      }),
      { params: Promise.resolve({ membershipId: ownerPayload.owner.membershipId }) },
    );
    expect(ownerUpdated.status).toBe(200);
    const ownerUpdatedPayload = (await ownerUpdated.json()) as {
      owner: { role: string; status: string; name: string };
    };
    expect(ownerUpdatedPayload.owner.role).toBe("tenant_owner");
    expect(ownerUpdatedPayload.owner.status).toBe("active");
    expect(ownerUpdatedPayload.owner.name).toBe("Ben Tan Jr");

    // The store's only active owner cannot be removed.
    const blockedRemoval = await deleteOwnerRoute(
      new Request(`http://localhost/api/v1/admin/owners/${ownerPayload.owner.membershipId}`, { method: "DELETE" }),
      { params: Promise.resolve({ membershipId: ownerPayload.owner.membershipId }) },
    );
    expect(blockedRemoval.status).toBe(409);

    // Activating the store's original owner makes Ben removable.
    const ownerList = await getOwners(
      new Request(`http://localhost/api/v1/admin/owners?tenantId=${tenantId}`),
    );
    const ownerListPayload = (await ownerList.json()) as {
      owners: { membershipId: string; email: string }[];
    };
    const primaryOwner = ownerListPayload.owners.find((owner) => owner.email === "ana@tanawa.test");
    expect(primaryOwner).toBeTruthy();
    const primaryActivated = await patchOwnerRoute(
      jsonRequest(`/api/v1/admin/owners/${primaryOwner!.membershipId}`, "PATCH", { status: "active" }),
      { params: Promise.resolve({ membershipId: primaryOwner!.membershipId }) },
    );
    expect(primaryActivated.status).toBe(200);

    const removed = await deleteOwnerRoute(
      new Request(`http://localhost/api/v1/admin/owners/${ownerPayload.owner.membershipId}`, { method: "DELETE" }),
      { params: Promise.resolve({ membershipId: ownerPayload.owner.membershipId }) },
    );
    expect(removed.status).toBe(200);

    const deleted = await deleteTenantRoute(
      jsonRequest(`/api/v1/admin/tenants/${tenantId}`, "DELETE", { confirmName: "Admin Test Café" }),
      { params: Promise.resolve({ tenantId }) },
    );
    expect(deleted.status).toBe(200);

    const overview = await getOverview();
    expect(overview.status).toBe(200);
    const overviewPayload = (await overview.json()) as {
      kpis: { totalStores: number };
      recentActivity: { action: string; actorEmail: string }[];
    };
    expect(overviewPayload.kpis.totalStores).toBe(0);
    const actions = overviewPayload.recentActivity.map((entry) => entry.action);
    expect(actions).toContain("tenant.create");
    expect(actions).toContain("tenant.update");
    expect(actions).toContain("owner.create");
    expect(actions).toContain("owner.update");
    expect(actions).toContain("owner.delete");
    expect(actions).toContain("tenant.delete");
    expect(overviewPayload.recentActivity.every((entry) => entry.actorEmail === "admin@tanawa.test")).toBe(true);
  });

  it("refuses to delete a store without the exact confirmName", async () => {
    const created = await createTenantRoute(
      jsonRequest("/api/v1/admin/tenants", "POST", {
        name: "Guarded Store",
        businessType: "retail",
        ownerName: "Guarded Owner",
        ownerEmail: "guarded@tanawa.test",
        plan: "pro",
        trialDays: 14,
      }),
    );
    const payload = (await created.json()) as { tenant: { id: string } };

    const rejected = await deleteTenantRoute(
      jsonRequest(`/api/v1/admin/tenants/${payload.tenant.id}`, "DELETE", { confirmName: "guarded store" }),
      { params: Promise.resolve({ tenantId: payload.tenant.id }) },
    );
    expect(rejected.status).toBe(400);
  });
});
