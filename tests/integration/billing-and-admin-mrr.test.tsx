import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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
import { GET as getTenants, PATCH as patchTenantCollection } from "@/app/api/v1/admin/tenants/route";
import { PricingPage } from "@/components/pricing/PricingPage";

function adminContext() {
  return {
    tenantId: "personal_admin",
    userId: "user_admin",
    orgId: null,
    orgRole: null,
    role: "admin" as const,
    email: "admin@tanawa.test",
    tenantName: null,
    isPlatformAdmin: true,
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
  (getRequestTenantContext as Mock).mockResolvedValue(adminContext());
});

describe("public pricing page", () => {
  it("renders the three Philippine Peso tiers and the comparison table", async () => {
    const user = userEvent.setup();
    render(<PricingPage />);

    expect(screen.getByText("TanAwa POS subscription plans")).toBeInTheDocument();
    expect(screen.getByText("15 days free trial • 24/7 Support • Frequent updates")).toBeInTheDocument();
    expect(screen.getAllByText(/₱436/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/₱1,436/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/₱2,426/).length).toBeGreaterThan(0);
    expect(screen.getByText("Compare plans side by side")).toBeInTheDocument();
    expect(screen.getAllByText("Table reservations").length).toBeGreaterThan(0);
    expect(screen.getByText(/Do you have more than 1,500 dishes/)).toBeInTheDocument();

    // Monthly is the default; the annual toggle applies the 15% discount.
    expect(screen.queryAllByText("₱370").length).toBe(0);
    await user.click(screen.getByRole("button", { name: "Annual payment (Save 15%)" }));
    expect(screen.getAllByText("₱370").length).toBeGreaterThan(0);
    expect(screen.getAllByText("₱1,220").length).toBeGreaterThan(0);
    expect(screen.getAllByText("₱2,062").length).toBeGreaterThan(0);
  });
});

describe("admin MRR reflects plan upgrades", () => {
  it("updates tenants.plan and recalculates MRR from the new tiers", async () => {
    const { createTenant } = await import("@/lib/admin-server");
    const created = await createTenant(
      {
        name: "MRR Café",
        businessType: "cafe",
        ownerName: "Ana Lim",
        ownerEmail: "mrr@tanawa.test",
        plan: "mini",
        trialDays: null,
      },
      { userId: "user_admin", email: "admin@tanawa.test" },
    );

    expect(created.tenant.plan).toBe("mini");

    const overviewBefore = (await (await getOverview()).json()) as {
      kpis: { mrr: number; paidSubscriptions: Record<string, number> };
    };
    expect(overviewBefore.kpis.mrr).toBe(436);
    expect(overviewBefore.kpis.paidSubscriptions.mini).toBe(1);

    const patched = await patchTenantCollection(
      jsonRequest("/api/v1/admin/tenants", "PATCH", { tenantId: created.tenant.id, plan: "business" }),
    );
    expect(patched.status).toBe(200);
    const patchedPayload = (await patched.json()) as { tenant: { plan: string } };
    expect(patchedPayload.tenant.plan).toBe("business");

    const overviewAfter = (await (await getOverview()).json()) as {
      kpis: { mrr: number; paidSubscriptions: Record<string, number> };
    };
    expect(overviewAfter.kpis.mrr).toBe(1436);
    expect(overviewAfter.kpis.paidSubscriptions.business).toBe(1);

    const listed = await getTenants(new Request("http://localhost/api/v1/admin/tenants?plan=business"));
    const listedPayload = (await listed.json()) as { tenants: { id: string; plan: string }[] };
    expect(listedPayload.tenants).toContainEqual(
      expect.objectContaining({ id: created.tenant.id, plan: "business" }),
    );
  });

  it("normalizes legacy starter and enterprise payloads", async () => {
    const { createTenant } = await import("@/lib/admin-server");
    const created = await createTenant(
      {
        name: "Legacy Café",
        businessType: "cafe",
        ownerName: "Ben Tan",
        ownerEmail: "legacy@tanawa.test",
        plan: "enterprise",
        trialDays: null,
      },
      { userId: "user_admin", email: "admin@tanawa.test" },
    );
    expect(created.tenant.plan).toBe("pro");
  });
});
