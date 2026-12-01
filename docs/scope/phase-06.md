# Phase 6: Platform Admin Dashboard & Full Tenant / Owner CRUD (`/admin`)

> **Agent Execution Directive:** Implement this entire Phase 6 specification end-to-end across `tanawastore_POS` without pausing for confirmation. Preserve all existing Management Console (`/manage/*`), POS Terminal (`/pos`), Clerk authentication + Next.js `16.4.6` `proxy.ts` second-pass `x-clerk-*` rewrite guard, Neon PostgreSQL / Drizzle schema (`db/schema.ts`), PayMongo payments, Cloudflare R2 uploads, thermal printing, and all Phase 2–5 test suites.

---

## 1. Security, Routing & Admin Onboarding Guardrails

- **Strict Platform Admin Authorization (`lib/auth-roles.ts` & `proxy.ts`):**
  - Every `/admin(.*)` page and `/api/v1/admin/(.*)` endpoint must verify `context.isPlatformAdmin === true` (resolved server-side via `PLATFORM_ADMIN_USER_IDS` or Clerk `publicMetadata.role === "admin"`).
  - Non-admin users (`tenant_owner` and `employee`) hitting `/admin(.*)` are immediately redirected to `/manage/dash/stat`; API requests return `403 Forbidden`.
- **Admin Onboarding Bypass:**
  - If a signed-in user has `isPlatformAdmin === true` and does **not** have a store `tenant_memberships` record yet, do **not** force them through `/onboarding`—route them directly to `/admin` on sign-in.
  - If an admin *also* owns a store (like a demo store), allow seamless switching between `/admin` (**Platform Admin**) and `/manage/dash/stat` (**Store Console**).
- **Dual-Mode Persistence:**
  - Execute all Admin CRUD operations against Neon PostgreSQL (`DATABASE_URL`) via Drizzle ORM when configured, with an in-memory/`localStorage` fallback store when `DATABASE_URL` is unset so all tests run offline.

---

## 2. Milestone 1 — Admin Audit Log Schema & Admin Layout (`/admin`)

### 2.1 Drizzle Schema Addition (`db/schema.ts`)
- Add **`admin_audit_logs`** table:
  - `id`: `text("id").primaryKey()`
  - `actorUserId`: `text("actor_user_id").notNull()`
  - `actorEmail`: `text("actor_email").notNull()`
  - `action`: `text("action").notNull()` (`"tenant.create"` | `"tenant.update"` | `"tenant.delete"` | `"owner.create"` | `"owner.update"` | `"owner.delete"`)
  - `targetTenantId`: `text("target_tenant_id")`
  - `targetEmail`: `text("target_email")`
  - `details`: `jsonb("details")`
  - `createdAt`: `timestamp("created_at").defaultNow().notNull()`
- Add `status: text("status").notNull().default("active")` (`"active"` | `"suspended"`) to `tenants` in `db/schema.ts` if not already present, and block suspended tenants from opening `/pos` or syncing console state with a clear suspension banner.
- Run `pnpm run db:push` when `process.env.DATABASE_URL` is set.

### 2.2 Dedicated Admin Shell (`app/admin/layout.tsx` & `components/admin/AdminSidebar.tsx`)
Create a clean, dedicated SaaS Operator shell for `/admin/*`:
- **Navigation Links:**
  1. **`/admin`** — **Overview** (SaaS KPIs, MRR, vertical breakdown, expiring trials, recent audit log)
  2. **`/admin/tenants`** — **Tenants & Stores** (Full Store CRUD, plan & trial management, store suspension)
  3. **`/admin/owners`** — **Tenant Owners & Staff** (Full Owner/Membership CRUD, ownership transfer, role & status controls)
- **Header & Switcher:**
  - Displays `TanAwa POS • Platform Admin` badge, signed-in admin email, and a quick **`Open Store Console`** link (`/manage/dash/stat`) if the admin has a linked store.

---

## 3. Milestone 2 — Admin Executive Dashboard (`/admin`)

