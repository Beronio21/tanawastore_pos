# Phase 08 — Plan Entitlements, Catalog Item Caps & Feature Gating

## Objective
Enforce the `Mini` (₱436/mo), `Business` (₱1,436/mo), and `Pro` (₱2,426/mo) subscription tiers across both API routes and console UI screens, finalize Billing UX polish (PayMongo return redirect & Neon Function paid-invoice logging), and handle 15-day free trial expiration gracefully.

---

## 1. Billing & Webhook Final Polish
1. **Subscription Checkout Return URL (`lib/paymongo.ts` / billing checkout route):**
   - Ensure subscription checkout sessions set:
     - `success_url`: `${baseUrl}/manage/settings/billing?checkout=success&plan=${planId}`
     - `cancel_url`: `${baseUrl}/manage/settings/billing?checkout=cancelled`
   - Keep customer register checkouts pointing to `${baseUrl}/pos`.
   - Display a confirmation banner on `/manage/settings/billing` when `checkout=success` or `checkout=cancelled` is present and trigger an immediate billing state refresh.
2. **Neon Function Paid Invoice Logging (`neon/functions/paymongo-webhook.ts`):**
   - After updating `tenants` (`plan`, `subscription_status = 'active'`, `current_period_end`, `trial_ends_at = null`), insert an idempotent row into `invoices` (keyed by PayMongo payment/event ID) so payments processed by `paymongowebhook` appear in **Settings -> Billing -> Paid invoices**.

---

## 2. Central Entitlements Helper (`lib/entitlements.ts`)
Define a single source of truth shared by server API routes, Server Components, and client UI components (normalizing legacy `starter -> mini` and `enterprise -> pro`):

| Capability / Limit | `mini` (₱436/mo) | `business` (₱1,436/mo) | `pro` (₱2,426/mo) |
| :--- | :---: | :---: | :---: |
| **Max Products & Recipes** | `100` | `300` | `1,500` |
| **Core POS, Floor Plan, Offline Sync, Basic Inventory & Reports** | Included | Included | Included |
| **Dish Modifiers (`modifiers`)** | Locked (`business+`) | Included | Included |
| **Promotions & Discounts (`promotions`)** | Locked (`business+`) | Included | Included |
| **Delivery Management (`delivery`)** | Locked (`business+`) | Included | Included |
| **Employee Time Tracking & Payroll (`payroll`)** | Locked (`business+`) | Included | Included |
| **Table Reservations (`reservations`)** | Locked (`pro`) | Locked (`pro`) | Included |
| **Backdated Menu Edits (`backdated_menu`)** | Locked (`pro`) | Locked (`pro`) | Included |
| **Butchery / Batch Prep Management (`butchery`)** | Locked (`pro`) | Locked (`pro`) | Included |
| **Advanced Role / PIN Access Control (`advanced_rbac`)** | Locked (`pro`) | Locked (`pro`) | Included |

### Trial & Subscription Status Rules
- **`trialing` (within 15-day window):** Full access to the tenant's selected trial tier (default `business` or `pro` trial) up to its item cap.
- **`active`:** Full access to all features and item caps of `tenants.plan`.
- **`past_due` / expired `trialing` (`trial_ends_at < NOW()` and `subscription_status !== 'active'`):**
  - Read access to existing reports, receipts, and settings remains open so store owners are never locked out of their data or `/manage/settings/billing`.
  - Creating new products, opening new POS shifts, or using `business`/`pro` modules returns HTTP `402 Payment Required` (`{ error: "SUBSCRIPTION_REQUIRED", upgradeUrl: "/manage/settings/billing" }`).

---

## 3. Server-Side API Enforcement
1. **Catalog Item Cap Enforcement (`POST /api/v1/menu/products` & `POST /api/v1/menu/recipes`):**
   - Count active products + recipes for the tenant.
   - If `currentCount >= getPlanLimits(tenant.plan).maxItems`, reject with HTTP `403`:
```json
{
  "error": "PLAN_LIMIT_REACHED",
  "feature": "catalog_items",
  "limit": 100,
  "current": 100,
  "requiredPlan": "business"
}