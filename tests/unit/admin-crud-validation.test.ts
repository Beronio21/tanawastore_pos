import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", async () => {
  const schema = await vi.importActual<typeof import("@/db/schema")>("@/db/schema");
  return {
    getDb: () => null,
    hasDatabase: () => false,
    schema,
  };
});

import {
  createOwner,
  createTenant,
  deleteOwner,
  deleteTenant,
  getOverview,
  listAuditLogs,
  listOwners,
  listTenants,
  resetAdminFallbackStore,
  updateOwner,
  type AdminActor,
} from "@/lib/admin-server";

const ACTOR: AdminActor = { userId: "user_admin", email: "admin@tanawa.test" };

function tenantInput(overrides: Record<string, unknown> = {}) {
  return {
    name: "TanAwa Bakery — Valencia",
    businessType: "bakery",
    ownerName: "Maria Cruz",
    ownerEmail: "Owner@TanAwa.test",
    plan: "pro",
    trialDays: 14,
    ...overrides,
  };
}

beforeEach(() => {
  resetAdminFallbackStore();
});

describe("POST /api/v1/admin/tenants creation", () => {
  it("seeds the preset store and invites the primary owner", async () => {
    const result = await createTenant(tenantInput(), ACTOR);

    expect(result.mode).toBe("local");
    expect(result.tenant.plan).toBe("pro");
    expect(result.tenant.businessType).toBe("bakery");
    expect(result.tenant.locationCount).toBe(1);
    expect(result.tenant.registerCount).toBe(1);
    expect(result.tenant.staffCount).toBe(1);
    expect(result.tenant.ownerEmail).toBe("owner@tanawa.test");
    expect(result.provisioned.registerLogin).toContain("tanawa-bakery");
    expect(result.provisioned.registerPassword).toHaveLength(8);

    const { owners } = await listOwners({ tenantId: result.tenant.id });
    expect(owners).toHaveLength(1);
    expect(owners[0].role).toBe("tenant_owner");
    expect(owners[0].status).toBe("invited");
    expect(owners[0].userId).toBeNull();
    expect(owners[0].name).toBe("Maria Cruz");

    const logs = await listAuditLogs();
    expect(logs[0].action).toBe("tenant.create");
    expect(logs[0].targetEmail).toBe("owner@tanawa.test");
  });

  it("rejects invalid input and duplicate store names", async () => {
    await createTenant(tenantInput(), ACTOR);
    await expect(createTenant(tenantInput(), ACTOR)).rejects.toMatchObject({ status: 409 });
    await expect(createTenant(tenantInput({ name: "", ownerEmail: "nope" }), ACTOR)).rejects.toMatchObject({
      status: 400,
    });
    await expect(createTenant(tenantInput({ businessType: "spaceship" }), ACTOR)).rejects.toMatchObject({
      status: 400,
    });
  });

  it("treats a null trial length as an active paid subscription", async () => {
    const result = await createTenant(tenantInput({ plan: "enterprise", trialDays: null }), ACTOR);
    expect(result.tenant.trialEndsAt).toBeNull();
    const overview = await getOverview();
    expect(overview.kpis.mrr).toBe(7990);
    expect(overview.kpis.paidSubscriptions.enterprise).toBe(1);
  });
});

describe("DELETE /api/v1/admin/tenants/[tenantId]", () => {
  it("rejects a mismatched confirmName and cascades when confirmed", async () => {
    const result = await createTenant(tenantInput(), ACTOR);
    const tenantId = result.tenant.id;

    await expect(deleteTenant(tenantId, "Wrong Name", ACTOR)).rejects.toMatchObject({ status: 400 });
    expect((await listTenants()).tenants).toHaveLength(1);

    const deleted = await deleteTenant(tenantId, result.tenant.name, ACTOR);
    expect(deleted.deleted).toBe(true);
    expect((await listTenants()).tenants).toHaveLength(0);
    expect((await listOwners({ tenantId })).owners).toHaveLength(0);

    const logs = await listAuditLogs();
    expect(logs.some((entry) => entry.action === "tenant.delete")).toBe(true);
  });

  it("returns 404 for an unknown tenant", async () => {
    await expect(deleteTenant("tenant-missing", "Anything", ACTOR)).rejects.toMatchObject({ status: 404 });
  });
});

describe("owner memberships", () => {
  it("blocks removing the sole active tenant owner", async () => {
    const created = await createTenant(tenantInput(), ACTOR);
    const [{ membershipId }] = (await listOwners({ tenantId: created.tenant.id })).owners;

    // An invited owner is not yet active, so removal is allowed by the guard...
    // activating them first makes them the store's only active owner.
    await updateOwner(membershipId, { status: "active" }, ACTOR);
    await expect(deleteOwner(membershipId, ACTOR)).rejects.toMatchObject({ status: 409 });

    const second = await createOwner(
      { tenantId: created.tenant.id, name: "Jose Rizal", email: "jose@tanawa.test", role: "tenant_owner" },
      ACTOR,
    );
    await updateOwner(second.owner.membershipId, { status: "active" }, ACTOR);
    const deleted = await deleteOwner(membershipId, ACTOR);
    expect(deleted.deleted).toBe(true);
    expect((await listOwners({ tenantId: created.tenant.id })).owners).toHaveLength(1);
  });

  it("enforces the single-tenant lock for an email bound to another store", async () => {
    const first = await createTenant(tenantInput(), ACTOR);
    const second = await createTenant(tenantInput({ name: "Second Store" }), ACTOR);
    await updateOwner(
      (await listOwners({ tenantId: first.tenant.id })).owners[0].membershipId,
      { status: "active" },
      ACTOR,
    );

    await expect(
      createOwner(
        { tenantId: second.tenant.id, name: "Maria Cruz", email: "owner@tanawa.test", role: "tenant_owner" },
        ACTOR,
      ),
    ).rejects.toMatchObject({ status: 409 });
  });

  it("never demotes the last active owner to employee", async () => {
    const created = await createTenant(tenantInput(), ACTOR);
    const [{ membershipId }] = (await listOwners({ tenantId: created.tenant.id })).owners;
    await updateOwner(membershipId, { status: "active" }, ACTOR);

    await expect(updateOwner(membershipId, { role: "employee" }, ACTOR)).rejects.toMatchObject({ status: 409 });
    await expect(updateOwner(membershipId, { transferPrimary: true }, ACTOR)).rejects.toMatchObject({ status: 409 });
  });
});
