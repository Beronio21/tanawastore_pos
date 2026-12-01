import { describe, expect, it } from "vitest";
import {
  ALL_PERMISSIONS,
  assertSameTenant,
  chooseMembership,
  CrossTenantAccessError,
  isPlatformAdminUser,
  permissionsForRole,
  requestedTenantIdFrom,
  resolveRoleForUser,
  type MembershipDescriptor,
} from "@/lib/auth-roles";
import { resolveTenantId } from "@/lib/tenant-keys";

function membership(overrides: Partial<MembershipDescriptor> = {}): MembershipDescriptor {
  return {
    id: "mem-1",
    tenantId: "tenant-employer",
    userId: null,
    email: "cashier@tanawa.test",
    role: "employee",
    employeeId: "emp-1",
    status: "invited",
    ...overrides,
  };
}

describe("strict single-tenant role resolution", () => {
  it("never derives the tenant from Clerk orgId switching", () => {
    expect(resolveTenantId("user_123", "org_attacker")).toBe("personal_user_123");
    expect(resolveTenantId("user_123")).toBe("personal_user_123");
    expect(resolveTenantId(null, "org_1")).toBe("personal_demo");
  });

  it("resolves the three tiers deterministically", () => {
    expect(resolveRoleForUser({ isPlatformAdmin: true, membership: null })).toBe("admin");
    expect(resolveRoleForUser({ isPlatformAdmin: false, membership: membership({ role: "tenant_owner" }) })).toBe("tenant_owner");
    expect(resolveRoleForUser({ isPlatformAdmin: false, membership: membership({ role: "employee" }) })).toBe("employee");
    expect(resolveRoleForUser({ isPlatformAdmin: false, membership: null })).toBe("employee");
  });

  it("recognizes platform admins from env ids or Clerk public metadata", () => {
    const original = process.env.PLATFORM_ADMIN_USER_IDS;
    process.env.PLATFORM_ADMIN_USER_IDS = "user_admin, user_ops";
    try {
      expect(isPlatformAdminUser("user_ops", null)).toBe(true);
      expect(isPlatformAdminUser("user_other", null)).toBe(false);
      expect(isPlatformAdminUser("user_other", "admin")).toBe(true);
    } finally {
      process.env.PLATFORM_ADMIN_USER_IDS = original;
    }
  });

  it("binds an invited employee email to the employer tenant, not a new one", () => {
    const claimed = chooseMembership([membership()], "user_new", "Cashier@Tanawa.test");
    expect(claimed?.claimedInvite).toBe(true);
    expect(claimed?.membership.tenantId).toBe("tenant-employer");
    expect(claimed?.membership.employeeId).toBe("emp-1");
  });

  it("prefers an existing user binding and skips suspended memberships", () => {
    const bound = chooseMembership(
      [membership({ userId: "user_1", status: "active" }), membership({ id: "mem-2", email: "other@tanawa.test", status: "invited" })],
      "user_1",
      "other@tanawa.test",
    );
    expect(bound?.membership.id).toBe("mem-1");
    expect(bound?.claimedInvite).toBe(false);

    const suspended = chooseMembership([membership({ userId: "user_1", status: "suspended" })], "user_1", null);
    expect(suspended).toBeNull();
  });

  it("grants owners every permission and employees only their position flags", () => {
    const owner = permissionsForRole("tenant_owner", null);
    expect(ALL_PERMISSIONS.every((flag) => owner[flag])).toBe(true);

    const employee = permissionsForRole("employee", { canEditMenu: true, canRefundOrders: "yes" });
    expect(employee.canEditMenu).toBe(true);
    expect(employee.canRefundOrders).toBe(false);
    expect(employee.canViewFinances).toBe(false);

    const noPosition = permissionsForRole("employee", null);
    expect(ALL_PERMISSIONS.some((flag) => noPosition[flag])).toBe(false);
  });
});

describe("cross-tenant API guard", () => {
  it("rejects mismatched client tenantId with a 403 error", () => {
    expect(() => assertSameTenant("tenant-a", "tenant-b")).toThrow(CrossTenantAccessError);
    try {
      assertSameTenant("tenant-a", "tenant-b");
    } catch (error) {
      expect((error as CrossTenantAccessError).status).toBe(403);
    }
  });

  it("allows the server-resolved tenant and absent client values", () => {
    expect(() => assertSameTenant("tenant-a", "tenant-a")).not.toThrow();
    expect(() => assertSameTenant("tenant-a", undefined)).not.toThrow();
    expect(() => assertSameTenant("tenant-a", "")).not.toThrow();
  });

  it("reads a client tenantId from the body or query string", () => {
    expect(requestedTenantIdFrom({ body: { tenantId: "tenant-b" } })).toBe("tenant-b");
    expect(requestedTenantIdFrom({ url: "/api/v1/state/sync?tenantId=tenant-c" })).toBe("tenant-c");
    expect(requestedTenantIdFrom({ body: {} })).toBeUndefined();
  });
});
