# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: e2e\inventory-and-menu-flow.spec.ts >> ordering unit -> supply -> inventory check updates stock and movements
- Location: tests\e2e\inventory-and-menu-flow.spec.ts:22:1

# Error details

```
Test timeout of 300000ms exceeded.
```

```
Error: page.waitForFunction: Test timeout of 300000ms exceeded.
```

# Page snapshot

```yaml
- generic [active] [ref=f3e1]: Internal Server Error
```

# Test source

```ts
  1  | import { expect, test, type Page } from "@playwright/test";
  2  | 
  3  | async function ready(page: Page) {
> 4  |   await page.waitForFunction(() => document.documentElement.dataset.storeHydrated === "true");
     |              ^ Error: page.waitForFunction: Test timeout of 300000ms exceeded.
  5  | }
  6  | 
  7  | /** Wait until the persisted store in localStorage reflects the expected stock level. */
  8  | async function waitForStockQty(page: Page, stockId: string, expected: number) {
  9  |   await page.waitForFunction(
  10 |     ({ id, qty }) => {
  11 |       const key = Object.keys(window.localStorage).find((k) => k.startsWith("tanawa_pos_state_"));
  12 |       const raw = key ? window.localStorage.getItem(key) : null;
  13 |       if (!raw) return false;
  14 |       const state = JSON.parse(raw) as { stockItems?: { id: string; stock: number }[] };
  15 |       const item = state.stockItems?.find((entry) => entry.id === id);
  16 |       return item != null && Math.abs(item.stock - qty) < 1e-9;
  17 |     },
  18 |     { id: stockId, qty: expected },
  19 |   );
  20 | }
  21 | 
  22 | test("ordering unit -> supply -> inventory check updates stock and movements", async ({ page }) => {
  23 |   // 1. Create an ordering unit: one box = 10 pcs.
  24 |   await page.goto("/manage/inventory/ordering-units");
  25 |   await ready(page);
  26 |   await page.getByRole("button", { name: "Add", exact: true }).click();
  27 |   await page.getByRole("heading", { name: "New Ordering Unit" }).waitFor();
  28 |   await page.getByPlaceholder("e.g. Box of 30").fill("Box of 10");
  29 |   await page.getByLabel("Quantity", { exact: true }).fill("10");
  30 |   await page.getByRole("button", { name: "Save", exact: true }).click();
  31 |   await expect(page.getByRole("cell", { name: "Box of 10", exact: true })).toBeVisible();
  32 |   await page.waitForFunction(() => {
  33 |     const key = Object.keys(window.localStorage).find((k) => k.startsWith("tanawa_pos_state_"));
  34 |     const raw = key ? window.localStorage.getItem(key) : null;
  35 |     return raw != null && (JSON.parse(raw) as { orderingUnits?: unknown[] }).orderingUnits?.length === 1;
  36 |   });
  37 | 
  38 |   // 2. Record a supply using the pack unit: 2 packs = 20 pcs at ₱4.00.
  39 |   await page.goto("/manage/inventory/supplies");
  40 |   await ready(page);
  41 |   await page.getByRole("button", { name: "Add", exact: true }).click();
  42 |   await page.getByRole("heading", { name: "Add Supply" }).waitFor();
  43 |   const modal = page.locator("form");
  44 |   await modal.locator("select").filter({ has: page.getByRole("option", { name: /Box of 10/ }) }).selectOption({ label: "Box of 10 (10.00 pcs)" });
  45 |   await modal.getByLabel("Pack quantity").fill("2");
  46 |   await modal.getByLabel("Unit cost").fill("4");
  47 |   await expect(modal.getByText(/2 pack\(s\) = 20\.00 pcs/)).toBeVisible();
  48 |   await modal.getByRole("button", { name: "Save Supply & Update Stock" }).click();
  49 |   await expect(page.getByRole("cell", { name: "Borjomi 0.5l", exact: false }).first()).toBeVisible();
  50 |   // stk-1 = Borjomi 0.5l; 20 pcs seed + 2 packs × 10 = 40 pcs.
  51 |   await waitForStockQty(page, "stk-1", 40);
  52 | 
  53 |   // 3. Stock now holds 20 + 20 = 40 pcs.
  54 |   await page.goto("/manage/inventory/stock");
  55 |   await ready(page);
  56 |   await page.getByPlaceholder("Search...").fill("Borjomi");
  57 |   await expect(page.getByRole("cell", { name: "40.00 pcs", exact: true })).toBeVisible();
  58 | 
  59 |   // 4. Run an inventory check with a shortage of 5 pcs.
  60 |   await page.goto("/manage/inventory/inventory-checks");
  61 |   await ready(page);
  62 |   await page.getByRole("button", { name: "Add", exact: true }).click();
  63 |   await page.getByRole("heading", { name: "New Inventory Check" }).waitFor();
  64 |   const borjomiRow = page.locator("tr").filter({ hasText: "Borjomi 0.5l" });
  65 |   await borjomiRow.locator('input[type="number"]').fill("35");
  66 |   await expect(borjomiRow.getByText("-5.00 pcs", { exact: true })).toBeVisible();
  67 |   await page.getByRole("button", { name: "Complete Check" }).click();
  68 |   await expect(page.getByRole("cell", { name: "-20.00 ₱", exact: true })).toBeVisible();
  69 |   await waitForStockQty(page, "stk-1", 35);
  70 | 
  71 |   // 5. The stock balance and the ingredients movements agree with both records.
  72 |   await page.goto("/manage/inventory/stock");
  73 |   await ready(page);
  74 |   await page.getByPlaceholder("Search...").fill("Borjomi");
  75 |   await expect(page.getByRole("cell", { name: "35.00 pcs", exact: true })).toBeVisible();
  76 | 
  77 |   await page.goto("/manage/inventory/ingredients-movements");
  78 |   await ready(page);
  79 |   const movementsRow = page.locator("tr").filter({ hasText: "Borjomi 0.5l" }).first();
  80 |   // Supplies column aggregates the seed delivery (20) + the new 2-pack supply (20);
  81 |   // Expense picks up the 5 pcs inventory-check shortage; balance lands on 35.
  82 |   await expect(movementsRow).toContainText("40.00 pcs");
  83 |   await expect(movementsRow).toContainText("5.00 pcs");
  84 |   await expect(movementsRow).toContainText("35.00 pcs");
  85 | });
  86 | 
```