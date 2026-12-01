# Phase 7: Subscription Pricing Tiers (`Mini`, `Business`, `Pro`), Public Pricing Page & Billing Sync

> **Agent Execution Directive:** Implement this entire Phase 7 specification end-to-end across `tanawastore_POS` without pausing for confirmation. Preserve all existing Management Console (`/manage/*`), POS Terminal (`/pos`), Platform Admin (`/admin/*`), Clerk authentication + Next.js `16.4.6` `proxy.ts` second-pass `x-clerk-*` rewrite guard, Neon PostgreSQL / Drizzle schema (`db/schema.ts`), PayMongo payments, Cloudflare R2 uploads, thermal printing, and all Phase 2–6 test suites.

---

## 1. Strategic Objective & Pricing Architecture

Replace the initial placeholder pricing tiers with TanAwa POS's competitive 3-tier Philippine Peso (`₱`) pricing structure—modeled on Poster POS's plan hierarchy and categorized comparison table at **₱1,000/month less per tier**:

| Plan ID | Display Name | Monthly Price (`PHP`) | PayMongo Amount (Centavos) | Catalog Limit | Target Segment |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`mini`** | **Mini** | **₱436/mo** | `43600` | **100** products & recipes | Small-menu cafés, milk tea bars & specialty shops needing smart inventory and finance tools |
| **`business`** | **Business** *(Popular)* | **₱1,436/mo** | `143600` | **300** products & recipes | Growing restaurants & cafés automating operations with modifiers, promos, delivery & payroll |
| **`pro`** | **Pro** | **₱2,426/mo** | `242600` | **1,500** products & recipes | High-volume venues & multi-station teams needing table reservations, batch prep & strict PIN access control |

### Backward Compatibility Rules
- Existing database rows or test fixtures using `"starter"` or `"enterprise"` must normalize cleanly via `normalizePlanId(plan)`:
  - `"starter"` $\rightarrow$ `"mini"` (`₱436/mo`)
  - `"enterprise"` $\rightarrow$ `"pro"` (`₱2,426/mo`)
  - `"mini"` | `"business"` | `"pro"` $\rightarrow$ unchanged
- Default trial length for new self-serve sign-ups is **15 days free trial** (`trialDays = 15`).

---

## 2. Milestone 1 — Canonical Plan Catalog & Feature Matrix (`lib/plans.ts`)

Create **`lib/plans.ts`** as the single source of truth imported by `/pricing`, `/manage/settings/billing`, `/api/webhooks/billing`, `/admin`, and `/admin/tenants`:

1. **`PLANS` Registry (`mini`, `business`, `pro`):**
   - `id`: `"mini" | "business" | "pro"`
   - `name`: `"Mini" | "Business" | "Pro"`
   - `badge`: `undefined | "Popular" | undefined`
   - `monthlyPricePhp`: `436 | 1436 | 2426`
   - `annualMonthlyPricePhp`: `370 | 1220 | 2062` (15% annual discount equivalent)
   - `paymongoCentavos`: `43600 | 143600 | 242600`
   - `productLimit`: `100 | 300 | 1500`
   - `tagline`: Concise Philippine SMB value proposition
   - `highlights`: Bullet list of primary features included in each tier (`"Every Mini feature, plus:"` on Business, `"Every Business feature, plus:"` on Pro)
