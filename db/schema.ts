/**
 * Phase 3 multi-tenant PostgreSQL schema (Drizzle ORM).
 *
 * Every tenant-owned table carries `tenantId` and is indexed on it. The
 * application falls back to tenant-namespaced localStorage when
 * `DATABASE_URL` is unset, so this schema is only exercised when a database
 * connection is configured.
 */
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export type TenantPlan = "mini" | "business" | "pro";
export type TenantStatus = "active" | "suspended";
export type MembershipRole = "tenant_owner" | "employee";
export type MembershipStatus = "active" | "invited" | "suspended";
export type EmployeeStatus = "active" | "suspended";
export type PositionAccessLevel = "none" | "view" | "full";
export type PositionSectionKey =
  | "reports"
  | "finances"
  | "menu"
  | "inventory"
  | "marketing"
  | "accessSettings"
  | "accountSettings"
  | "securitySettings";
export type PositionPosPermissions = {
  posAccess: boolean;
  editAllOrders: boolean;
  orderAdministration: boolean;
};
export type PositionConsolePermissions = Record<PositionSectionKey, PositionAccessLevel>;
export type PositionIntegrationsPermissions = {
  appInstallation: boolean;
  courier: boolean;
};

/** Default console matrix for a position with no management access. */
export const NO_CONSOLE_PERMISSIONS: PositionConsolePermissions = {
  reports: "none",
  finances: "none",
  menu: "none",
  inventory: "none",
  marketing: "none",
  accessSettings: "none",
  accountSettings: "none",
  securitySettings: "none",
};

/** Default POS rights shipped with every new position. */
export const NO_POS_PERMISSIONS: PositionPosPermissions = {
  posAccess: false,
  editAllOrders: false,
  orderAdministration: false,
};

export type TenantSettingsPayload = Record<string, unknown>;

/** `tenant_settings.general` keys used by Settings → General. */
export type TenantGeneralSettings = TenantSettingsPayload & {
  logoUrl?: string;
  tin?: string;
};

/** `tenant_settings.receipt` keys used by Settings → Receipt. */
export type TenantReceiptSettings = TenantSettingsPayload & {
  paperWidth?: "58mm" | "80mm";
};

export type CategoryType = "product" | "ingredient";
export type CatalogItemType = "product" | "dish" | "preparation" | "ingredient";
export type StockMovementType =
  | "supply"
  | "sale_deduction"
  | "refund_restore"
  | "write_off"
  | "transfer"
  | "inventory_check";
export type FinanceAccountType = "cash" | "bank" | "safe";
export type FinanceTransactionType = "income" | "expense" | "transfer";
export type ReceiptStatus = "open" | "closed" | "refunded";

export const tenants = pgTable(
  "tenants",
  {
    id: text("id").primaryKey(),
    clerkOrgId: text("clerk_org_id"),
    ownerUserId: text("owner_user_id"),
    name: text("name").notNull(),
    businessType: text("business_type").notNull().default("cafe"),
    currency: text("currency").notNull().default("PHP"),
    timezone: text("timezone").notNull().default("(+08:00) — Asia/Manila"),
    onboardingCompleted: boolean("onboarding_completed").notNull().default(false),
    plan: text("plan").$type<TenantPlan>().notNull().default("mini"),
    /** Admin console can suspend a store without deleting its data. */
    status: text("status").$type<TenantStatus>().notNull().default("active"),
    trialEndsAt: timestamp("trial_ends_at", { withTimezone: true }),
    /** Set by the PayMongo webhook function once a plan invoice is paid. */
    subscriptionStatus: text("subscription_status").notNull().default("trialing"),
    currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("tenants_clerk_org_idx").on(table.clerkOrgId)],
);

export const locations = pgTable(
  "locations",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull(),
    name: text("name").notNull(),
    address: text("address").notNull().default(""),
    registerLogin: text("register_login"),
    workingTimeStart: text("working_time_start").notNull().default("10:00"),
    workingTimeEnd: text("working_time_end").notNull().default("23:00"),
    is247: boolean("is_247").notNull().default(false),
    bankAccountId: text("bank_account_id"),
    cashAccountId: text("cash_account_id"),
    safeAccountId: text("safe_account_id"),
    storageLocationIds: jsonb("storage_location_ids").$type<string[]>().notNull().default([]),
  },
  (table) => [index("locations_tenant_idx").on(table.tenantId)],
);

