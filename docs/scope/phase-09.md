# Phase 09 — Tablet & Mobile Responsive Console Navigation, Sub-Menus & Adaptive Layouts

## Objective
Make the TanAwa Management Console (`/manage/*`) and POS Register (`/pos`) fully responsive across tablet (`768px–1024px`, portrait & landscape), split-screen desktop (`50%` width), and mobile (`< 768px`) viewports—ensuring every sidebar section retains its expandable accordion sub-menu dropdowns inside the slide-over drawer and all toolbars, filters, and data tables adapt without horizontal clipping.

---

## 1. Root Cause & Target Viewports
- **Root Cause:** Below the desktop breakpoint (`< 1024px`), the mobile/tablet drawer renders flat top-level section links without nested sub-menu accordions, hiding child routes (`Transactions`, `Cash flow`, `Cash shifts`, `Salary`, `Accounts`, `Categories`, `P&L`, `Products`, `Categories`, `Ingredients`, `Promotions`, `Employees`, `Positions`, `General`, `Billing`, etc.) behind top-level clicks.
- **Target Viewports:**
  - **Mobile:** `375px – 767px`
  - **Tablet Portrait / Split-Screen Half-Window:** `768px – 1023px`
  - **Tablet Landscape & Desktop:** `>= 1024px`

---

## 2. Unified Responsive Sidebar & Drawer Navigation (`components/console/Sidebar.tsx` / console shell)
1. **Shared Nav Tree (`lib/console-nav.ts` or unified config):**
   - Use the exact same nested navigation structure (`sections -> children[]`) for both the desktop persistent sidebar (`>= 1024px`) and the tablet/mobile slide-over drawer (`< 1024px`).
2. **Expandable Section Accordions on Tablet & Mobile:**
   - Every section with child routes (**Reports**, **Finances**, **Menu**, **Inventory**, **Marketing**, **Access**, **Settings**) must display a chevron indicator (`ChevronDown` / `ChevronRight`) and toggle its nested child list on tap.
   - Auto-expand the section matching the active route (`pathname`) when the drawer opens (e.g., `/manage/finance/transactions` opens with **Finances** expanded and **Transactions** highlighted).
   - Provide `44px` minimum touch targets (`min-h-[44px]`) for all parent rows and child links on touchscreens.
   - Close the slide-over drawer automatically when a child route link is selected, while keeping it open when toggling a parent accordion chevron.
3. **Top Header & Drawer Trigger (`< 1024px`):**
   - Display a sticky top bar on tablet/mobile with:
     - Left: Hamburger menu button (`44x44px`), compact **TanAwa POS** logo, and current page title / breadcrumb.
     - Right: Quick **Open POS** action button (`icon + label` on tablet `>= 640px`, compact icon button on `< 640px`) and user avatar.
   - Ensure the top trial banner (`TopTrialBanner.tsx`) wraps cleanly onto 2 lines on narrow screens without pushing the header off-screen.

---

## 3. Responsive Toolbars, Filters & Data Tables (`/manage/*`)
1. **Page Action Headers (`Transactions`, `Menu`, `Inventory`, `Reports`, `Billing`):**
   - Allow action button groups (**Columns**, **Export**, **Print**, **Full calendar**, **Import with AI**, **+ Add**) to wrap cleanly (`flex-wrap gap-2`) below `1024px` instead of overflowing off the right edge.
   - On `< 640px`, collapse secondary toolbar buttons (`Columns`, `Export`, `Print`, `Import with AI`) into a **"More ▾"** dropdown menu while keeping the primary **+ Add** CTA and date picker visible.
2. **Filter Bars:**
   - Make search inputs (`Quick search`) full-width on `< 640px` (`w-full sm:w-64`) and allow filter pills (`Category`, `Account`, `+ Filter`) to wrap horizontally without clipping.
3. **Responsive Data Tables & Empty States:**
   - Wrap all console tables in an `overflow-x-auto` container with sticky first columns or clean mobile card-row fallbacks below `640px` so columns (`Date`, `Category`, `Comment`, `Sum`, `Account`) never squeeze or overlap.
   - Center empty-state illustrations and callouts within the visible viewport width (`max-w-full px-4`) regardless of whether the tablet drawer is open or closed.
4. **Floating Support Widget Clearance:**
   - Adjust bottom padding (`pb-24`) on scrollable console pages and reposition any floating chat/support bubble on `< 768px` so it never covers pagination controls or primary action buttons.

---

## 4. Tablet & Mobile POS Register Polish (`/pos`)
- Ensure `/pos` works smoothly on `768px` tablet portrait/split-screen:
  - Collapsible or bottom-sheet **Receipt / Order Drawer** below `1024px` with a sticky bottom bar showing item count, `Total ₱X.XX`, and **Pay** CTA so the product grid stays wide and easy to tap.
  - Ensure category tabs scroll horizontally (`overflow-x-auto no-scrollbar`) without wrapping into 4+ rows.

---

## 5. Verification & Acceptance Criteria
- **Playwright Viewport Tests (`tests/e2e/responsive-console.spec.ts`):**
  - Test `390x844` (mobile) and `820x1180` (iPad / half-screen tablet) viewports:
    1. Open the console drawer on `/manage/finance/transactions` and verify **Finances** expands to show **Transactions, Cash flow, Cash shifts, Salary, Accounts, Categories, P&L**.
    2. Tap **Menu** and **Settings** accordions in the drawer and verify child sub-links render and navigate properly.
    3. Assert zero horizontal document overflow (`document.documentElement.scrollWidth <= window.innerWidth`) across `/manage/finance/transactions`, `/manage/menu`, `/manage/settings/billing`, and `/pos`.
- **Type & Build Checks:**
  - `pnpm exec tsc --noEmit`, `pnpm run lint`, and `pnpm run test:unit` pass with zero errors.