2. **Categorized Comparison Matrix (`PLAN_COMPARISON_SECTIONS`):**
   - Export structured rows across 10 operational categories:
     - **POS:** Multi-device POS (Web, iOS, Android, Windows, Mac) (`✓`/`✓`/`✓`), Offline-first mode (`✓`/`✓`/`✓`), Floor plan & table map (`✓`/`✓`/`✓`), Table reservations (`—`/`—`/`✓`), Additional POS registers (`+`/`+`/`+`), Mobile waiter mode (`—`/`+`/`+`)
     - **Menu:** Number of products and recipes (`100` / `300` / `1,500`), Menu management (`✓`/`✓`/`✓`), ABC sales analysis (`✓`/`✓`/`✓`), Stop list / out-of-stock toggle (`✓`/`✓`/`✓`), Dish modifiers & add-on groups (`—`/`✓`/`✓`), Backdated menu & recipe edits (`—`/`—`/`✓`), QR menu & customer reviews (`+`/`+`/`+`)
     - **Inventory:** Auto/manual ingredient stock deductions (`✓`/`✓`/`✓`), Excel/CSV bulk supply import (`✓`/`✓`/`✓`), Inventory stock checks & variance audit (`✓`/`✓`/`✓`), Ingredient movement ledger (`✓`/`✓`/`✓`), Batch / butchery yield management (`—`/`—`/`✓`), Supply entry from supplier invoice (`+`/`+`/`+`)
     - **Finance:** Sales reports & analytics (`✓`/`✓`/`✓`), Real-time console & mobile reporting (`✓`/`✓`/`✓`), Cash shifts & X/Z-readings (`✓`/`✓`/`✓`), Cash flow & VAT/BIR CSV exports (`✓`/`✓`/`✓`), Profit & Loss (P&L) statement (`+`/`+`/`+`), Bank statement import (`+`/`+`/`+`)
     - **Kitchen:** Thermal receipt & kitchen ticket printing (`✓`/`✓`/`✓`), Production stations (`Bar`, `Kitchen`, `Pastry`) (`✓`/`✓`/`✓`), Kitchen Display System (`KDS`) (`—`/`+`/`+`)
     - **Marketing:** Customer database (`✓`/`✓`/`✓`), Loyalty & bonus points (`✓`/`✓`/`✓`), Automated promotions & happy-hour rules (`—`/`✓`/`✓`), QR menu & reviews (`+`/`+`/`+`)
     - **Delivery:** Delivery channel & rider fee tracking (`—`/`✓`/`✓`)
     - **Team:** Unlimited staff accounts (`✓`/`✓`/`✓`), Employee shift time tracking (`—`/`✓`/`✓`), Payroll & commission calculation (`—`/`✓`/`✓`), Advanced granular PIN & role access control (`—`/`—`/`✓`)
     - **Chain:** Multi-branch / franchise management (`+`/`+`/`+`)
     - **Support:** 24/7 chat support (`✓`/`✓`/`✓`), Priority phone support (`—`/`✓`/`✓`)
   - Legend: `✓` Included, `100 / 300 / 1,500` Included quota, `+` Optional add-on, `—` Not included.
3. **Helper Functions:**
   - `normalizePlanId(rawPlan?: string | null): PlanId`
   - `getPlanById(rawPlan?: string | null): PlanDefinition`
   - `calculateMonthlyRecurringRevenuePhp(activePaidPlans: string[]): number`

---

## 3. Milestone 2 — Public Pricing Page (`app/pricing/page.tsx`) & Auth Navigation

1. **Public Route Access (`proxy.ts`):**
   - Ensure `/pricing(.*)` is listed in `isPublicRoute` inside `proxy.ts` so prospective store owners can view plans without signing in.
2. **Pricing Page UI (`app/pricing/page.tsx`):**
   - **Header & Billing Toggle:**
     - Title: **`TanAwa POS subscription plans`**
     - Subtitle: **`15 days free trial • 24/7 Support • Frequent updates`**
     - Interactive **Monthly / Annual payment (Save 15%)** switch (defaulting to **Monthly** so `₱436/mo`, `₱1,436/mo`, and `₱2,426/mo` appear immediately on load).
   - **3-Column Plan Cards (`Mini`, `Business`, `Pro`):**
     - Distinct color-coded top headers (`Sky Blue` for Mini, `Royal Blue` + green `Popular` pill for Business, `Indigo/Violet` for Pro).
     - Large Philippine Peso typography (`₱436/mo`, `₱1,436/mo`, `₱2,426/mo`).
     - Primary **`Try for free`** CTA button linking to `/sign-up?plan=mini` (or `/manage/settings/billing?plan=mini` if already signed in as a store owner).
     - Feature checklist with green checkmarks (`✓`) and plus icons (`+`) plus a **`Compare features`** smooth-scroll anchor link at the bottom of each card.
   - **Enterprise / Custom Chain Callout Card:**
     - Banner: *"Do you have more than 1,500 dishes and goods or a multi-branch chain? Contact us for a custom rollout."*
   - **Full Side-by-Side Comparison Table (`#compare-plans`):**
     - Sticky plan header showing `Mini (starting ₱436/mo)`, `Business (starting ₱1,436/mo)`, and `Pro (starting ₱2,426/mo)`.
     - All 10 categorized sections from `PLAN_COMPARISON_SECTIONS` rendered cleanly with responsive horizontal scroll on mobile.
