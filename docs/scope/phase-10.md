# Phase 10 — Owner Clerk Identity Sync, Streamlined Staff Creation, Position RBAC Enforcement & POS 4-Digit PIN Lock Screen

## Objective
Upgrade TanAwa POS access control and point-of-sale staff authentication so that:
1. The store **Owner** row in `/manage/access/employees` displays the signed-in Clerk user's real name and email address instead of the store slug placeholder (`kape`).
2. Adding an employee uses a streamlined 4-field Poster-style form (`First and last name`, `Phone number`, `Position`, and conditional `4-digit PIN code for the Point of Sale`) with live position-access helper text.
3. Position permissions (`Manager`, `Marketer`, `Hall manager`, `Owner`, `Storekeeper`, `Waiter`, plus custom positions) persist to Neon PostgreSQL and actively enforce both back-office route/sidebar access (`/manage/*`) and POS register capabilities (`/pos`).
4. Opening `/pos` presents a **4-digit PIN lock screen** showing the store/register context so cashiers and waiters unlock the terminal with their assigned PIN and operate under their own name and position permissions.

---

## 1. Owner Clerk Identity Sync (`/manage/access/employees` & Bootstrap)
- **Root Cause:** Currently, tenant initialization seeds the Owner employee record using the store slug (`kape`) for both `name` and `login` instead of syncing the authenticated Clerk user's profile (`fullName` / `firstName + lastName` and primary `emailAddress`).
- **Implementation:**
  1. **Bootstrap & Sync (`app/api/v1/bootstrap/route.ts` & `lib/server/tenant-bootstrap.ts`):**
     - Read the authenticated Clerk user via `currentUser()` (or Clerk session claims) during bootstrap and when loading `/manage/access/employees`.
     - If the tenant's primary `Owner` employee record still has placeholder values (`login === storeSlug` or missing `@`), or whenever the signed-in Clerk owner's name/email updates, sync:
       - `name`: Clerk `fullName` (fallback to primary email prefix if `fullName` is empty).
       - `login` / `email`: Clerk primary email address (e.g., `2201107938@student.buksu.edu.ph`).
       - `phone`: Clerk primary phone number if set (otherwise `—`).
       - `lastLoginAt`: update timestamp on session bootstrap.
  2. **Employees Table (`app/(console)/manage/access/employees/page.tsx`):**
     - Ensure the **Login** column renders the real email address for the Owner (and email/username for invited back-office staff, or `POS PIN only` badge when created without back-office email), alongside **Name**, **Phone number**, **PIN** (`0000` default for Owner), **Position** (with color dot), **Status**, and **Last login date**.

---