export const registers = pgTable(
  "registers",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull(),
    locationId: text("location_id").notNull(),
    title: text("title").notNull(),
    type: text("type").notNull().default("Standard"),
    login: text("login").notNull(),
    passwordHash: text("password_hash").notNull(),
    deviceTokenHash: text("device_token_hash"),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("registers_login_idx").on(table.login),
    index("registers_tenant_idx").on(table.tenantId),
  ],
);

export const positions = pgTable(
  "positions",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull(),
    title: text("title").notNull(),
    color: text("color").notNull().default("#0077FF"),
    /** Owner is a locked system role and cannot be deleted or edited. */
    isSystem: boolean("is_system").notNull().default(false),
    posPermissions: jsonb("pos_permissions").$type<PositionPosPermissions>().notNull().default(NO_POS_PERMISSIONS),
    consolePermissions: jsonb("console_permissions").$type<PositionConsolePermissions>().notNull().default(NO_CONSOLE_PERMISSIONS),
    integrationsPermissions: jsonb("integrations_permissions").$type<PositionIntegrationsPermissions>().notNull().default({ appInstallation: false, courier: false }),
    /** Flat `PermissionFlag` mirror consumed by server RBAC. */
    permissions: jsonb("permissions").$type<Record<string, boolean>>().notNull().default({}),
  },
  (table) => [index("positions_tenant_idx").on(table.tenantId)],
);

export const employees = pgTable(
  "employees",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull(),
    clerkUserId: text("clerk_user_id"),
    name: text("name").notNull(),
    phone: text("phone"),
    /** Console login email; PIN-only register staff may omit it. */
    email: text("email"),
    /** Display login shown in Access → Employees (email or username). */
    login: text("login"),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    /** Mirrors the tenant membership role for PIN/console gating. */
    role: text("role").$type<MembershipRole>().notNull().default("employee"),
    status: text("status").$type<EmployeeStatus>().notNull().default("active"),
    pin: text("pin").notNull().default("0000"),
    positionId: text("position_id"),
    hourlyRate: numeric("hourly_rate", { precision: 12, scale: 2 }),
    shiftRate: numeric("shift_rate", { precision: 12, scale: 2 }),
    monthlySalary: numeric("monthly_salary", { precision: 12, scale: 2 }),
    commissionRules: jsonb("commission_rules").$type<Record<string, unknown>>().notNull().default({}),
  },
  (table) => [
    index("employees_tenant_idx").on(table.tenantId),
    index("employees_email_idx").on(table.email),
  ],
);

/**
 * One row per user ↔ tenant binding. Invited employees have a null `userId`
 * until their first sign-in, when the email claim claims the invitation.
 */
export const tenantMemberships = pgTable(
  "tenant_memberships",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull(),
    userId: text("user_id"),
    email: text("email").notNull(),
    role: text("role").$type<MembershipRole>().notNull().default("employee"),
    employeeId: text("employee_id"),
    status: text("status").$type<MembershipStatus>().notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("tenant_memberships_tenant_idx").on(table.tenantId),
    index("tenant_memberships_user_idx").on(table.userId),
    index("tenant_memberships_email_idx").on(table.email),
    uniqueIndex("tenant_memberships_tenant_email_idx").on(table.tenantId, table.email),
  ],
);

export const categories = pgTable(
  "categories",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull(),
    type: text("type").$type<CategoryType>().notNull().default("product"),
    name: text("name").notNull(),
    parentId: text("parent_id"),
  },
  (table) => [index("categories_tenant_idx").on(table.tenantId)],
);

export const catalogItems = pgTable(
  "catalog_items",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull(),
    itemType: text("item_type").$type<CatalogItemType>().notNull().default("product"),
    categoryId: text("category_id"),
    stationId: text("station_id"),
    name: text("name").notNull(),
    sku: text("sku"),
    barcode: text("barcode"),
    unit: text("unit").notNull().default("pcs"),
    price: numeric("price", { precision: 12, scale: 2 }).notNull().default("0"),
    cost: numeric("cost", { precision: 12, scale: 2 }).notNull().default("0"),
    recipe: jsonb("recipe").$type<Record<string, unknown>[]>().notNull().default([]),
    trackStock: boolean("track_stock").notNull().default(false),
    /** Public R2 URL (or local data URL) of the product/dish photo. */
    imageUrl: text("image_url"),
  },
  (table) => [index("catalog_items_tenant_idx").on(table.tenantId)],
);

