import { expect, test } from "@playwright/test";

test("public pricing page shows all three tiers without signing in", async ({ page }) => {
  await page.context().clearCookies();
  await page.goto("/pricing");

  await expect(page.getByRole("heading", { name: "TanAwa POS subscription plans" })).toBeVisible();
  await expect(page.getByText("15 days free trial • 24/7 Support • Frequent updates")).toBeVisible();
  await expect(page.getByText(/₱436\/mo/).first()).toBeVisible();
  await expect(page.getByText(/₱1,436\/mo/).first()).toBeVisible();
  await expect(page.getByText(/₱2,426\/mo/).first()).toBeVisible();

  await expect(page.getByRole("button", { name: "Annual payment (Save 15%)" })).toBeVisible();
  await expect(async () => {
    await page.getByRole("button", { name: "Annual payment (Save 15%)" }).click();
    await expect(page.getByText(/₱370\/mo/).first()).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });

  await expect(page.getByRole("link", { name: "Compare features" }).first()).toBeVisible();
  await expect(page.locator("#compare-plans")).toBeVisible();
  await expect(page.getByText("Table reservations").first()).toBeVisible();
  await expect(page.getByText(/Do you have more than 1,500 dishes/)).toBeVisible();
});

test("billing page lists Mini, Business and Pro plans", async ({ page, context }) => {
  await context.addCookies([{ name: "tanawa_e2e_admin", value: "1", domain: "127.0.0.1", path: "/" }]);
  // This route opens the BillingView on its subscriptions tab.
  await page.goto("/manage/settings/payments/subscriptions");

  await expect(page.getByText("Mini", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Business", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Pro", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Compare all plan features")).toBeVisible();
});