Upgrade `app/admin/page.tsx` and `GET /api/v1/admin/overview` to display real-time SaaS metrics aggregated across all tenants:
- **Top KPI Cards:**
  - **Total Stores** (active vs. suspended count)
  - **Active Paid Subscriptions** (`Starter`, `Pro`, `Enterprise` breakdown)
  - **Active Trials** (highlighting trials expiring within the next 7 days)
  - **Estimated Monthly Recurring Revenue (`MRR` in `₱`)** calculated from active paid plans (`Starter = ₱1,490`, `Pro = ₱3,795`, `Enterprise = ₱7,990`)
  - **Total Platform Receipts & Total Users**
- **Vertical Distribution & Expiring Trials Table:**
  - Breakdown of registered stores by `businessType` (`Café`, `Restaurant`, `Bakery`, `Fast-Casual`, `Bar`, `Retail`, `Service`).
  - Actionable **Expiring Trials & Recent Stores** list with one-click **Extend Trial (+14 days)** or **Manage Store** links.
- **Recent Admin Activity Feed:**
  - Displays the latest 10 entries from `admin_audit_logs`.

---

## 4. Milestone 3 — Full Tenant & Store CRUD (`/admin/tenants` & `/api/v1/admin/tenants`)

Build complete Create, Read, Update, and Delete capabilities for tenant stores:

### 4.1 API Endpoints
- **`GET /api/v1/admin/tenants`:**
  - Supports query filters (`search`, `plan`, `status`, `businessType`).
  - Returns all tenants enriched with primary `ownerEmail`, `ownerName`, `locationCount`, `registerCount`, `staffCount`, and `receiptCount`.
