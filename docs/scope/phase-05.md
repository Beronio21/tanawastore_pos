# Phase 5: Single-Tenant Lock (Remove Organization Switcher) & 3-Tier Role-Based Access Control (`admin`, `tenant_owner`, `employee`)

> **Agent Execution Directive:** Implement this entire Phase 5 specification end-to-end across `tanawastore_POS` without pausing for confirmation. Preserve all existing Management Console (`/manage/*`), POS Terminal (`/pos`), Clerk authentication + Next.js `16.4.6` `proxy.ts` second-pass `x-clerk-*` rewrite guard, Neon PostgreSQL / Drizzle schema (`db/schema.ts`), PayMongo payments, Cloudflare R2 uploads, thermal printing, and all Phase 2–4 test suites.

---

## 1. Security & Architecture Objectives

1. **Eliminate Cross-Organization Access (`<OrganizationSwitcher/>` Removal):**
   - Remove Clerk's `<OrganizationSwitcher/>` (`My Organization ⌄`) from `components/Sidebar.tsx` and disable client-side organization switching across the entire app.
   - Bind every signed-in user strictly to **one active tenant** resolved on the server from PostgreSQL (`tenant_memberships`), never from client headers, URL parameters, or Clerk org switching.
2. **Enforce a Clear 3-Tier User Role Model (`admin`, `tenant_owner`, `employee`):**
   - **`admin` (Platform SaaS Admin):** System-wide operator role (configured via `PLATFORM_ADMIN_USER_IDS` env var or Clerk `publicMetadata.role === "admin"`). Accesses `/admin` to view and manage all tenants, subscription plans, and store statuses.
   - **`tenant_owner` (Store / Business Owner):** Full administrative control over their single store (`Reports`, `Finances`, `Menu`, `Inventory`, `Marketing`, `Access`, `Applications`, `Settings`, `Billing`), employee management, and POS overrides.
   - **`employee` (Store Staff — Manager, Cashier, Barista, Kitchen):** Scoped strictly to their assigned tenant and filtered by their `Position` permissions (`canViewReports`, `canViewFinances`, `canEditMenu`, `canManageInventory`, `canManageMarketing`, `canManageAccess`, `canEditSettings`, `canRefundOrders`, `canApplyDiscounts`). Invited employees automatically join their employer's tenant upon sign-in instead of creating a new store via `/onboarding`.

---

## 2. Milestone 1 — Database Schema & Server Tenant/Role Resolver

### 2.1 Drizzle Schema Additions (`db/schema.ts`)
- Add a **`tenant_memberships`** table:
  - `id`: `text("id").primaryKey()`
  - `tenantId`: `text("tenant_id").notNull()` (indexed)
  - `userId`: `text("user_id")` (nullable until an invited employee signs in for the first time; indexed)
  - `email`: `text("email").notNull()` (lowercase normalized, indexed for automatic invite claiming)
  - `role`: `text("role").notNull()` (`"tenant_owner"` | `"employee"`)
  - `employeeId`: `text("employee_id")` (links to `employees.id` for PIN, position, and payroll mapping)
  - `status`: `text("status").notNull().default("active")` (`"active"` | `"invited"` | `"suspended"`)
  - `createdAt`: `timestamp("created_at").defaultNow().notNull()`
- Add `email: text("email")` and `role: text("role").default("employee")` to `employees` in `db/schema.ts`.
- If `process.env.DATABASE_URL` is configured, run `pnpm run db:push` after updating `db/schema.ts`.

### 2.2 Strict Single-Tenant & Role Resolver (`lib/tenant.ts` & `lib/auth-roles.ts`)
Upgrade `getServerTenantContext()` so it resolves user identity and role deterministically:
1. **Platform Admin Check (`isPlatformAdmin`):**
   - Returns `true` if `userId` is included in `process.env.PLATFORM_ADMIN_USER_IDS` (comma-separated Clerk user IDs) or if Clerk `sessionClaims?.metadata?.role === "admin"`.
