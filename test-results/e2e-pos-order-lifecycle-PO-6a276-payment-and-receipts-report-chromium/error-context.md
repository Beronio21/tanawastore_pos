# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: e2e\pos-order-lifecycle.spec.ts >> POS order lifecycle: lock, PIN unlock, customers, kitchen, payment and receipts report
- Location: tests\e2e\pos-order-lifecycle.spec.ts:16:1

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 7

- Array []
+ Array [
+   "Failed to load resource: the server responded with a status of 401 (Unauthorized)",
+   "Failed to load resource: the server responded with a status of 401 (Unauthorized)",
+   "Failed to load resource: the server responded with a status of 401 (Unauthorized)",
+   "Failed to load resource: the server responded with a status of 401 (Unauthorized)",
+   "Failed to load resource: the server responded with a status of 401 (Unauthorized)",
+ ]
```

# Page snapshot

```yaml
- generic [active] [ref=f2e1]:
  - generic [ref=f2e2]:
    - paragraph [ref=f2e4]:
      - text: Trial period ends on 7 December 2026 year. To avoid blocking the POS, pay for the subscription.
      - button "Pay" [ref=f2e5] [cursor=pointer]
    - generic [ref=f2e6]:
      - complementary [ref=f2e7]:
        - generic [ref=f2e8]:
          - generic [ref=f2e9]:
            - button "Collapse / Expand Sidebar" [ref=f2e10] [cursor=pointer]
            - link "T TanAwa POS" [ref=f2e14] [cursor=pointer]:
              - /url: /manage/welcome
              - generic [ref=f2e15]: T
              - generic [ref=f2e16]: TanAwa POS
            - link "Open POS Terminal" [ref=f2e17] [cursor=pointer]:
              - /url: /pos
          - 'generic "Active store: tanawa" [ref=f2e21]':
            - generic [ref=f2e22]:
              - generic [ref=f2e23]: tanawa
              - generic [ref=f2e24]: Owner
            - generic [ref=f2e25]: Store owner
          - navigation [ref=f2e26]:
            - button "Get started 1" [ref=f2e28] [cursor=pointer]:
              - generic [ref=f2e29]: Get started
              - generic [ref=f2e34]: "1"
            - button "Reports" [ref=f2e36] [cursor=pointer]
            - button "Finances" [ref=f2e42] [cursor=pointer]
            - button "Menu" [ref=f2e48] [cursor=pointer]
            - button "Inventory" [ref=f2e55] [cursor=pointer]
            - button "Marketing" [ref=f2e63] [cursor=pointer]
            - button "Access" [ref=f2e70] [cursor=pointer]
            - button "Applications" [ref=f2e79] [cursor=pointer]
            - button "Settings" [ref=f2e88] [cursor=pointer]
            - link "Open POS" [ref=f2e95] [cursor=pointer]:
              - /url: /pos
        - generic [ref=f2e105]:
          - button "PV Philip Venje Beronio" [ref=f2e106]:
            - generic [ref=f2e107]: PV
            - generic [ref=f2e108]: Philip Venje Beronio
          - button "Toggle Light / Dark Console Theme" [ref=f2e111] [cursor=pointer]
      - main [ref=f2e114]:
        - status [ref=f2e116]: Saved
        - generic [ref=f2e120]:
          - generic [ref=f2e121]:
            - generic [ref=f2e122]:
              - heading "Receipts" [level=1] [ref=f2e123]
              - generic [ref=f2e124]: "3"
            - generic [ref=f2e125]:
              - button "Columns ▾" [ref=f2e126]
              - button "Export ▾" [ref=f2e130]
              - button "Print" [ref=f2e135]
              - button "28 November" [ref=f2e142] [cursor=pointer]
          - generic [ref=f2e148]:
            - textbox "Quick search" [ref=f2e150]
            - button "Waiter ▾" [ref=f2e151] [cursor=pointer]
            - button "Payments count ▾" [ref=f2e152] [cursor=pointer]
            - button "Status ▾" [ref=f2e154] [cursor=pointer]
            - button "Online orders ▾" [ref=f2e155] [cursor=pointer]
            - button "+ Filter" [ref=f2e156] [cursor=pointer]
          - table [ref=f2e158]:
            - rowgroup [ref=f2e159]:
              - row [ref=f2e160]:
                - columnheader "# ▾" [ref=f2e161]
                - columnheader "Waiter" [ref=f2e162]
                - columnheader "Open" [ref=f2e163]
                - columnheader "Close" [ref=f2e164]
                - columnheader "Paid" [ref=f2e165]
                - columnheader "Order discount" [ref=f2e166]
                - columnheader "Profit" [ref=f2e167]
                - columnheader "Status" [ref=f2e168]
                - columnheader "Actions" [ref=f2e169]
            - rowgroup [ref=f2e170]:
              - row [ref=f2e171]:
                - cell "3" [ref=f2e172]
                - cell "Philip Venje Beronio" [ref=f2e173]
                - cell "02:05 PM" [ref=f2e174]
                - cell "—" [ref=f2e175]
                - cell "0.00 ₱" [ref=f2e176]
                - cell "0.00 ₱" [ref=f2e177]
                - cell "0.00 ₱" [ref=f2e178]
                - cell "Open" [ref=f2e179]
                - cell [ref=f2e180]:
                  - generic [ref=f2e181]:
                    - button "Details" [ref=f2e182] [cursor=pointer]
                    - 'button "More actions for receipt #3" [ref=f2e183] [cursor=pointer]': •••
              - row [ref=f2e184]:
                - cell "2" [ref=f2e185]
                - cell "Philip Venje Beronio" [ref=f2e186]
                - cell "02:05 PM" [ref=f2e187]
                - cell "—" [ref=f2e188]
                - cell "0.00 ₱" [ref=f2e189]
                - cell "0.00 ₱" [ref=f2e190]
                - cell "0.00 ₱" [ref=f2e191]
                - cell "Open" [ref=f2e192]
                - cell [ref=f2e193]:
                  - generic [ref=f2e194]:
                    - button "Details" [ref=f2e195] [cursor=pointer]
                    - 'button "More actions for receipt #2" [ref=f2e196] [cursor=pointer]': •••
              - row [ref=f2e197]:
                - cell "1" [ref=f2e198]
                - cell "Philip Venje Beronio" [ref=f2e199]
                - cell "8:10 pm" [ref=f2e200]
                - cell "02:05 PM" [ref=f2e201]
                - cell "375.20 ₱" [ref=f2e202]
                - cell "0.00 ₱" [ref=f2e203]
                - cell "295.80 ₱" [ref=f2e204]
                - cell "Close" [ref=f2e205]
                - cell [ref=f2e206]:
                  - generic [ref=f2e207]:
                    - button "Details" [ref=f2e208] [cursor=pointer]
                    - 'button "More actions for receipt #1" [ref=f2e209] [cursor=pointer]': •••
          - generic [ref=f2e211]:
            - generic [ref=f2e212]:
              - generic [ref=f2e213]:
                - generic [ref=f2e214]: 375.20 ₱
                - generic [ref=f2e215]: Net revenue
              - generic [ref=f2e216]:
                - generic [ref=f2e217]: 375.20 ₱
                - generic [ref=f2e218]: Cash
              - generic [ref=f2e219]:
                - generic [ref=f2e220]: 0.00 ₱
                - generic [ref=f2e221]: Cards
              - generic [ref=f2e222]:
                - generic [ref=f2e223]: 0.00 ₱
                - generic [ref=f2e224]: Gift cards
              - generic [ref=f2e225]:
                - generic [ref=f2e226]: 0.00 ₱
                - generic [ref=f2e227]: Online payment
              - generic [ref=f2e228]:
                - generic [ref=f2e229]: 0.00 ₱
                - generic [ref=f2e230]: Discounts
              - generic [ref=f2e231]:
                - generic [ref=f2e232]: 295.80 ₱
                - generic [ref=f2e233]: Gross profits
            - button "Details" [ref=f2e234] [cursor=pointer]
    - generic [ref=f2e238]:
      - generic [ref=f2e239]:
        - button "Dismiss support bubble" [ref=f2e240] [cursor=pointer]
        - generic [ref=f2e244]:
          - generic [ref=f2e245]: AK
          - generic [ref=f2e246]: ML
        - paragraph [ref=f2e247]: Got any questions? Please tell us more about what you need help with. Describe your question in a single message, providing as much detail as possible.
      - button "Poster Support Chat" [ref=f2e248] [cursor=pointer]
  - button "Open Next.js Dev Tools" [ref=f2e256] [cursor=pointer]
  - alert [ref=f2e260]
