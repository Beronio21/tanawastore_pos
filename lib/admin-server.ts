/**
 * Platform-admin data layer.
 *
 * Every operation runs against Neon PostgreSQL through Drizzle when
 * `DATABASE_URL` is configured, and against a module-singleton in-memory store
 * otherwise so Phase 6 tests and local development work without a database.
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { getDb, hasDatabase, schema } from "@/db";
import { presetFor, type BusinessType } from "./onboarding-presets";
import {
  ADMIN_BUSINESS_TYPES,
  ADMIN_PLANS,
  ADMIN_PLAN_PRICES,
  businessTypeLabel,
  isExpiringTrial,
  isPaidPlanTenant,
  type AdminAuditAction,
  type AdminAuditEntry,
  type AdminBusinessType,
  type AdminKpis,
  type AdminMembershipRole,
  type AdminMembershipStatus,
  type AdminOwner,
  type AdminOwnerFilters,
  type AdminPlan,
  type AdminTenant,
  type AdminTenantDetail,
  type AdminTenantFilters,
  type AdminTenantStatus,
} from "./admin";

export class AdminApiError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "AdminApiError";
    this.status = status;
  }
}

export type AdminActor = { userId: string | null; email: string | null };

const DAY_MS = 24 * 60 * 60 * 1000;

export const DEFAULT_TRIAL_DAYS = 14;

function iso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 20) || "store"
  );
}

function randomPassword(length = 8): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from(randomBytes(length), (byte) => alphabet[byte % alphabet.length]).join("");
}

function hashPassword(password: string): string {
  return createHash("sha256").update(`tanawa:${password}`).digest("hex");
}

function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function assertEmail(email: string): string {
  const normalized = normalizeEmail(email);
  if (!EMAIL_PATTERN.test(normalized)) throw new AdminApiError("A valid owner email is required");
  return normalized;
}

/* ------------------------------------------------------------------ */
/* In-memory fallback store (no DATABASE_URL)                          */
/* ------------------------------------------------------------------ */

type MemoryTenant = {
  id: string;
  name: string;
  businessType: string;
  currency: string;
  timezone: string;
  plan: AdminPlan;
  status: AdminTenantStatus;
  trialEndsAt: Date | null;
  ownerUserId: string | null;
  createdAt: Date;
};

type MemoryMembership = {
  id: string;
  tenantId: string;
  userId: string | null;
  email: string;
  role: AdminMembershipRole;
  employeeId: string | null;
  status: AdminMembershipStatus;
  createdAt: Date;
};

type MemoryEmployee = {
  id: string;
  tenantId: string;
  name: string;
  email: string | null;
  role: AdminMembershipRole;
  status: "active" | "suspended";
  pin: string;
  positionId: string | null;
  clerkUserId: string | null;
};

type MemoryStore = {
  tenants: MemoryTenant[];
  locations: { id: string; tenantId: string; name: string; address: string }[];
  registers: { id: string; tenantId: string; locationId: string; title: string; login: string; passwordHash: string }[];
  positions: { id: string; tenantId: string; title: string }[];
  employees: MemoryEmployee[];
  memberships: MemoryMembership[];
  financeAccounts: { id: string; tenantId: string; name: string; type: "cash" | "bank" | "safe" }[];
  categories: { id: string; tenantId: string; name: string }[];
  receiptCounts: Record<string, number>;
  auditLogs: AdminAuditEntry[];
};

const globalForAdmin = globalThis as unknown as { __tanawaAdminStore?: MemoryStore };

function emptyStore(): MemoryStore {
  return {
    tenants: [],
    locations: [],
    registers: [],
    positions: [],
    employees: [],
    memberships: [],
    financeAccounts: [],
    categories: [],
    receiptCounts: {},
    auditLogs: [],
  };
}

function memoryStore(): MemoryStore {
  if (!globalForAdmin.__tanawaAdminStore) globalForAdmin.__tanawaAdminStore = emptyStore();
  return globalForAdmin.__tanawaAdminStore;
}

/** Test helper: wipe the offline fallback store. */
export function resetAdminFallbackStore(): void {
  globalForAdmin.__tanawaAdminStore = emptyStore();
}

/* ------------------------------------------------------------------ */
/* Reads                                                               */
/* ------------------------------------------------------------------ */

type TenantRowInput = {
  id: string;
  name: string;
  businessType: string;
  plan: AdminPlan;
  status: AdminTenantStatus;
  trialEndsAt: Date | null;
  createdAt: Date;
  ownerUserId: string | null;
  ownerEmail: string | null;
  ownerName: string | null;
  locationCount: number;
  registerCount: number;
  staffCount: number;
  receiptCount: number;
};

function materialize(row: TenantRowInput): AdminTenant {
  return {
    id: row.id,
    name: row.name,
    businessType: row.businessType,
    plan: row.plan,
    status: row.status,
    trialEndsAt: iso(row.trialEndsAt),
    createdAt: iso(row.createdAt) ?? new Date(0).toISOString(),
    ownerEmail: row.ownerEmail,
    ownerName: row.ownerName,
    ownerUserId: row.ownerUserId,
    locationCount: row.locationCount,
    registerCount: row.registerCount,
    staffCount: row.staffCount,
    receiptCount: row.receiptCount,
  };
}

function membershipToListed(
  membership: MemoryMembership,
  tenantName: string | null,
  employeeName: string | null,
): AdminOwner {
  return {
    membershipId: membership.id,
    tenantId: membership.tenantId,
    tenantName,
    userId: membership.userId,
    email: membership.email,
    name: employeeName,
    role: membership.role,
    status: membership.status,
    employeeId: membership.employeeId,
    createdAt: membership.createdAt.toISOString(),
  };
}

