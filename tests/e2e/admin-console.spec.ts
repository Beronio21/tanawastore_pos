import { expect, test, type Page } from "@playwright/test";

// Playwright runs the dev server with E2E_TEST_MODE=1; this cookie lets the
// specs act as a signed-in platform admin without a real Clerk session.
test.beforeEach(async ({ context }) => {
  await context.addCookies([
    { name: "tanawa_e2e_admin", value: "1", domain: "127.0.0.1", path: "/" },
  ]);
});

function uniqueName(prefix: string): string {
  return `${prefix} ${Date.now()}`;
}

async function createTenantViaUi(page: Page, name: string, email: string): Promise<void> {
  await page.getByRole("button", { name: "Create Tenant" }).click();
  await expect(page.getByRole("dialog", { name: "Create Tenant" })).toBeVisible();
  await page.getByLabel("Store name").fill(name);
  await page.getByLabel("Owner full name").fill("E2E Owner");
  await page.getByLabel("Owner email").fill(email);
  await page.getByLabel("Trial length").selectOption("30");
  await page.getByRole("button", { name: "Create store" }).click();
  await expect(page.getByRole("row").filter({ hasText: name })).toBeVisible();
}

test("admin overview renders SaaS KPIs and platform navigation", async ({ page }) => {
  await page.goto("/admin");

  await expect(page.getByRole("heading", { name: "Platform overview" })).toBeVisible();
  await expect(page.getByText("Total Stores")).toBeVisible();
  await expect(page.getByText("Active Paid Subscriptions")).toBeVisible();
  await expect(page.getByText("Active Trials")).toBeVisible();
  await expect(page.getByText("Estimated MRR")).toBeVisible();
  await expect(page.getByRole("link", { name: "Tenants & Stores" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Owners & Staff" })).toBeVisible();
  await expect(page.getByText("Vertical distribution")).toBeVisible();
});

test("admin tenants page creates, edits, suspends and deletes a store", async ({ page }) => {
  const name = uniqueName("E2E Café");
  const email = `e2e-${Date.now()}@tanawa.test`;

  await page.goto("/admin/tenants");
  await createTenantViaUi(page, name, email);

  const row = page.getByRole("row").filter({ hasText: name });
  await expect(row).toContainText("Pro");
  await expect(row).toContainText("E2E Owner");

  // Edit the plan.
  await page.getByRole("button", { name: `Edit ${name}` }).click();
  await page.getByLabel("Subscription plan").selectOption("mini");
  await page.getByRole("button", { name: "Save changes" }).click();
  // The PATCH route compiles on first use and the save closes the dialog.
  await expect(page.getByRole("dialog", { name: `Edit ${name}` })).toBeHidden({ timeout: 30_000 });
  await expect(page.getByRole("row").filter({ hasText: name })).toContainText("Mini", { timeout: 30_000 });

  // Suspend and reactivate the store.
  await page.getByRole("button", { name: `Suspend ${name}` }).click();
  await expect(page.getByRole("row").filter({ hasText: name })).toContainText("Suspended");
  await page.getByRole("button", { name: `Activate ${name}` }).click();
  await expect(page.getByRole("row").filter({ hasText: name })).toContainText("Active");

  // Two-step delete requires the exact store name.
  await page.getByRole("button", { name: `Delete ${name}` }).click();
  const dialog = page.getByRole("dialog", { name: `Delete ${name}` });
  await expect(dialog.getByRole("button", { name: "Delete store" })).toBeDisabled();
  await dialog.getByLabel("Store name").fill(name);
  await dialog.getByRole("button", { name: "Delete store" }).click();
  await expect(page.getByRole("row").filter({ hasText: name })).toHaveCount(0);
});

test("admin owners page manages owner memberships", async ({ page }) => {
  const name = uniqueName("E2E Owners Store");
  const ownerEmail = `owner-${Date.now()}@tanawa.test`;

  const created = await page.request.post("/api/v1/admin/tenants", {
    data: {
      name,
      businessType: "cafe",
      ownerName: "Primary Owner",
      ownerEmail,
      plan: "pro",
      trialDays: 14,
    },
  });
  expect(created.status()).toBe(201);
  const createdBody = (await created.json()) as { tenant: { id: string } };

  await page.goto("/admin/owners");
  await expect(page.getByRole("heading", { name: "Tenant Owners & Staff" })).toBeVisible();

  const coOwnerEmail = `co-owner-${Date.now()}@tanawa.test`;
  await page.getByRole("button", { name: "Add Owner" }).click();
  const addDialog = page.getByRole("dialog", { name: "Add Owner" });
  await addDialog.getByLabel("Assigned store").selectOption({ label: name });
  await addDialog.getByLabel("Full name").fill("E2E Co-Owner");
  await addDialog.getByLabel("Login email").fill(coOwnerEmail);
  await addDialog.getByRole("button", { name: "Send invitation" }).click();

  const row = page.getByRole("row").filter({ hasText: coOwnerEmail });
  await expect(row).toBeVisible();
  await expect(row).toContainText("Pending First Login");

  await page.getByRole("button", { name: `Edit owner ${coOwnerEmail}` }).click();
  const editDialog = page.getByRole("dialog", { name: "Edit Owner" });
  await editDialog.getByLabel("System role").selectOption("employee");
  await editDialog.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("row").filter({ hasText: coOwnerEmail })).toContainText("Employee");

  await page.getByRole("button", { name: `Suspend owner ${coOwnerEmail}` }).click();
  await expect(page.getByRole("row").filter({ hasText: coOwnerEmail })).toContainText("Suspended");

  await page.getByRole("button", { name: `Remove access for ${coOwnerEmail}` }).click();
  await page.getByRole("dialog", { name: "Remove access" }).getByRole("button", { name: "Remove access" }).click();
  await expect(page.getByRole("row").filter({ hasText: coOwnerEmail })).toHaveCount(0);

  // Clean up the store created for this spec.
  const cleanup = await page.request.delete(`/api/v1/admin/tenants/${createdBody.tenant.id}`, {
    data: { confirmName: name },
  });
  expect(cleanup.status()).toBe(200);
});