## 2. Streamlined "Add Employee" Experience (`/manage/access/employees` & `/manage/access/staff/add`)
- **UI & UX Simplification:**
  - Replace the overloaded 7-field dark modal with a clean, lightweight **4-field form** matching TanAwa's light console aesthetic (accessible both via the **Add** button modal or `/manage/access/staff/add`):
    1. **First and last name** (required text input, e.g., `Juan Dela Cruz`).
    2. **Phone number** (optional phone input with `+63 9XX XXX XXXX` placeholder).
    3. **Position** (dropdown populated from the store's `positions` table: `Waiter`, `Hall manager`, `Storekeeper`, `Marketer`, `Manager`, etc.).
       - Directly beneath the **Position** select, display a dynamic muted helper caption summarizing that position's access rights (e.g., `POS access` for Waiter, `Menu, Inventory` for Storekeeper, `Full access` for Manager).
    4. **PIN code for the Point of Sale** (4-digit numeric input, `maxLength={4}`, auto-validated for uniqueness within the store; shown whenever the selected position has `posAccess === true`).
  - Keep optional back-office email invitation collapsed under an expandable **"Invite to Management Console (optional)"** toggle (or handled via the **Invitations** tab) so adding floor/POS staff takes under 10 seconds.
- **Validation & API (`POST /api/v1/employees` / state sync):**
  - Enforce unique 4-digit PINs per tenant (`409` / inline field error `"This 4-digit PIN is already assigned to [Employee Name]"`).
  - Default `status` to `"Active"` and derive system role automatically from the chosen `positionId`.

---

## 3. Position Permissions Backend & Role-Based Access Control (RBAC)
- **Database & Schema (`db/schema.ts` & Neon PostgreSQL):**
  - Ensure `positions` persists structured permission JSON/columns per tenant:
    - `id`, `tenantId`, `title`, `color`, `isSystem` (`Owner` locked from deletion)
    - `posPermissions`: `{ posAccess: boolean, editAllOrders: boolean, orderAdministration: boolean }`
    - `consolePermissions`: record mapping each section key (`reports`, `finances`, `menu`, `inventory`, `marketing`, `access`, `accountSettings`, `securitySettings`) to `"none" | "view" | "full"`
    - `integrationsPermissions`: `{ appInstallation: boolean, courier: boolean }`
  - Seed default presets when missing:
    - **Owner / Manager:** `posAccess: true`, `editAllOrders: true`, `orderAdministration: true`, all console sections `"full"`.
    - **Hall manager:** `posAccess: true`, `editAllOrders: true`, `orderAdministration: true`, console sections `"none"`.
    - **Waiter:** `posAccess: true`, `editAllOrders: false`, `orderAdministration: false`, all console sections `"none"`.
    - **Storekeeper:** `posAccess: false`, `menu: "full"`, `inventory: "full"`, other console sections `"none"`.
    - **Marketer:** `posAccess: false`, `reports: "view"`, `marketing: "full"`, other console sections `"none"`.
- **Position Editor (`app/(console)/manage/access/positions/[slug]/page.tsx`):**
  - Wire **Save** (`PATCH /api/v1/positions/[id]`) to persist all checkboxes and radio matrix selections to Neon PostgreSQL and reflect the updated summary string in the `/manage/access/positions` listing table (`Full access`, `POS access`, `Menu, Inventory`, etc.).
- **Active Enforcement (Console + API + POS):**
  - **Console Sidebar & Route Guard (`components/console/Sidebar.tsx`, `ConsoleShell.tsx`):**
    - Resolve the active user's effective position permissions (Owner Clerk user defaults to `Owner` full access; linked staff members use their assigned `Position`).
    - Hide sidebar sections where `consolePermissions[section] === "none"`.
    - If a user navigates directly to a restricted `/manage/*` URL, redirect to their first allowed section (or `/pos` if `posAccess` is true and all console sections are `"none"`), or show a clean **"Access Restricted"** state.
    - When a section is `"view"`, disable create/edit/delete mutation buttons and block `POST`/`PATCH`/`DELETE` API writes with `403 Forbidden`.
  - **POS Action Enforcement (`/pos`):**
    - Hide or disable voiding/editing other staff members' open orders unless `posPermissions.editAllOrders` is `true`.
    - Hide or disable shift/register administration actions (cash drawer open/close, refund approvals) unless `posPermissions.orderAdministration` is `true`.

---

## 4. POS 4-Digit PIN Lock Screen (`/pos`)
- **Behavior & User Flow:**
  - Opening `/pos` (from the **Open POS** sidebar button or direct URL) checks for an active unlocked terminal staff session in `sessionStorage` (`tanawa_pos_staff_session_${tenantId}`).
  - When locked (default on fresh open or when clicking **Lock Register** / **Switch Cashier**), render a full-screen **TanAwa POS PIN Lock Screen**:
    - **Center:** TanAwa brand mark + **"TanAwa POS"** title + subtitle **"Enter your 4-digit PIN to unlock register"**, 4 circular PIN progress dots (shaking briefly with an inline error `"Invalid PIN or no POS access"` on mismatch), and a tactile circular numeric keypad (`1–9`, `Clear`, `0`, `Backspace`) that also supports physical keyboard number input (`0–9`, `Backspace`, `Escape`).
    - **Bottom-Left Footer:** Store & register context (`{storeName}` / `Register in "{storeName}"` / `Store ID: {shortCode}`).
    - **Bottom-Right / Top-Right Quick Link:** Subtle `"← Back to Console"` link for back-office managers.
- **PIN Verification (`POST /api/v1/pos/unlock`):**
  - Validate the 4-digit PIN against active employees in the current tenant.
  - Reject employees whose assigned position has `posPermissions.posAccess === false` with `"This position does not have POS access"`.
  - On match, record a login/unlock entry in `user_sessions` (visible under `/manage/access/user-sessions`), store the active POS operator (`employeeId`, `name`, `positionTitle`, `posPermissions`) in session state, and unlock the register immediately.
- **Active Cashier Bar & Lock Control on `/pos`:**
  - Display the unlocked operator's name and position badge (e.g., `Philip Venje Beronio · Owner` or `Maria · Waiter`) in the `/pos` top bar alongside a **Lock / Switch Staff** button that clears the active POS session and returns immediately to the 4-digit PIN screen.

---

## 5. Verification & Acceptance Criteria
1. **Owner Sync:** Signing in as the store owner shows the Clerk user's real full name and email address in `/manage/access/employees`.
2. **Add Employee Flow:** Clicking **Add** on `/manage/access/employees` opens the 4-field form (`First and last name`, `Phone number`, `Position` with dynamic access subtitle, `4-digit PIN`), prevents duplicate PINs, and persists the new employee to Neon PostgreSQL.
3. **Position RBAC:** Editing a position's permissions (e.g., setting `Storekeeper` to `Menu: Full access, Inventory: Full access` and everything else `Without access`) persists across reloads and enforces section visibility and write permissions.
4. **POS PIN Lock Screen:** Opening `/pos` displays the 4-digit keypad lock screen with the store name in the bottom-left; entering `0000` (Owner) or a Waiter's 4-digit PIN unlocks the register under that employee's name and enforces their position's POS capabilities; clicking **Lock** returns to the PIN pad.
5. **Checks:** `pnpm exec tsc --noEmit`, `pnpm run lint`, `pnpm run test:unit`, and `pnpm run build` pass with zero errors.