2. **Membership Lookup (Database or Local Fallback):**
   - Look up an active/invited `tenant_memberships` row by `userId` first, then by the signed-in user's primary verified `email`.
   - If an `"invited"` membership matches by `email`, automatically bind `userId`, set `status = "active"`, and link `employees.clerkUserId = userId` so the employee immediately enters their employer's store without seeing `/onboarding`.
   - For legacy owners who already have a `tenants` row (`ownerUserId === userId`) without a `tenant_memberships` row yet, auto-create their `role: "tenant_owner"` membership record seamlessly.
   - Never fall back to Clerk `orgId` switching; each user resolves to a single `tenantId` (`tenant.id` or `personal_${userId}` in offline/local mode).
3. **Resolved Context Shape:**
   - Return `{ userId, email, tenantId, tenantName, role: "admin" | "tenant_owner" | "employee", isPlatformAdmin, employeeId, positionId, permissions }`.
   - When `role === "tenant_owner"`, all position permission booleans evaluate to `true`.
   - When `role === "employee"`, permissions evaluate strictly from their assigned `positions.permissions` row (defaulting to least-privilege cashier permissions if no position is assigned).

---

## 3. Milestone 2 — Remove `My Organization` & Display Store + Role Badge in Sidebar

### 3.1 Update `components/Sidebar.tsx`
- **Remove `<OrganizationSwitcher/>`:** Completely remove the `My Organization ⌄` Clerk organization switcher component and any `useOrganization` / `useOrganizationList` hooks from `components/Sidebar.tsx`.
- **Replace with Static Store & Role Card:**
  - Directly beneath the orange `T` `TanAwa POS` header, render a clean, non-clickable store badge displaying:
    - **Store Name** (e.g., `TanAwa Café` from active tenant state)
    - **Role Pill:** Color-coded badge showing **`Owner`** (`tenant_owner`), **`Employee`** / Position Title (e.g., `Cashier` / `Manager` for `employee`), or **`Admin`** (`admin`).
  - If `isPlatformAdmin === true`, show a **`Platform Admin`** link in the sidebar footer to jump to `/admin`.
- **Role-Filtered Navigation:**
  - Hide sidebar navigation groups that an `employee` does not have permission to access (e.g., hide `Finances`, `Access`, `Settings`, `Marketing`, or `Reports` when the corresponding `Position` permission is `false`).
  - Keep strict single-section accordion behavior (`openGroup: string | null`) and auto-close dropdowns when navigating to top-level routes.

---

## 4. Milestone 3 — Employee Invitation, Role Assignment & Position Permissions (`Access`)

### 4.1 Upgrade `Access -> Employees` (`app/manage/access/pos/page.tsx` & `app/manage/access/pos/[id]/page.tsx`)
- Only `tenant_owner` (or `employee` with `canManageAccess === true`) can create or edit staff accounts.
- Add the following fields to the Employee create/edit form:
  - **Full Name**
  - **Login Email** (optional for PIN-only register staff; required if the employee will sign in to the Management Console or POS via Clerk)
  - **System Role:** Radio/select for **`Employee`** (`employee`) vs. **`Co-Owner / Tenant Owner`** (`tenant_owner`)
  - **Position:** Dropdown linked to `Access -> Positions` (e.g., `Manager`, `Cashier`, `Barista`, `Kitchen Staff`)
  - **4-Digit POS PIN:** Validated 4-digit PIN unique within the tenant
  - **Status:** `Active` or `Suspended` (suspending immediately blocks both Clerk console access and POS PIN unlock)
