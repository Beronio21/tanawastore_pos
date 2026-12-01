/**
 * Client-safe platform-admin types, plan pricing and formatting helpers.
 *
 * Kept free of Node/Drizzle imports so the `/admin` client bundle can share the
 * same shapes the `/api/v1/admin/*` routes return.
 */

export type AdminPlan = "starter" | "pro" | "enterprise";
export type AdminTenantStatus = "active" | "suspended";
export type AdminMembershipRole = "tenant_owner" | "employee";
export type AdminMembershipStatus = "active" | "invited" | "suspended";
export type AdminAuditAction =
  | "tenant.create"
  | "tenant.update"
  | "tenant.delete"
  | "owner.create"
  | "owner.update"
  | "owner.delete";

export type AdminBusinessType =
  | "cafe"
  | "restaurant"
  | "bakery"
  | "fast_casual"
  | "bar"
  | "retail"
  | "service";

/** Monthly recurring revenue per active paid plan, in Philippine pesos. */
export const ADMIN_PLAN_PRICES: Record<AdminPlan, number> = {
  starter: 1490,
  pro: 3795,
  enterprise: 7990,
};

export const ADMIN_PLANS: AdminPlan[] = ["starter", "pro", "enterprise"];

export const ADMIN_BUSINESS_TYPES: { id: AdminBusinessType; label: string }[] = [
  { id: "cafe", label: "Café" },
  { id: "restaurant", label: "Restaurant" },
  { id: "bakery", label: "Bakery" },
  { id: "fast_casual", label: "Fast-Casual" },
  { id: "bar", label: "Bar" },
  { id: "retail", label: "Retail" },
  { id: "service", label: "Service" },
];

export function businessTypeLabel(id: string): string {
  return ADMIN_BUSINESS_TYPES.find((entry) => entry.id === id)?.label ?? id;
}

export function planLabel(id: string): string {
  if (id === "starter") return "Starter";
  if (id === "pro") return "Pro";
  if (id === "enterprise") return "Enterprise";
  return id;
}

export function isPaidPlanTenant(tenant: { plan: AdminPlan; trialEndsAt: string | null }): boolean {
  if (!tenant.trialEndsAt) return true;
  return new Date(tenant.trialEndsAt).getTime() <= Date.now();
}

export type AdminTenant = {
  id: string;
  name: string;
  businessType: string;
  plan: AdminPlan;
  status: AdminTenantStatus;
  trialEndsAt: string | null;
  createdAt: string;
  ownerEmail: string | null;
  ownerName: string | null;
  ownerUserId: string | null;
  locationCount: number;
  registerCount: number;
  staffCount: number;
  receiptCount: number;
};

export type AdminTenantDetail = AdminTenant & {
  currency: string;
  timezone: string;
  locations: { id: string; name: string; address: string }[];
  registers: { id: string; title: string; login: string; locationId: string }[];
  memberships: AdminOwner[];
  recentReceipts: number;
};

export type AdminOwner = {
  membershipId: string;
  tenantId: string;
  tenantName: string | null;
  userId: string | null;
  email: string;
  name: string | null;
  role: AdminMembershipRole;
  status: AdminMembershipStatus;
  employeeId: string | null;
  createdAt: string;
};

export type AdminAuditEntry = {
  id: string;
  actorEmail: string;
  action: AdminAuditAction;
  targetTenantId: string | null;
  targetEmail: string | null;
  details: Record<string, unknown> | null;
  createdAt: string;
};

export type AdminTenantFilters = {
  search?: string;
  plan?: string;
  status?: string;
  businessType?: string;
};

export type AdminOwnerFilters = {
  search?: string;
  role?: string;
  status?: string;
  tenantId?: string;
};

export type AdminKpis = {
  totalStores: number;
  activeStores: number;
  suspendedStores: number;
  activeTrials: number;
  expiringTrials: number;
  paidSubscriptions: Record<AdminPlan, number> & { total: number };
  mrr: number;
  totalReceipts: number;
  totalUsers: number;
};

export type AdminOverviewResponse = {
  mode: "local" | "postgres";
  kpis: AdminKpis;
  verticals: { businessType: string; label: string; count: number }[];
  expiringTrials: AdminTenant[];
  recentStores: AdminTenant[];
  recentActivity: AdminAuditEntry[];
};

export type AdminTenantsResponse = {
  mode: "local" | "postgres";
  tenants: AdminTenant[];
  kpis: {
    totalTenants: number;
    activeTrials: number;
    paidSubscriptions: number;
    totalEmployees: number;
  };
};

export type AdminOwnersResponse = {
  mode: "local" | "postgres";
  owners: AdminOwner[];
};

export function isExpiringTrial(tenant: AdminTenant, withinDays = 7): boolean {
  if (tenant.status !== "active" || !tenant.trialEndsAt) return false;
  const ends = new Date(tenant.trialEndsAt).getTime();
  const now = Date.now();
  return ends > now && ends - now <= withinDays * 24 * 60 * 60 * 1000;
}
