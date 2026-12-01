import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { render, screen } from "@testing-library/react";
import { PosStoreProvider } from "@/lib/pos-store";
import { SessionProvider, type SessionContextValue } from "@/lib/session-context";
import { fullPermissions, LEAST_PRIVILEGE_PERMISSIONS } from "@/lib/auth-roles";
import { Sidebar } from "@/components/console/Sidebar";

const push = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => "/manage/dash/stat",
  useRouter: () => ({ push, replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("@clerk/nextjs", () => ({
  UserButton: () => <span data-testid="user-button" />,
}));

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
import { GET } from "@/app/api/v1/admin/tenants/route";

function renderSidebar(session: SessionContextValue) {
  return render(
    <SessionProvider value={session}>
      <PosStoreProvider tenantId="tenant-test">
        <Sidebar mobileOpen={false} onCloseMobile={() => {}} />
      </PosStoreProvider>
    </SessionProvider>,
  );
}

function cashierSession(overrides: Partial<SessionContextValue> = {}): SessionContextValue {
  return {
    role: "employee",
    isPlatformAdmin: false,
    tenantName: "TanAwa Café",
    employeeName: "Maria Cruz",
    positionTitle: "Cashier",
    permissions: { ...LEAST_PRIVILEGE_PERMISSIONS },
    membershipStatus: "active",
    tenantStatus: "active",
    ...overrides,
  };
}

function adminContext(isPlatformAdmin: boolean) {
  return {
    tenantId: "tenant-a",
    userId: "user_1",
    orgId: null,
    orgRole: null,
    role: isPlatformAdmin ? "admin" : "tenant_owner",
    email: "owner@tanawa.test",
    tenantName: "TanAwa Café",
    isPlatformAdmin,
    employeeId: null,
    employeeName: null,
    positionId: null,
    positionTitle: null,
    permissions: isPlatformAdmin ? fullPermissions() : fullPermissions(),
    membershipStatus: "active",
    tenantStatus: "active",
    registerSession: null,
  };
}

beforeEach(() => {
  push.mockClear();
  (getRequestTenantContext as Mock).mockReset();
});

describe("sidebar single-tenant session", () => {
  it("renders no Clerk organization switcher and shows the store + role badge", () => {
    renderSidebar(cashierSession());
    expect(screen.queryByText(/My Organization/i)).toBeNull();
    expect(screen.getByLabelText("Active store: TanAwa Café")).toBeInTheDocument();
    expect(screen.getByText("Cashier")).toBeInTheDocument();
    expect(screen.getByText("Employee access")).toBeInTheDocument();
  });

  it("hides console sections a restricted employee cannot access", () => {
    renderSidebar(cashierSession());
    expect(screen.queryByText("Finances")).toBeNull();
    expect(screen.queryByText("Access")).toBeNull();
    expect(screen.queryByText("Settings")).toBeNull();
    expect(screen.queryByText("Reports")).toBeNull();
  });

  it("keeps every section for owners and shows Platform Admin only for admins", () => {
    const { unmount } = renderSidebar({
      ...cashierSession(),
      role: "tenant_owner",
      positionTitle: null,
      permissions: fullPermissions(),
    });
    expect(screen.getByText("Finances")).toBeInTheDocument();
    expect(screen.getByText("Settings")).toBeInTheDocument();
    expect(screen.getByText("Owner")).toBeInTheDocument();
    expect(screen.queryByText("Platform Admin")).toBeNull();
    unmount();

    renderSidebar({
      ...cashierSession(),
      role: "admin",
      isPlatformAdmin: true,
      permissions: fullPermissions(),
    });
    expect(screen.getByText("Platform Admin")).toBeInTheDocument();
  });
});

describe("admin tenant API isolation", () => {
  it("returns 403 for tenant owners and employees", async () => {
    (getRequestTenantContext as Mock).mockResolvedValue(adminContext(false));
    const response = await GET();
    expect(response.status).toBe(403);
  });

  it("returns 200 with tenant KPIs for platform admins", async () => {
    (getRequestTenantContext as Mock).mockResolvedValue(adminContext(true));
    const response = await GET();
    expect(response.status).toBe(200);
    const payload = (await response.json()) as { mode: string; tenants: unknown[] };
    expect(payload.mode).toBe("local");
    expect(Array.isArray(payload.tenants)).toBe(true);
  });
});