- Saving an employee with an email upserts a `tenant_memberships` record (`status: "invited"` if they haven't signed in yet, or `"active"` if already linked) and persists to PostgreSQL via `POST /api/v1/state/sync` (or dedicated `POST /api/v1/access/members`).

### 4.2 Onboarding Guard for Invited Employees (`app/onboarding/page.tsx` & `proxy.ts`)
- Update `/api/v1/bootstrap` and `/onboarding`:
  - If a signed-in user already belongs to a tenant as an `employee` (via `tenant_memberships`), block `/onboarding` and redirect directly to `/manage/dash/stat` (or `/pos` if their position only permits POS terminal access).
  - Only brand-new users with **zero** `tenant_memberships` rows can complete `/onboarding` to create a new store as `tenant_owner`.

---

## 5. Milestone 4 — Platform Admin Console (`/admin`)

Create `app/admin/page.tsx` and `app/api/v1/admin/tenants/route.ts` for SaaS operator oversight:
- **Strict Access Control:**
  - In `proxy.ts` and `app/admin/page.tsx` / `GET /api/v1/admin/tenants`, check `isPlatformAdmin`. Non-admin users (`tenant_owner` and `employee`) are immediately redirected to `/manage/dash/stat` (and API calls return `403 Forbidden`).
- **Admin Dashboard Features:**
  - Summary KPI cards: **Total Tenants**, **Active Trials**, **Paid Subscriptions**, and **Total Employees**.
  - Searchable **Tenants Table** showing `Business Name`, `Business Type`, `Owner Email`, `Plan` (`Starter`, `Pro`, `Enterprise`), `Locations / Staff Count`, `Trial Ends`, and `Status`.
  - Quick admin actions per tenant: **Change Plan** (`starter` / `pro` / `enterprise`) and **Suspend / Activate Store**.

---

## 6. Milestone 5 — Server-Side RBAC & Cross-Tenant API Enforcement

Create a reusable API guard helper `requireTenantPermission(permissionKey?)` in `lib/auth-roles.ts` and apply it across all `app/api/v1/*` routes:
- **Cross-Tenant Block:**
  - Strip or reject any client-supplied `tenantId` in request bodies/query strings if it differs from the server-resolved `context.tenantId` (`403 Forbidden: Cross-tenant access denied`).
- **Endpoint Permission Mapping:**
  - `POST /api/v1/state/sync` & `POST /api/v1/uploads`: Validate that `employee` users only mutate slices permitted by their `Position` (e.g., `canEditMenu`, `canManageInventory`, `canManageAccess`, `canEditSettings`); `tenant_owner` can mutate all slices.
  - `POST /api/v1/receipts/sync`: Enforce `canRefundOrders` when a receipt mutation has `status === "refunded"` unless authorized by an owner/manager PIN override.
  - `POST /api/v1/pos/pair`: Only `tenant_owner` or `employee` with `canManageAccess` can pair a new tablet register.

---

## 7. Milestone 6 — Phase 5 Verification & Automated Tests

1. **Preserve All Prior Tests:**
   - Run `pnpm run test:unit`, `pnpm run test:integration`, and `pnpm run test:e2e` and verify 100% pass rate with zero regressions.
2. **Add Phase 5 Test Suites:**
   - **`tests/unit/roles-and-tenant-lock.test.ts`:**
     - Verify `getServerTenantContext()` resolves `admin`, `tenant_owner`, and `employee` roles deterministically without Clerk org switching.
     - Verify invited `employee` email claim binds to the employer's `tenantId` and inherits `Position` permissions.
     - Verify cross-tenant `tenantId` mismatch throws/returns `403 Forbidden`.
   - **`tests/integration/rbac-and-admin-isolation.test.tsx`:**
     - Verify `Sidebar` renders no `OrganizationSwitcher` (`My Organization` is absent), displays the active store + role badge, and hides unauthorized sections for a restricted `Cashier` employee.
     - Verify `/api/v1/admin/tenants` returns `403` for `tenant_owner` and `employee`, and `200` for `admin`.
   - **`tests/e2e/roles-and-no-org-switcher.spec.ts`:**
     - Verify `/manage/dash/stat` never renders `My Organization`, verify adding an employee with role + position in `Access -> Employees`, and verify POS PIN permission enforcement.
3. **Final Type Check, Lint, Schema Push & Build:**
   - Run `pnpm exec tsc --noEmit`, `pnpm run lint`, `pnpm run db:push` (when `DATABASE_URL` is set), and `pnpm run build` and confirm zero errors.