export const stockBalances = pgTable(
  "stock_balances",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull(),
    storageId: text("storage_id").notNull(),
    itemId: text("item_id").notNull(),
    quantity: numeric("quantity", { precision: 14, scale: 4 }).notNull().default("0"),
    avgCost: numeric("avg_cost", { precision: 14, scale: 4 }).notNull().default("0"),
    minLimit: numeric("min_limit", { precision: 14, scale: 4 }).notNull().default("0"),
  },
  (table) => [index("stock_balances_tenant_idx").on(table.tenantId)],
);

export const stockMovements = pgTable(
  "stock_movements",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull(),
    storageId: text("storage_id"),
    itemId: text("item_id").notNull(),
    movementType: text("movement_type").$type<StockMovementType>().notNull(),
    quantityDelta: numeric("quantity_delta", { precision: 14, scale: 4 }).notNull(),
    unitCost: numeric("unit_cost", { precision: 14, scale: 4 }).notNull().default("0"),
    referenceId: text("reference_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("stock_movements_tenant_idx").on(table.tenantId)],
);

export const customerGroups = pgTable(
  "customer_groups",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull(),
    name: text("name").notNull(),
    discountPercent: numeric("discount_percent", { precision: 6, scale: 2 }).notNull().default("0"),
    cashbackPercent: numeric("cashback_percent", { precision: 6, scale: 2 }).notNull().default("0"),
    thresholdAmount: numeric("threshold_amount", { precision: 12, scale: 2 }).notNull().default("0"),
  },
  (table) => [index("customer_groups_tenant_idx").on(table.tenantId)],
);

export const customers = pgTable(
  "customers",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull(),
    name: text("name").notNull(),
    phone: text("phone"),
    email: text("email"),
    gender: text("gender"),
    groupId: text("group_id"),
    bonusBalance: numeric("bonus_balance", { precision: 12, scale: 2 }).notNull().default("0"),
    totalSpent: numeric("total_spent", { precision: 14, scale: 2 }).notNull().default("0"),
  },
  (table) => [index("customers_tenant_idx").on(table.tenantId)],
);

export const receipts = pgTable(
  "receipts",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull(),
    locationId: text("location_id"),
    registerId: text("register_id"),
    receiptNumber: integer("receipt_number").notNull(),
    clientMutationId: text("client_mutation_id"),
    status: text("status").$type<ReceiptStatus>().notNull().default("closed"),
    orderSource: text("order_source"),
    tableLabel: text("table_label"),
    customerId: text("customer_id"),
    employeeId: text("employee_id"),
    subtotal: numeric("subtotal", { precision: 14, scale: 2 }).notNull().default("0"),
    discountTotal: numeric("discount_total", { precision: 14, scale: 2 }).notNull().default("0"),
    serviceCharge: numeric("service_charge", { precision: 14, scale: 2 }).notNull().default("0"),
    taxTotal: numeric("tax_total", { precision: 14, scale: 2 }).notNull().default("0"),
    total: numeric("total", { precision: 14, scale: 2 }).notNull().default("0"),
    profit: numeric("profit", { precision: 14, scale: 2 }).notNull().default("0"),
    paymentMethod: text("payment_method"),
    comment: text("comment"),
    openedAt: timestamp("opened_at", { withTimezone: true }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
  },
  (table) => [
    index("receipts_tenant_idx").on(table.tenantId),
    uniqueIndex("receipts_tenant_mutation_idx").on(table.tenantId, table.clientMutationId),
  ],
);

export const receiptItems = pgTable(
  "receipt_items",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull(),
    receiptId: text("receipt_id").notNull(),
    itemId: text("item_id"),
    name: text("name").notNull(),
    quantity: numeric("quantity", { precision: 14, scale: 4 }).notNull().default("1"),
    unitPrice: numeric("unit_price", { precision: 14, scale: 2 }).notNull().default("0"),
    unitCost: numeric("unit_cost", { precision: 14, scale: 2 }).notNull().default("0"),
    discountAmount: numeric("discount_amount", { precision: 14, scale: 2 }).notNull().default("0"),
    subtotal: numeric("subtotal", { precision: 14, scale: 2 }).notNull().default("0"),
  },
  (table) => [index("receipt_items_tenant_idx").on(table.tenantId)],
);