```

# Test source

```ts
  1  | import { expect, test, type Page } from "@playwright/test";
  2  | 
  3  | function collectConsoleErrors(page: Page): string[] {
  4  |   const errors: string[] = [];
  5  |   page.on("console", (message) => {
  6  |     if (message.type() === "error") errors.push(message.text());
  7  |   });
  8  |   page.on("pageerror", (error) => errors.push(error.message));
  9  |   return errors;
  10 | }
  11 | 
  12 | async function waitForHydration(page: Page) {
  13 |   await page.waitForFunction(() => document.documentElement.dataset.storeHydrated === "true");
  14 | }
  15 | 
  16 | test("POS order lifecycle: lock, PIN unlock, customers, kitchen, payment and receipts report", async ({ page }) => {
  17 |   const errors = collectConsoleErrors(page);
  18 | 
  19 |   // The demo register starts restricted; allow kitchen tickets from this register.
  20 |   await page.goto("/manage/settings/security");
  21 |   await waitForHydration(page);
  22 |   const ticketSection = page.locator("section").filter({ hasText: "Tickets for kitchen" });
  23 |   await ticketSection.locator("select").nth(1).selectOption("Always");
  24 |   await page.getByRole("button", { name: "Save", exact: true }).click();
  25 | 
  26 |   await page.goto("/pos");
  27 |   await waitForHydration(page);
  28 |   await page.getByRole("button", { name: "Lock" }).click();
  29 |   await expect(page.getByText("Point of Sale")).toBeVisible();
  30 | 
  31 |   for (const digit of ["0", "0", "0", "0"]) {
  32 |     await page.getByRole("button", { name: digit, exact: true }).click();
  33 |   }
  34 |   await expect(page.getByRole("button", { name: "Receipt #1" })).toBeVisible();
  35 | 
  36 |   // Receipt #2 opens as an independent tab without duplicating Receipt #1.
  37 |   await page.getByRole("button", { name: "+ New", exact: true }).click();
  38 |   await expect(page.getByRole("button", { name: "Receipt #2" })).toBeVisible();
  39 |   await expect(page.getByRole("button", { name: /^Receipt #\d+$/ })).toHaveCount(2);
  40 |   await page.getByRole("button", { name: "Receipt #1" }).click();
  41 | 
  42 |   // Create a customer from the Customer tab and apply it to the check.
  43 |   await page.getByRole("button", { name: "Customer", exact: true }).click();
  44 |   await page.getByRole("button", { name: "New customer" }).click();
  45 |   await page.getByPlaceholder("Full name").fill("E2E Customer");
  46 |   await page.getByPlaceholder("Phone", { exact: true }).fill("09990001111");
  47 |   await page.getByRole("button", { name: "Save customer" }).click();
  48 |   await expect(page.getByRole("option", { name: /E2E Customer/ })).toBeAttached();
  49 |   await expect(page.getByRole("button", { name: "Customer card" })).toBeVisible();
  50 | 
  51 |   // Add a product, then route the check to the Kitchen Kit.
  52 |   await page.getByRole("button", { name: /Capucino 250ml/ }).click();
  53 |   await page.getByRole("button", { name: "To Kitchen" }).click();
  54 |   await expect(page.getByRole("button", { name: /Kitchen Kit \(2\)/ })).toBeVisible();
  55 |   await page.getByRole("button", { name: /Kitchen Kit/ }).click();
  56 |   await expect(page.getByText("2 × Capucino 250ml")).toBeVisible();
  57 |   await expect(page.getByText("1 × Croissant with chocolate")).toBeVisible();
  58 |   await page.getByRole("button", { name: "Register", exact: true }).click();
  59 | 
  60 |   // Pay the check in cash.
  61 |   await page.getByRole("button", { name: /^Pay / }).click();
  62 |   await expect(page.getByLabel("Amount tendered")).toBeVisible();
  63 |   await page.getByRole("button", { name: "Cash", exact: true }).click();
  64 |   await expect(page.getByText("Powered by Poster POS")).toBeVisible();
  65 |   await page.getByRole("button", { name: "Done" }).click();
  66 | 
  67 |   // The sale is visible in the POS order history.
  68 |   await page.getByRole("button", { name: "Orders" }).click();
  69 |   await expect(page.getByRole("heading", { name: "Order history" })).toBeVisible();
  70 |   await expect(page.getByText("#1", { exact: false }).first()).toBeVisible();
  71 |   await expect(page.getByText("Receipt #1 •", { exact: false })).toBeVisible();
  72 |   await page.locator("aside").getByRole("button", { name: "Close" }).click();
  73 | 
  74 |   // And in the Management Console receipts report.
  75 |   await page.goto("/manage/reports/receipts");
  76 |   await expect(page.getByRole("heading", { name: "Receipts" })).toBeVisible();
  77 |   await expect(page.getByRole("cell", { name: "1", exact: true }).first()).toBeVisible();
  78 |   await expect(page.getByText(/375\.20/).first()).toBeVisible();
  79 | 
> 80 |   expect(errors).toEqual([]);
     |                  ^ Error: expect(received).toEqual(expected) // deep equality
  81 | });
  82 | 
```