async function readTenantRows(): Promise<AdminTenant[]> {
  const db = getDb();
  if (!db) {
    const store = memoryStore();
    return store.tenants.map((tenant) => {
      const owner = store.memberships.find(
        (membership) => membership.tenantId === tenant.id && membership.role === "tenant_owner",
      );
      const ownerEmployee = owner?.employeeId
        ? store.employees.find((employee) => employee.id === owner.employeeId)
        : undefined;
      return materialize({
        id: tenant.id,
        name: tenant.name,
        businessType: tenant.businessType,
        plan: tenant.plan,
        status: tenant.status,
        trialEndsAt: tenant.trialEndsAt,
        createdAt: tenant.createdAt,
        ownerUserId: tenant.ownerUserId,
        ownerEmail: owner?.email ?? null,
        ownerName: ownerEmployee?.name ?? null,
        locationCount: store.locations.filter((location) => location.tenantId === tenant.id).length,
        registerCount: store.registers.filter((register) => register.tenantId === tenant.id).length,
        staffCount: store.employees.filter((employee) => employee.tenantId === tenant.id).length,
        receiptCount: store.receiptCounts[tenant.id] ?? 0,
      });
    });
  }

  const [tenantRows, membershipRows, employeeRows, locationRows, registerRows, receiptRows] = await Promise.all([
    db.select().from(schema.tenants),
    db.select().from(schema.tenantMemberships),
    db.select().from(schema.employees),
    db.select({ tenantId: schema.locations.tenantId }).from(schema.locations),
    db.select({ tenantId: schema.registers.tenantId }).from(schema.registers),
    db.select({ tenantId: schema.receipts.tenantId }).from(schema.receipts),
  ]);

  const countBy = (rows: { tenantId: string }[]): Map<string, number> => {
    const map = new Map<string, number>();
    for (const row of rows) map.set(row.tenantId, (map.get(row.tenantId) ?? 0) + 1);
    return map;
  };
  const locationCounts = countBy(locationRows);
  const registerCounts = countBy(registerRows);
  const receiptCounts = countBy(receiptRows);
  const staffCounts = countBy(employeeRows);
  const employeeById = new Map(employeeRows.map((row) => [row.id, row]));

  return tenantRows
    .map((tenant) => {
      const owner = membershipRows.find(
        (membership) => membership.tenantId === tenant.id && membership.role === "tenant_owner",
      );
      const ownerEmployee = owner?.employeeId ? employeeById.get(owner.employeeId) : undefined;
      return materialize({
        id: tenant.id,
        name: tenant.name,
        businessType: tenant.businessType,
        plan: tenant.plan,
        status: tenant.status,
        trialEndsAt: tenant.trialEndsAt,
        createdAt: tenant.createdAt,
        ownerUserId: tenant.ownerUserId,
        ownerEmail: owner?.email ?? null,
        ownerName: ownerEmployee?.name ?? null,
        locationCount: locationCounts.get(tenant.id) ?? 0,
        registerCount: registerCounts.get(tenant.id) ?? 0,
        staffCount: staffCounts.get(tenant.id) ?? 0,
        receiptCount: receiptCounts.get(tenant.id) ?? 0,
      });
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function listTenants(filters: AdminTenantFilters = {}): Promise<{
  mode: "local" | "postgres";
  tenants: AdminTenant[];
}> {
  const rows = await readTenantRows();
  const search = filters.search?.trim().toLowerCase() ?? "";
  const tenants = rows.filter((tenant) => {
    if (filters.plan && filters.plan !== "all" && tenant.plan !== filters.plan) return false;
    if (filters.status && filters.status !== "all" && tenant.status !== filters.status) return false;
    if (filters.businessType && filters.businessType !== "all" && tenant.businessType !== filters.businessType) return false;
    if (!search) return true;
    return [tenant.name, tenant.businessType, tenant.ownerEmail ?? "", tenant.ownerName ?? "", tenant.id]
      .some((value) => value.toLowerCase().includes(search));
  });
  return { mode: hasDatabase() ? "postgres" : "local", tenants };
}

export async function getTenant(tenantId: string): Promise<AdminTenantDetail> {
  const rows = await readTenantRows();
  const tenant = rows.find((row) => row.id === tenantId);
  if (!tenant) throw new AdminApiError("Store not found", 404);

  const owners = await listOwners({ tenantId });
  const db = getDb();

  if (!db) {
    const store = memoryStore();
    const memoryTenant = store.tenants.find((row) => row.id === tenantId);
    return {
      ...tenant,
      currency: memoryTenant?.currency ?? "PHP",
      timezone: memoryTenant?.timezone ?? "(+08:00) — Asia/Manila",
      locations: store.locations
        .filter((location) => location.tenantId === tenantId)
        .map((location) => ({ id: location.id, name: location.name, address: location.address })),
      registers: store.registers
        .filter((register) => register.tenantId === tenantId)
        .map((register) => ({
          id: register.id,
          title: register.title,
          login: register.login,
          locationId: register.locationId,
        })),
      memberships: owners.owners,
      recentReceipts: tenant.receiptCount,
    };
  }

  const [tenantRow] = await db.select().from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1);
  const [locationRows, registerRows] = await Promise.all([
    db.select().from(schema.locations).where(eq(schema.locations.tenantId, tenantId)),
    db.select().from(schema.registers).where(eq(schema.registers.tenantId, tenantId)),
  ]);

  return {
    ...tenant,
    currency: tenantRow?.currency ?? "PHP",
    timezone: tenantRow?.timezone ?? "(+08:00) — Asia/Manila",
    locations: locationRows.map((location) => ({ id: location.id, name: location.name, address: location.address })),
    registers: registerRows.map((register) => ({
      id: register.id,
      title: register.title,
      login: register.login,
      locationId: register.locationId,
    })),
    memberships: owners.owners,
    recentReceipts: tenant.receiptCount,
  };
}

export async function listOwners(filters: AdminOwnerFilters = {}): Promise<{
  mode: "local" | "postgres";
  owners: AdminOwner[];
}> {
  const db = getDb();
  let owners: AdminOwner[];

  if (!db) {
    const store = memoryStore();
    owners = store.memberships.map((membership) => {
      const tenant = store.tenants.find((row) => row.id === membership.tenantId);
      const employee = membership.employeeId
        ? store.employees.find((row) => row.id === membership.employeeId)
        : undefined;
      return membershipToListed(membership, tenant?.name ?? null, employee?.name ?? null);
    });
  } else {
    const [membershipRows, tenantRows, employeeRows] = await Promise.all([
      db.select().from(schema.tenantMemberships),
      db.select({ id: schema.tenants.id, name: schema.tenants.name }).from(schema.tenants),
      db.select({ id: schema.employees.id, name: schema.employees.name }).from(schema.employees),
    ]);
    const tenantNames = new Map(tenantRows.map((row) => [row.id, row.name]));
    const employeeNames = new Map(employeeRows.map((row) => [row.id, row.name]));
    owners = membershipRows.map((row) => ({
      membershipId: row.id,
      tenantId: row.tenantId,
      tenantName: tenantNames.get(row.tenantId) ?? null,
      userId: row.userId,
      email: row.email,
      name: row.employeeId ? employeeNames.get(row.employeeId) ?? null : null,
      role: row.role,
      status: row.status,
      employeeId: row.employeeId,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  const search = filters.search?.trim().toLowerCase() ?? "";
  const filtered = owners
    .filter((owner) => {
      if (filters.tenantId && owner.tenantId !== filters.tenantId) return false;
      if (filters.role && filters.role !== "all" && owner.role !== filters.role) return false;
      if (filters.status && filters.status !== "all" && owner.status !== filters.status) return false;
      if (!search) return true;
      return [owner.email, owner.name ?? "", owner.tenantName ?? ""].some((value) =>
        value.toLowerCase().includes(search),
      );
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return { mode: hasDatabase() ? "postgres" : "local", owners: filtered };
}

export async function listAuditLogs(limit = 10): Promise<AdminAuditEntry[]> {
  const db = getDb();
  if (!db) {
    return [...memoryStore().auditLogs].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
  }
  const rows = await db
    .select()
    .from(schema.adminAuditLogs)
    .orderBy(desc(schema.adminAuditLogs.createdAt))
    .limit(limit);
  return rows.map((row) => ({
    id: row.id,
    actorEmail: row.actorEmail,
    action: row.action,
    targetTenantId: row.targetTenantId,
    targetEmail: row.targetEmail,
    details: row.details ?? null,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function getOverview(): Promise<{
  mode: "local" | "postgres";
  kpis: AdminKpis;
  verticals: { businessType: string; label: string; count: number }[];
  expiringTrials: AdminTenant[];
  recentStores: AdminTenant[];
  recentActivity: AdminAuditEntry[];
}> {
  const [{ mode, tenants }, owners, recentActivity] = await Promise.all([
    listTenants(),
    listOwners(),
    listAuditLogs(10),
  ]);

  const now = Date.now();
  const paid = tenants.filter((tenant) => tenant.status === "active" && isPaidPlanTenant(tenant));
  const paidSubscriptions = {
    starter: paid.filter((tenant) => tenant.plan === "starter").length,
    pro: paid.filter((tenant) => tenant.plan === "pro").length,
    enterprise: paid.filter((tenant) => tenant.plan === "enterprise").length,
    total: paid.length,
  };
  const mrr = paid.reduce((total, tenant) => total + ADMIN_PLAN_PRICES[tenant.plan], 0);
  const activeTrials = tenants.filter(
    (tenant) => tenant.status === "active" && tenant.trialEndsAt && new Date(tenant.trialEndsAt).getTime() > now,
  );
  const uniqueUsers = new Set(owners.owners.map((owner) => owner.userId ?? owner.email));

  return {
    mode,
    kpis: {
      totalStores: tenants.length,
      activeStores: tenants.filter((tenant) => tenant.status === "active").length,
      suspendedStores: tenants.filter((tenant) => tenant.status === "suspended").length,
      activeTrials: activeTrials.length,
      expiringTrials: tenants.filter((tenant) => isExpiringTrial(tenant)).length,
      paidSubscriptions,
      mrr,
      totalReceipts: tenants.reduce((total, tenant) => total + tenant.receiptCount, 0),
      totalUsers: uniqueUsers.size,
    },
    verticals: ADMIN_BUSINESS_TYPES.map((entry) => ({
      businessType: entry.id,
      label: entry.label,
      count: tenants.filter((tenant) => tenant.businessType === entry.id).length,
    })),
    expiringTrials: activeTrials
      .filter((tenant) => isExpiringTrial(tenant))
      .sort((a, b) => (a.trialEndsAt ?? "").localeCompare(b.trialEndsAt ?? "")),
    recentStores: tenants.slice(0, 5),
    recentActivity,
  };
}

/* ------------------------------------------------------------------ */
/* Audit trail                                                         */
/* ------------------------------------------------------------------ */

async function writeAudit(input: {
  actor: AdminActor;
  action: AdminAuditAction;
  targetTenantId?: string | null;
  targetEmail?: string | null;
  details?: Record<string, unknown> | null;
}): Promise<void> {
  const entry = {
    id: randomUUID(),
    actorUserId: input.actor.userId ?? "admin",
    actorEmail: input.actor.email ?? "platform-admin@tanawa.local",
    action: input.action,
    targetTenantId: input.targetTenantId ?? null,
    targetEmail: input.targetEmail ?? null,
    details: input.details ?? null,
    createdAt: new Date(),
  };
  const db = getDb();
  if (!db) {
    memoryStore().auditLogs.push({
      id: entry.id,
      actorEmail: entry.actorEmail,
      action: entry.action,
      targetTenantId: entry.targetTenantId,
      targetEmail: entry.targetEmail,
      details: entry.details,
      createdAt: entry.createdAt.toISOString(),
    });
    return;
  }
  await db.insert(schema.adminAuditLogs).values(entry);
}

/* ------------------------------------------------------------------ */
/* Tenant create                                                       */
/* ------------------------------------------------------------------ */

const OWNER_PERMISSIONS: Record<string, boolean> = {
  canViewReports: true,
  canViewFinances: true,
  canEditMenu: true,
  canManageInventory: true,
  canManageMarketing: true,
  canManageAccess: true,
  canEditSettings: true,
  canRefundOrders: true,
  canApplyDiscounts: true,
};

const MANAGER_PERMISSIONS: Record<string, boolean> = {
  canViewReports: true,
  canViewFinances: true,
  canEditMenu: true,
  canManageInventory: true,
  canManageMarketing: true,
  canManageAccess: true,
  canEditSettings: true,
  canRefundOrders: true,
  canApplyDiscounts: true,
};

const CASHIER_PERMISSIONS: Record<string, boolean> = {
  canRefundOrders: false,
};

export type CreateTenantInput = {
  name?: string;
  businessType?: string;
  ownerName?: string;
  ownerEmail?: string;
  plan?: string;
  trialDays?: number | null;
  currency?: string;
  timezone?: string;
};

export type CreateTenantResult = {
  mode: "local" | "postgres";
  tenant: AdminTenant;
  provisioned: { ownerEmail: string; registerLogin: string; registerPassword: string };
};

function validateTenantInput(input: CreateTenantInput) {
  const name = input.name?.trim() ?? "";
  if (name.length < 2) throw new AdminApiError("Store name must be at least 2 characters");
  const ownerName = input.ownerName?.trim() ?? "";
  if (ownerName.length < 2) throw new AdminApiError("Owner full name is required");
  const ownerEmail = assertEmail(input.ownerEmail ?? "");
  const businessType = (input.businessType ?? "cafe") as AdminBusinessType;
  if (!ADMIN_BUSINESS_TYPES.some((entry) => entry.id === businessType)) {
    throw new AdminApiError("Unknown industry preset");
  }
  const plan = (input.plan ?? "pro") as AdminPlan;
  if (!ADMIN_PLANS.includes(plan)) throw new AdminApiError("plan must be starter, pro or enterprise");

  let trialDays: number | null;
  if (input.trialDays === null) {
    trialDays = null;
  } else if (input.trialDays === undefined || Number.isNaN(input.trialDays)) {
    trialDays = DEFAULT_TRIAL_DAYS;
  } else if (input.trialDays < 0 || input.trialDays > 365) {
    throw new AdminApiError("trialDays must be between 0 and 365");
  } else {
    trialDays = Math.round(input.trialDays);
  }

  return {
    name,
    ownerName,
    ownerEmail,
    businessType,
    plan,
    trialDays,
    currency: input.currency?.trim() || "PHP",
    timezone: input.timezone?.trim() || "(+08:00) — Asia/Manila",
  };
}

export async function createTenant(
  input: CreateTenantInput,
  actor: AdminActor,
): Promise<CreateTenantResult> {
  const values = validateTenantInput(input);
  const preset = presetFor(values.businessType as BusinessType);
  const tenantId = randomUUID();
  const locationId = randomUUID();
  const registerId = randomUUID();
  const registerLogin = `${slugify(values.name)}-${randomBytes(2).toString("hex")}`;
  const registerPassword = randomPassword();
  const accountIds = { cash: randomUUID(), bank: randomUUID(), safe: randomUUID() };
  const ownerPositionId = randomUUID();
  const managerPositionId = randomUUID();
  const cashierPositionId = randomUUID();
  const ownerEmployeeId = randomUUID();
  const trialEndsAt = values.trialDays === null ? null : new Date(Date.now() + values.trialDays * DAY_MS);

  const db = getDb();
  if (!db) {
    const store = memoryStore();
    if (store.tenants.some((tenant) => tenant.name.toLowerCase() === values.name.toLowerCase())) {
      throw new AdminApiError("A store with that name already exists", 409);
    }
    store.tenants.push({
      id: tenantId,
      name: values.name,
      businessType: values.businessType,
      currency: values.currency,
      timezone: values.timezone,
      plan: values.plan,
      status: "active",
      trialEndsAt,
      ownerUserId: null,
      createdAt: new Date(),
    });
    store.locations.push({ id: locationId, tenantId, name: values.name, address: "" });
    store.registers.push({
      id: registerId,
      tenantId,
      locationId,
      title: "Register 1",
      login: registerLogin,
      passwordHash: hashPassword(registerPassword),
    });
    store.financeAccounts.push(
      { id: accountIds.cash, tenantId, name: "Cash drawer", type: "cash" },
      { id: accountIds.bank, tenantId, name: "Bank account", type: "bank" },
      { id: accountIds.safe, tenantId, name: "Safe deposit", type: "safe" },
    );
    store.positions.push(
      { id: ownerPositionId, tenantId, title: "Owner" },
      { id: managerPositionId, tenantId, title: "Manager" },
      { id: cashierPositionId, tenantId, title: "Cashier" },
    );
    store.categories.push(
      ...preset.categories.map((category) => ({ id: randomUUID(), tenantId, name: category })),
    );
    store.employees.push({
      id: ownerEmployeeId,
      tenantId,
      name: values.ownerName,
      email: values.ownerEmail,
      role: "tenant_owner",
      status: "active",
      pin: "0000",
      positionId: ownerPositionId,
      clerkUserId: null,
    });
    store.memberships.push({
      id: randomUUID(),
      tenantId,
      userId: null,
      email: values.ownerEmail,
      role: "tenant_owner",
      employeeId: ownerEmployeeId,
      status: "invited",
      createdAt: new Date(),
    });
    store.receiptCounts[tenantId] = 0;
  } else {
    await db.transaction(async (tx) => {
      await tx.insert(schema.tenants).values({
        id: tenantId,
        name: values.name,
        businessType: values.businessType,
        currency: values.currency,
        timezone: values.timezone,
        onboardingCompleted: true,
        plan: values.plan,
        status: "active",
        trialEndsAt,
      });
      await tx.insert(schema.locations).values({
        id: locationId,
        tenantId,
        name: values.name,
        address: "",
        registerLogin,
        bankAccountId: accountIds.bank,
        cashAccountId: accountIds.cash,
        safeAccountId: accountIds.safe,
        storageLocationIds: ["Storage 1"],
      });
      await tx.insert(schema.registers).values({
        id: registerId,
        tenantId,
        locationId,
        title: "Register 1",
        login: registerLogin,
        passwordHash: hashPassword(registerPassword),
      });
      await tx.insert(schema.financeAccounts).values([
        { id: accountIds.cash, tenantId, name: "Cash drawer", type: "cash" },
        { id: accountIds.bank, tenantId, name: "Bank account", type: "bank" },
        { id: accountIds.safe, tenantId, name: "Safe deposit", type: "safe" },
      ]);
      await tx.insert(schema.positions).values([
        { id: ownerPositionId, tenantId, title: "Owner", permissions: OWNER_PERMISSIONS },
        { id: managerPositionId, tenantId, title: "Manager", permissions: MANAGER_PERMISSIONS },
        { id: cashierPositionId, tenantId, title: "Cashier", permissions: CASHIER_PERMISSIONS },
      ]);
      if (preset.categories.length) {
        await tx.insert(schema.categories).values(
          preset.categories.map((category) => ({
            id: randomUUID(),
            tenantId,
            type: "product" as const,
            name: category,
          })),
        );
      }
      await tx.insert(schema.tenantSettings).values({
        tenantId,
        general: {
          companyName: values.name,
          currency: values.currency,
          timezone: values.timezone,
          showFloorPlan: preset.showFloorPlan,
          stations: preset.stations,
          serviceCharge: preset.serviceCharge ?? "Don't use",
        },
        delivery: { enabled: Boolean(preset.deliveryEnabled), areas: [] },
        security: {},
        receipt: {},
        loyalty: {},
      });
      await tx.insert(schema.employees).values({
        id: ownerEmployeeId,
        tenantId,
        name: values.ownerName,
        email: values.ownerEmail,
        role: "tenant_owner",
        status: "active",
        pin: "0000",
        positionId: ownerPositionId,
        commissionRules: {},
      });
      await tx.insert(schema.tenantMemberships).values({
        id: randomUUID(),
        tenantId,
        email: values.ownerEmail,
        role: "tenant_owner",
        employeeId: ownerEmployeeId,
        status: "invited",
      });
    });
  }

  await writeAudit({
    actor,
    action: "tenant.create",
    targetTenantId: tenantId,
    targetEmail: values.ownerEmail,
    details: {
      name: values.name,
      plan: values.plan,
      businessType: values.businessType,
      trialDays: values.trialDays,
      ownerName: values.ownerName,
      registerLogin,
    },
  });

  const tenant = await getTenant(tenantId);
  return {
    mode: hasDatabase() ? "postgres" : "local",
    tenant,
    provisioned: { ownerEmail: values.ownerEmail, registerLogin, registerPassword },
  };
}

/* ------------------------------------------------------------------ */
/* Tenant update / delete                                              */
/* ------------------------------------------------------------------ */

async function findTenantOrThrow(tenantId: string) {
  const rows = await readTenantRows();
  const tenant = rows.find((row) => row.id === tenantId);
  if (!tenant) throw new AdminApiError("Store not found", 404);
  return tenant;
}

export type UpdateTenantInput = {
  name?: string;
  businessType?: string;
  plan?: string;
  status?: string;
  trialEndsAt?: string | null;
  extendTrialDays?: number;
  ownerName?: string;
  ownerEmail?: string;
};

export async function updateTenant(
  tenantId: string,
  input: UpdateTenantInput,
  actor: AdminActor,
): Promise<{ mode: "local" | "postgres"; tenant: AdminTenantDetail }> {
  await findTenantOrThrow(tenantId);

  const patch: Partial<{
    name: string;
    businessType: string;
    plan: AdminPlan;
    status: AdminTenantStatus;
    trialEndsAt: Date | null;
  }> = {};

  if (input.name !== undefined) {
    const name = input.name.trim();
    if (name.length < 2) throw new AdminApiError("Store name must be at least 2 characters");
    patch.name = name;
  }
  if (input.businessType !== undefined) {
    if (!ADMIN_BUSINESS_TYPES.some((entry) => entry.id === input.businessType)) {
      throw new AdminApiError("Unknown industry preset");
    }
    patch.businessType = input.businessType;
  }
  if (input.plan !== undefined) {
    if (!ADMIN_PLANS.includes(input.plan as AdminPlan)) {
      throw new AdminApiError("plan must be starter, pro or enterprise");
    }
    patch.plan = input.plan as AdminPlan;
  }
  if (input.status !== undefined) {
    if (input.status !== "active" && input.status !== "suspended") {
      throw new AdminApiError("status must be active or suspended");
    }
    patch.status = input.status;
  }
  if (input.trialEndsAt !== undefined) {
    if (input.trialEndsAt === null) {
      patch.trialEndsAt = null;
    } else {
      const date = new Date(input.trialEndsAt);
      if (Number.isNaN(date.getTime())) throw new AdminApiError("trialEndsAt must be a valid date");
      patch.trialEndsAt = date;
    }
  }
  if (input.extendTrialDays !== undefined) {
    const days = Number(input.extendTrialDays);
    if (!Number.isFinite(days) || days <= 0 || days > 365) {
      throw new AdminApiError("extendTrialDays must be between 1 and 365");
    }
    patch.trialEndsAt = new Date(Date.now() + Math.round(days) * DAY_MS);
  }
  const ownerEmail = input.ownerEmail !== undefined ? assertEmail(input.ownerEmail) : undefined;
  const ownerName = input.ownerName?.trim();

  const db = getDb();
  if (!db) {
    const store = memoryStore();
    const tenant = store.tenants.find((row) => row.id === tenantId);
    if (!tenant) throw new AdminApiError("Store not found", 404);
    Object.assign(tenant, patch);
    if (ownerEmail || ownerName) {
      const membership = store.memberships.find(
        (row) => row.tenantId === tenantId && row.role === "tenant_owner",
      );
      if (membership) {
        if (ownerEmail) membership.email = ownerEmail;
        const employee = membership.employeeId
          ? store.employees.find((row) => row.id === membership.employeeId)
          : undefined;
        if (employee) {
          if (ownerEmail) employee.email = ownerEmail;
          if (ownerName) employee.name = ownerName;
        }
      }
    }
  } else {
    if (Object.keys(patch).length) {
      await db.update(schema.tenants).set(patch).where(eq(schema.tenants.id, tenantId));
    }
    if (ownerEmail || ownerName) {
      const [primaryOwner] = await db
        .select()
        .from(schema.tenantMemberships)
        .where(and(
          eq(schema.tenantMemberships.tenantId, tenantId),
          eq(schema.tenantMemberships.role, "tenant_owner"),
        ))
        .limit(1);
      if (primaryOwner) {
        if (ownerEmail) {
          await db
            .update(schema.tenantMemberships)
            .set({ email: ownerEmail })
            .where(eq(schema.tenantMemberships.id, primaryOwner.id));
        }
        if (primaryOwner.employeeId) {
          await db
            .update(schema.employees)
            .set({
              ...(ownerEmail ? { email: ownerEmail } : {}),
              ...(ownerName ? { name: ownerName } : {}),
            })
            .where(eq(schema.employees.id, primaryOwner.employeeId));
        }
      }
    }
  }

  await writeAudit({
    actor,
    action: "tenant.update",
    targetTenantId: tenantId,
    targetEmail: ownerEmail ?? null,
    details: {
      ...(patch.trialEndsAt ? { trialEndsAt: patch.trialEndsAt.toISOString() } : {}),
      ...(patch as Record<string, unknown>),
      ...(ownerName ? { ownerName } : {}),
    },
  });

  return { mode: hasDatabase() ? "postgres" : "local", tenant: await getTenant(tenantId) };
}

export async function deleteTenant(
  tenantId: string,
  confirmName: string | undefined,
  actor: AdminActor,
): Promise<{ mode: "local" | "postgres"; deleted: boolean }> {
  const tenant = await findTenantOrThrow(tenantId);
  if ((confirmName ?? "").trim() !== tenant.name) {
    throw new AdminApiError(`Type "${tenant.name}" exactly to confirm deletion`);
  }

  const db = getDb();
  if (!db) {
    const store = memoryStore();
    store.receiptCounts[tenantId] = 0;
    store.locations = store.locations.filter((row) => row.tenantId !== tenantId);
    store.registers = store.registers.filter((row) => row.tenantId !== tenantId);
    store.positions = store.positions.filter((row) => row.tenantId !== tenantId);
    store.employees = store.employees.filter((row) => row.tenantId !== tenantId);
    store.memberships = store.memberships.filter((row) => row.tenantId !== tenantId);
    store.financeAccounts = store.financeAccounts.filter((row) => row.tenantId !== tenantId);
    store.categories = store.categories.filter((row) => row.tenantId !== tenantId);
    store.tenants = store.tenants.filter((row) => row.id !== tenantId);
  } else {
    await db.transaction(async (tx) => {
      // Drizzle has no cascading FKs here; delete children explicitly.
      await tx.delete(schema.receiptItems).where(eq(schema.receiptItems.tenantId, tenantId));
      await tx.delete(schema.receipts).where(eq(schema.receipts.tenantId, tenantId));
      await tx.delete(schema.stockMovements).where(eq(schema.stockMovements.tenantId, tenantId));
      await tx.delete(schema.stockBalances).where(eq(schema.stockBalances.tenantId, tenantId));
      await tx.delete(schema.catalogItems).where(eq(schema.catalogItems.tenantId, tenantId));
      await tx.delete(schema.categories).where(eq(schema.categories.tenantId, tenantId));
      await tx.delete(schema.customers).where(eq(schema.customers.tenantId, tenantId));
      await tx.delete(schema.customerGroups).where(eq(schema.customerGroups.tenantId, tenantId));
      await tx.delete(schema.financeTransactions).where(eq(schema.financeTransactions.tenantId, tenantId));
      await tx.delete(schema.financeAccounts).where(eq(schema.financeAccounts.tenantId, tenantId));
      await tx.delete(schema.registers).where(eq(schema.registers.tenantId, tenantId));
      await tx.delete(schema.locations).where(eq(schema.locations.tenantId, tenantId));
      await tx.delete(schema.employees).where(eq(schema.employees.tenantId, tenantId));
      await tx.delete(schema.positions).where(eq(schema.positions.tenantId, tenantId));
      await tx.delete(schema.kitchenTickets).where(eq(schema.kitchenTickets.tenantId, tenantId));
      await tx.delete(schema.invoices).where(eq(schema.invoices.tenantId, tenantId));
      await tx.delete(schema.tenantMemberships).where(eq(schema.tenantMemberships.tenantId, tenantId));
      await tx.delete(schema.tenantSettings).where(eq(schema.tenantSettings.tenantId, tenantId));
      await tx.delete(schema.tenants).where(eq(schema.tenants.id, tenantId));
    });
  }

  await writeAudit({
    actor,
    action: "tenant.delete",
    targetTenantId: tenantId,
    targetEmail: tenant.ownerEmail,
    details: { name: tenant.name, plan: tenant.plan, businessType: tenant.businessType },
  });

  return { mode: hasDatabase() ? "postgres" : "local", deleted: true };
}

/* ------------------------------------------------------------------ */
/* Owner / membership CRUD                                             */
/* ------------------------------------------------------------------ */

export type CreateOwnerInput = {
  tenantId?: string;
  name?: string;
  email?: string;
  role?: string;
};

async function activeOwnerCount(tenantId: string, excludingMembershipId?: string): Promise<number> {
  const { owners } = await listOwners({ tenantId });
  return owners.filter(
    (owner) =>
      owner.role === "tenant_owner" &&
      owner.status === "active" &&
      owner.membershipId !== excludingMembershipId,
  ).length;
}

export async function createOwner(
  input: CreateOwnerInput,
  actor: AdminActor,
): Promise<{ mode: "local" | "postgres"; owner: AdminOwner }> {
  const tenantId = input.tenantId?.trim();
  if (!tenantId) throw new AdminApiError("tenantId is required");
  await findTenantOrThrow(tenantId);

  const name = input.name?.trim() ?? "";
  if (name.length < 2) throw new AdminApiError("Owner name is required");
  const email = assertEmail(input.email ?? "");
  const role: AdminMembershipRole = input.role === "employee" ? "employee" : "tenant_owner";

  const { owners } = await listOwners({});
  const otherTenant = owners.find(
    (owner) => owner.email.toLowerCase() === email && owner.tenantId !== tenantId && owner.status !== "suspended",
  );
  if (otherTenant) {
    throw new AdminApiError("That email is already bound to another store", 409);
  }
  if (owners.some((owner) => owner.email.toLowerCase() === email && owner.tenantId === tenantId)) {
    throw new AdminApiError("That email already belongs to this store", 409);
  }

  const membershipId = randomUUID();
  const employeeId = randomUUID();
  const db = getDb();

  if (!db) {
    const store = memoryStore();
    store.employees.push({
      id: employeeId,
      tenantId,
      name,
      email,
      role,
      status: "active",
      pin: "0000",
      positionId: null,
      clerkUserId: null,
    });
    store.memberships.push({
      id: membershipId,
      tenantId,
      userId: null,
      email,
      role,
      employeeId,
      status: "invited",
      createdAt: new Date(),
    });
  } else {
    await db.transaction(async (tx) => {
      await tx.insert(schema.employees).values({
        id: employeeId,
        tenantId,
        name,
        email,
        role,
        status: "active",
        pin: "0000",
        commissionRules: {},
      });
      await tx.insert(schema.tenantMemberships).values({
        id: membershipId,
        tenantId,
        email,
        role,
        employeeId,
        status: "invited",
      });
    });
  }

  await writeAudit({
    actor,
    action: "owner.create",
    targetTenantId: tenantId,
    targetEmail: email,
    details: { name, role, status: "invited" },
  });

  const listed = (await listOwners({ tenantId })).owners.find((owner) => owner.membershipId === membershipId);
  if (!listed) throw new AdminApiError("Membership could not be created", 500);
  return { mode: hasDatabase() ? "postgres" : "local", owner: listed };
}

export type UpdateOwnerInput = {
  name?: string;
  email?: string;
  role?: string;
  status?: string;
  transferPrimary?: boolean;
};

export async function updateOwner(
  membershipId: string,
  input: UpdateOwnerInput,
  actor: AdminActor,
): Promise<{ mode: "local" | "postgres"; owner: AdminOwner }> {
  const { owners } = await listOwners({});
  const current = owners.find((owner) => owner.membershipId === membershipId);
  if (!current) throw new AdminApiError("Membership not found", 404);

  const name = input.name?.trim();
  if (name !== undefined && name.length < 2) throw new AdminApiError("Owner name is required");
  const email = input.email !== undefined ? assertEmail(input.email) : undefined;
  if (email && email !== current.email) {
    if (owners.some((owner) => owner.email.toLowerCase() === email && owner.membershipId !== membershipId)) {
      throw new AdminApiError("That email is already bound to a membership", 409);
    }
  }
  const role: AdminMembershipRole | undefined =
    input.role === undefined ? undefined : input.role === "tenant_owner" ? "tenant_owner" : "employee";
  const status: AdminMembershipStatus | undefined =
    input.status === undefined
      ? undefined
      : input.status === "suspended"
        ? "suspended"
        : input.status === "invited"
          ? "invited"
          : "active";

  const resultRole = role ?? current.role;
  const resultStatus = status ?? current.status;
  const wasActiveOwner = current.role === "tenant_owner" && current.status === "active";
  const stopsBeingActiveOwner = wasActiveOwner && (resultRole !== "tenant_owner" || resultStatus !== "active");
  if (stopsBeingActiveOwner && (await activeOwnerCount(current.tenantId, membershipId)) === 0) {
    throw new AdminApiError("A store must keep at least one active tenant owner", 409);
  }

  const db = getDb();
  if (!db) {
    const store = memoryStore();
    const membership = store.memberships.find((row) => row.id === membershipId);
    if (!membership) throw new AdminApiError("Membership not found", 404);
    if (role) membership.role = role;
    if (status) membership.status = status;
    if (email) membership.email = email;
    const employee = membership.employeeId
      ? store.employees.find((row) => row.id === membership.employeeId)
      : undefined;
    if (employee) {
      if (name) employee.name = name;
      if (email) employee.email = email;
      if (role) employee.role = role;
      if (status === "suspended") employee.status = "suspended";
      if (status === "active") employee.status = "active";
    }
    if (input.transferPrimary) {
      if (resultRole !== "tenant_owner" || resultStatus !== "active" || !membership.userId) {
        throw new AdminApiError("Only an active, signed-in tenant owner can be the primary owner", 409);
      }
      const tenant = store.tenants.find((row) => row.id === current.tenantId);
      if (tenant) tenant.ownerUserId = membership.userId;
    }
  } else {
    await db.transaction(async (tx) => {
      await tx
        .update(schema.tenantMemberships)
        .set({
          ...(role ? { role } : {}),
          ...(status ? { status } : {}),
          ...(email ? { email } : {}),
        })
        .where(eq(schema.tenantMemberships.id, membershipId));
      if (current.employeeId) {
        await tx
          .update(schema.employees)
          .set({
            ...(name ? { name } : {}),
            ...(email ? { email } : {}),
            ...(role ? { role } : {}),
            ...(status === "suspended" ? { status: "suspended" as const } : {}),
            ...(status === "active" ? { status: "active" as const } : {}),
          })
          .where(eq(schema.employees.id, current.employeeId));
      }
      if (input.transferPrimary) {
        const [membership] = await tx
          .select()
          .from(schema.tenantMemberships)
          .where(eq(schema.tenantMemberships.id, membershipId))
          .limit(1);
        if (!membership || membership.role !== "tenant_owner" || membership.status !== "active" || !membership.userId) {
          throw new AdminApiError("Only an active, signed-in tenant owner can be the primary owner", 409);
        }
        await tx
          .update(schema.tenants)
          .set({ ownerUserId: membership.userId })
          .where(eq(schema.tenants.id, current.tenantId));
      }
    });
  }

  await writeAudit({
    actor,
    action: "owner.update",
    targetTenantId: current.tenantId,
    targetEmail: email ?? current.email,
    details: {
      ...(name ? { name } : {}),
      ...(role ? { role } : {}),
      ...(status ? { status } : {}),
      ...(input.transferPrimary ? { transferPrimary: true } : {}),
    },
  });

  const updated = (await listOwners({})).owners.find((owner) => owner.membershipId === membershipId);
  if (!updated) throw new AdminApiError("Membership not found", 404);
  return { mode: hasDatabase() ? "postgres" : "local", owner: updated };
}

export async function deleteOwner(
  membershipId: string,
  actor: AdminActor,
): Promise<{ mode: "local" | "postgres"; deleted: boolean }> {
  const { owners } = await listOwners({});
  const current = owners.find((owner) => owner.membershipId === membershipId);
  if (!current) throw new AdminApiError("Membership not found", 404);

  if (
    current.role === "tenant_owner" &&
    current.status === "active" &&
    (await activeOwnerCount(current.tenantId, membershipId)) === 0
  ) {
    throw new AdminApiError("Cannot remove the last active tenant owner of a store", 409);
  }

  const db = getDb();
  if (!db) {
    const store = memoryStore();
    store.memberships = store.memberships.filter((row) => row.id !== membershipId);
  } else {
    await db.delete(schema.tenantMemberships).where(eq(schema.tenantMemberships.id, membershipId));
  }

  await writeAudit({
    actor,
    action: "owner.delete",
    targetTenantId: current.tenantId,
    targetEmail: current.email,
    details: { name: current.name, role: current.role },
  });

  return { mode: hasDatabase() ? "postgres" : "local", deleted: true };
}

/** Tenant labels for selectors in the admin UI. */
export async function listTenantOptions(): Promise<{ id: string; name: string }[]> {
  const { tenants } = await listTenants();
  return tenants.map((tenant) => ({ id: tenant.id, name: tenant.name }));
}

export { businessTypeLabel };