export const financeAccounts = pgTable(
  "finance_accounts",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull(),
    name: text("name").notNull(),
    type: text("type").$type<FinanceAccountType>().notNull().default("cash"),
    balance: numeric("balance", { precision: 14, scale: 2 }).notNull().default("0"),
  },
  (table) => [index("finance_accounts_tenant_idx").on(table.tenantId)],
);

export const financeTransactions = pgTable(
  "finance_transactions",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull(),
    accountId: text("account_id").notNull(),
    type: text("type").$type<FinanceTransactionType>().notNull(),
    category: text("category").notNull(),
    amount: numeric("amount", { precision: 14, scale: 2 }).notNull().default("0"),
    description: text("description"),
    receiptId: text("receipt_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("finance_transactions_tenant_idx").on(table.tenantId)],
);

export const userSessions = pgTable(
  "user_sessions",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull(),
    employeeId: text("employee_id"),
    user: text("user").notNull(),
    device: text("device").notNull().default("POS terminal"),
    browser: text("browser").notNull().default(""),
    ip: text("ip").notNull().default(""),
    loginAt: timestamp("login_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("user_sessions_tenant_idx").on(table.tenantId)],
);

export type KitchenTicketStatus = "queued" | "preparing" | "ready" | "served";

export const kitchenTickets = pgTable(
  "kitchen_tickets",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull(),
    receiptNumber: integer("receipt_number").notNull(),
    tableLabel: text("table_label").notNull(),
    station: text("station").notNull(),
    status: text("status").$type<KitchenTicketStatus>().notNull().default("queued"),
    orderSource: text("order_source"),
    comment: text("comment"),
    items: jsonb("items").$type<{ name: string; qty: number }[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [
    index("kitchen_tickets_tenant_idx").on(table.tenantId),
    index("kitchen_tickets_status_idx").on(table.tenantId, table.status),
  ],
);

export const invoices = pgTable(
  "invoices",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull(),
    number: text("number").notNull(),
    plan: text("plan").$type<TenantPlan>().notNull().default("mini"),
    amount: numeric("amount", { precision: 14, scale: 2 }).notNull().default("0"),
    currency: text("currency").notNull().default("PHP"),
    status: text("status").notNull().default("paid"),
    provider: text("provider").notNull().default("paymongo"),
    providerReference: text("provider_reference"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("invoices_tenant_idx").on(table.tenantId),
    uniqueIndex("invoices_tenant_number_idx").on(table.tenantId, table.number),
  ],
);

export type AdminAuditAction =
  | "tenant.create"
  | "tenant.update"
  | "tenant.delete"
  | "owner.create"
  | "owner.update"
  | "owner.delete";

/** Immutable trail of every platform-admin mutation. */
export const adminAuditLogs = pgTable(
  "admin_audit_logs",
  {
    id: text("id").primaryKey(),
    actorUserId: text("actor_user_id").notNull(),
    actorEmail: text("actor_email").notNull(),
    action: text("action").$type<AdminAuditAction>().notNull(),
    targetTenantId: text("target_tenant_id"),
    targetEmail: text("target_email"),
    details: jsonb("details").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("admin_audit_logs_created_idx").on(table.createdAt)],
);

export const tenantSettings = pgTable("tenant_settings", {
  tenantId: text("tenant_id").primaryKey(),
  general: jsonb("general").$type<TenantGeneralSettings>().notNull().default({}),
  delivery: jsonb("delivery").$type<TenantSettingsPayload>().notNull().default({}),
  security: jsonb("security").$type<TenantSettingsPayload>().notNull().default({}),
  receipt: jsonb("receipt").$type<TenantReceiptSettings>().notNull().default({}),
  loyalty: jsonb("loyalty").$type<TenantSettingsPayload>().notNull().default({}),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type Tenant = typeof tenants.$inferSelect;
export type TenantMembershipRow = typeof tenantMemberships.$inferSelect;
export type PositionRow = typeof positions.$inferSelect;
export type EmployeeRow = typeof employees.$inferSelect;
export type UserSessionRow = typeof userSessions.$inferSelect;
export type NewTenant = typeof tenants.$inferInsert;
export type LocationRow = typeof locations.$inferSelect;
export type RegisterRow = typeof registers.$inferSelect;
export type ReceiptRow = typeof receipts.$inferSelect;
export type KitchenTicketRow = typeof kitchenTickets.$inferSelect;
export type InvoiceRow = typeof invoices.$inferSelect;
export type AdminAuditLogRow = typeof adminAuditLogs.$inferSelect;