3. **Sign-In Screen Link (`app/page.tsx`):**
   - Add a subtle **`View Pricing (from ₱436/mo)`** link below the sign-in card on `app/page.tsx` pointing to `/pricing`.

---

## 4. Milestone 3 — Tenant Billing Console & PayMongo Integration

1. **Tenant Billing Screen (`app/manage/settings/billing/page.tsx`):**
   - Display current store plan (`Mini`, `Business`, or `Pro`), subscription status (`Trial` with remaining days countdown or `Active Paid`), and current product usage against the plan's catalog quota (`e.g., 24 / 300 items`).
   - Render the 3 plan cards (`Mini ₱436/mo`, `Business ₱1,436/mo`, `Pro ₱2,426/mo`) with **`Current Plan`** badge on the active tier and **`Upgrade` / `Switch Plan`** buttons on the others.
   - Include an expandable **"Compare all plan features"** matrix right inside the billing page.
2. **PayMongo Checkout & Webhook Sync (`app/api/webhooks/billing/route.ts` & `lib/paymongo.ts`):**
   - When creating a subscription checkout session for `planId` (`mini` | `business` | `pro`), compute the exact centavo amount from `getPlanById(planId).paymongoCentavos` (`43600`, `143600`, or `242600`) and store `planId` in PayMongo session metadata.
   - On `checkout_session.payment.paid` webhook (or simulated test checkout confirmation when `PAYMONGO_SECRET_KEY` is unset), update `tenants.plan` to the normalized `planId` (`mini` | `business` | `pro`) and clear `trialEndsAt` / extend the active billing period by 30 days.
   - Update the top trial banner (`components/console/TopTrialBanner.tsx`) so active paid stores (`mini`, `business`, `pro` with active subscription) no longer show the trial expiration warning.

---

## 5. Milestone 4 — Platform Admin MRR & Tenant CRUD Alignment

1. **Admin Overview MRR (`app/api/v1/admin/overview/route.ts` & `app/admin/page.tsx`):**
   - Calculate **Estimated MRR** using `calculateMonthlyRecurringRevenuePhp()` (`Mini = ₱436`, `Business = ₱1,436`, `Pro = ₱2,426`).
   - Display the paid subscription breakdown subtitle as: `X Mini • Y Business • Z Pro`.
2. **Admin Tenants Management (`app/admin/tenants/page.tsx` & `app/api/v1/admin/tenants/*`):**
   - Update the **All Plans** filter pills, plan table badges (`Mini`, `Business`, `Pro`), **Create Tenant** plan selector, and **Edit Store** plan selector to use:
     - `Mini — ₱436/mo (100 items)`
     - `Business — ₱1,436/mo (300 items)`
     - `Pro — ₱2,426/mo (1,500 items)`
   - Normalize any incoming `plan` value via `normalizePlanId()` so legacy API payloads never fail validation.

---

## 6. Milestone 5 — Verification & Automated Tests

1. **Unit Tests (`tests/unit/plans-and-pricing.test.ts`):**
   - Verify `Mini = ₱436` (`43600` centavos, `100` items), `Business = ₱1,436` (`143600` centavos, `300` items), and `Pro = ₱2,426` (`242600` centavos, `1,500` items).
   - Verify `normalizePlanId("starter") === "mini"` and `normalizePlanId("enterprise") === "pro"`.
   - Verify `calculateMonthlyRecurringRevenuePhp(["mini", "business", "pro"]) === 4298`.
2. **Integration & E2E Tests (`tests/integration/billing-and-admin-mrr.test.tsx` & `tests/e2e/pricing-and-billing.spec.ts`):**
   - Verify `/pricing` loads publicly without authentication and displays `₱436`, `₱1,436`, `₱2,426`, and the comparison table.
   - Verify upgrading a tenant's plan updates `tenants.plan` and reflects the updated PHP MRR in `GET /api/v1/admin/overview`.
3. **Final Quality Gate:**
   - Run `pnpm exec tsc --noEmit`, `pnpm run lint`, `pnpm run test:unit`, `pnpm run test:integration`, `pnpm run test:e2e`, and `pnpm run build` with zero errors.
