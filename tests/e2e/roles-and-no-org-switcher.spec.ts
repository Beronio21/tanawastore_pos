import { expect, test, type Page } from "@playwright/test";

async function ready(page: Page) {
  await page.waitForFunction(() => document.documentElement?.dataset.storeHydrated === "true");
}

async function enterPin(page: Page, pin: string) {
  for (const digit of pin.split("")) {
    await page.getByRole("button", { name: digit, exact: true }).click();
  }
}

/** A fresh POS tab opens locked; unlock it with the owner PIN when needed. */
async function unlockOwnerIfLocked(page: Page) {
  const subtitle = page.getByText("Enter your 4-digit PIN to unlock register");
  if (await subtitle.isVisible().catch(() => false)) await enterPin(page, "0000");
}

async function lockIfUnlocked(page: Page) {
  const lock = page.getByRole("button", { name: "Lock", exact: true });
  if (await lock.isVisible().catch(() => false)) await lock.click();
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
  await page.getByLabel("First and last name").fill("Nina Santos");
  await page.getByLabel("Phone number").fill("+63 917 555 0192");
  await page.getByLabel("Position").selectOption("Manager");
  // Manager has console access and POS access, so both sections are shown
  // without any manual toggle.
  await expect(page.getByRole("heading", { name: "Management console login" })).toBeVisible();
  await page.getByLabel("Email", { exact: true }).fill("nina.santos@example.com");
  await page.getByLabel("4-digit PIN code").fill("2468");
  await page.getByRole("button", { name: "Save", exact: true }).click();

  const row = page.getByRole("row").filter({ hasText: "Nina Santos" });
  await expect(row).toBeVisible();
  await expect(row).toContainText("Employee");
  await expect(row).toContainText("Active");

  // Active PIN unlocks the register.
  await page.goto("/pos");
  await ready(page);
  await unlockOwnerIfLocked(page);
  await lockIfUnlocked(page);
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
  await lockIfUnlocked(page);
  await enterPin(page, "2468");
  await expect(page.getByText("Invalid PIN or no POS access")).toBeVisible();
});
