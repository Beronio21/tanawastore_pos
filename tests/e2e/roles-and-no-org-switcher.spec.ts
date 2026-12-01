import { expect, test, type Page } from "@playwright/test";

async function ready(page: Page) {
  await page.waitForFunction(() => document.documentElement?.dataset.storeHydrated === "true");
}

async function enterPin(page: Page, pin: string) {
  for (const digit of pin.split("")) {
    await page.getByRole("button", { name: digit, exact: true }).click();
  }
}

test("sidebar locks to one store and never renders the Clerk org switcher", async ({ page }) => {
  await page.goto("/manage/access/employees");
  await ready(page);

  await expect(page.getByText("My Organization")).toHaveCount(0);
  await expect(page.getByLabel("Active store: tanawa")).toBeVisible();
  await expect(page.getByText("Store owner")).toBeVisible();

  // Non-admin users cannot reach the platform console.
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/manage\/dash\/stat/);
});

test("employee role + position save, and a suspended PIN is rejected by the POS", async ({ page }) => {
  await page.goto("/manage/access/employees");
  await ready(page);

  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Add Employee" })).toBeVisible();
  await page.getByLabel("Full name").fill("Nina Santos");
  await page.getByLabel("Login email (optional)").fill("nina@tanawa.test");
  await page.getByLabel("Login username").fill("nina.santos");
  await page.getByLabel("4-digit PIN").fill("2468");
  await page.getByLabel("System role").selectOption("employee");
  await page.getByLabel("Position").selectOption("Manager");
  await page.getByLabel("Status", { exact: true }).selectOption("active");
  await page.getByRole("button", { name: "Save", exact: true }).click();

  const row = page.getByRole("row").filter({ hasText: "Nina Santos" });
  await expect(row).toBeVisible();
  await expect(row).toContainText("Employee");
  await expect(row).toContainText("Active");

  // Active PIN unlocks the register.
  await page.goto("/pos");
  await ready(page);
  await page.getByRole("button", { name: "Lock", exact: true }).click();
  await enterPin(page, "2468");
  await expect(page.getByRole("button", { name: "Lock", exact: true })).toBeVisible();

  // Suspending the employee blocks the same PIN immediately.
  await page.goto("/manage/access/employees");
  await ready(page);
  await page.getByRole("button", { name: "Edit Nina Santos" }).click();
  await page.getByLabel("Status", { exact: true }).selectOption("suspended");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("row").filter({ hasText: "Nina Santos" })).toContainText("Suspended");

  await page.goto("/pos");
  await ready(page);
  await page.getByRole("button", { name: "Lock", exact: true }).click();
  await enterPin(page, "2468");
  await expect(page.getByText("Incorrect PIN")).toBeVisible();
});
