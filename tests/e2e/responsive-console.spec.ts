import { expect, test, type Page } from "@playwright/test";

// Responsive console navigation: mobile (390px) and tablet/split-screen (820px).
// Playwright runs the dev server with E2E_TEST_MODE=1, so no Clerk session is needed.

async function ready(page: Page) {
  await page.waitForFunction(() => document.documentElement?.dataset.storeHydrated === "true");
}

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

for (const viewport of [
  { name: "mobile", width: 390, height: 844 },
  { name: "tablet", width: 820, height: 1180 },
]) {
  test.describe(`responsive console @ ${viewport.name} (${viewport.width}x${viewport.height})`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("drawer renders nested section accordions and navigates", async ({ page }) => {
      await page.goto("/manage/finance/transactions");
      await ready(page);

      await page.getByRole("button", { name: "Open menu" }).click();
      const nav = page.getByRole("complementary", { name: "Mobile navigation" });
      await expect(nav).toBeVisible();

      // Finances auto-expands because the active route lives under it.
      for (const label of ["Transactions", "Cash flow", "Cash shifts", "Salary", "Accounts", "Categories", "P&L"]) {
        await expect(nav.getByRole("link", { name: label, exact: true })).toBeVisible();
      }

      // Toggling other accordions keeps the drawer open and reveals children.
      await nav.getByRole("button", { name: "Menu", exact: true }).click();
      await expect(nav.getByRole("link", { name: "Preparations", exact: true })).toBeVisible();

      await nav.getByRole("button", { name: "Settings", exact: true }).click();
      await expect(nav.getByRole("link", { name: "Billing", exact: true })).toBeVisible();
      await expect(nav).toBeVisible();

      // Selecting a child route navigates and closes the drawer.
      await nav.getByRole("link", { name: "General", exact: true }).click();
      await expect(page).toHaveURL(/\/manage\/settings\/general/);
      await expect(nav).toBeHidden();
    });

    test("no horizontal overflow on key console routes and POS", async ({ page }) => {
      for (const path of ["/manage/finance/transactions", "/manage/menu", "/manage/settings/billing", "/pos"]) {
        await page.goto(path);
        await ready(page);
        await expectNoHorizontalOverflow(page);
      }
    });
  });
}