- **`POST /api/v1/admin/tenants` (Create Tenant + Provision Owner):**
  - Accepts `{ name, businessType, ownerName, ownerEmail, plan, trialDays, currency, timezone }`.
  - Runs inside a database transaction:
    1. Creates the `tenants` record (`onboardingCompleted: true`, `status: "active"`, `trialEndsAt` computed from `trialDays`, default `14`).
    2. Applies the selected industry preset (`cafe`, `restaurant`, `bakery`, `fast_casual`, `bar`, `retail`, `service`) to seed default `locations`, `registers` (with generated pairing login/password), `finance_accounts`, `positions`, `categories`, and `tenant_settings`.
    3. Creates the primary `employees` record (PIN `0000`) and `tenant_memberships` record (`role: "tenant_owner"`, normalized lowercase `email`, `status: "invited"` — which automatically binds to the client's `userId` the first time they sign in with Clerk).
    4. Appends a `"tenant.create"` entry to `admin_audit_logs`.
- **`GET /api/v1/admin/tenants/[tenantId]`:**
  - Returns full store profile, locations, registers, memberships, and recent receipt metrics.
- **`PATCH /api/v1/admin/tenants/[tenantId]` (Update Tenant):**
  - Allows updating `name`, `businessType`, `plan` (`starter` | `pro` | `enterprise`), `status` (`active` | `suspended`), `trialEndsAt`, and primary owner contact details.
  - Logs `"tenant.update"` to `admin_audit_logs`.
- **`DELETE /api/v1/admin/tenants/[tenantId]` (Delete Tenant):**
  - Requires `{ confirmName }` matching the tenant's exact `name` to prevent accidental deletion.
  - Atomically deletes all child records for `tenantId` (`receipt_items`, `receipts`, `stock_movements`, `stock_balances`, `catalog_items`, `categories`, `customers`, `customer_groups`, `finance_transactions`, `finance_accounts`, `registers`, `locations`, `employees`, `positions`, `tenant_memberships`, `tenant_settings`, and `tenants`).
  - Logs `"tenant.delete"` to `admin_audit_logs`.

### 4.2 Admin Tenants UI (`app/admin/tenants/page.tsx`)
- **Header Actions:** Search input, filters (`All Plans`, `All Statuses`, `All Industries`), and a primary **`+ Create Tenant`** button.
- **`+ Create Tenant` Modal:** Form with Store Name, Industry Preset selector, Owner Full Name, Owner Email, Subscription Plan (`Starter ₱1,490/mo`, `Pro ₱3,795/mo`, `Enterprise ₱7,990/mo`), and Trial Length (`14 days` / `30 days` / `Active Paid`).
- **Tenants Data Table & Edit Drawer:**
  - Displays Store Name & ID, Industry badge, Primary Owner (`name` + `email`), Plan badge, Trial/Billing date, Locations/Staff/Receipts counts, and `Active` / `Suspended` status pill.
  - Row actions: **Edit Store / Plan**, **Suspend / Activate**, and **Delete Store** (two-step confirmation modal requiring the user to type the store name).

---

## 5. Milestone 4 — Full Tenant Owners & Memberships CRUD (`/admin/owners` & `/api/v1/admin/owners`)

Build complete management of tenant owners and store user memberships across all tenants:

### 5.1 API Endpoints
- **`GET /api/v1/admin/owners`:**
  - Lists all `tenant_memberships` joined with `tenants.name` and `employees.name`, filterable by `role` (`tenant_owner` | `employee`), `status` (`active` | `invited` | `suspended`), and `tenantId`.
- **`POST /api/v1/admin/owners` (Add / Invite Owner or Co-Owner):**
  - Accepts `{ tenantId, name, email, role: "tenant_owner" | "employee" }`.
  - Validates that the email is not already bound to a different active tenant (enforcing the Phase 5 single-tenant lock), creates the `employees` + `tenant_memberships` records, and logs `"owner.create"`.
- **`PATCH /api/v1/admin/owners/[membershipId]` (Update Owner / Transfer Ownership):**
  - Allows updating `name`, `email`, `role` (`tenant_owner` <-> `employee`), `status` (`active` | `suspended`), or transferring primary `tenants.ownerUserId` to an active `tenant_owner` member.
  - Logs `"owner.update"`.
- **`DELETE /api/v1/admin/owners/[membershipId]` (Remove Membership):**
  - Prevents deleting the *last* active `tenant_owner` of a store unless the store itself is deleted, removes the membership record, and logs `"owner.delete"`.

### 5.2 Admin Owners UI (`app/admin/owners/page.tsx`)
- Searchable table of all **Tenant Owners & Staff Accounts** with `Name`, `Email`, `Assigned Store`, `Role` (`Owner` / `Employee`), `Clerk Linked` status (`Linked` vs. `Pending First Login`), and `Status` (`Active` / `Suspended`).
- **`+ Add Owner`** modal to assign a new owner/co-owner to any store.
- Row actions for **Edit Owner / Change Role**, **Suspend / Reactivate**, and **Remove Access**.

---

## 6. Milestone 5 — Phase 6 Verification & Automated Tests

1. **Preserve All Prior Tests:**
   - Run `pnpm run test:unit`, `pnpm run test:integration`, and `pnpm run test:e2e` and confirm 100% pass rate with zero regressions.
2. **Add Phase 6 Test Suites:**
   - **`tests/unit/admin-crud-validation.test.ts`:**
     - Verify `POST /api/v1/admin/tenants` preset seeding and owner invitation creation.
     - Verify `DELETE /api/v1/admin/tenants/[tenantId]` rejects mismatched `confirmName` and cleanly cascades deletion when confirmed.
     - Verify `DELETE /api/v1/admin/owners/[membershipId]` blocks removing the sole remaining `tenant_owner` of an active store.
   - **`tests/integration/admin-dashboard-and-crud.test.tsx`:**
     - Verify non-admin users receive `403` on all `/api/v1/admin/*` endpoints.
     - Verify an `admin` user can create a tenant + owner, update its subscription plan and status, add/update an owner membership, and delete the test tenant with audit log entries recorded.
   - **`tests/e2e/admin-console.spec.ts`:**
     - Verify `/admin` renders KPI cards and navigation, `/admin/tenants` creates and edits a store via the UI modals, and `/admin/owners` manages owner memberships.
3. **Final Type Check, Lint, Schema Push & Build:**
   - Run `pnpm exec tsc --noEmit`, `pnpm run lint`, `pnpm run db:push` (when `DATABASE_URL` is set), and `pnpm run build` and confirm zero errors.
