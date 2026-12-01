/**
 * Canonical subscription catalog for TanAwa POS (Phase 7).
 *
 * Single source of truth for `/pricing`, Settings → Billing, the PayMongo
 * webhook and the platform admin console. Legacy `starter` / `enterprise`
 * values from earlier phases normalize onto `mini` / `pro`.
 */

export type PlanId = "mini" | "business" | "pro";

export type PlanDefinition = {
  id: PlanId;
  name: "Mini" | "Business" | "Pro";
  badge?: "Popular";
  /** Monthly price in Philippine pesos. */
  monthlyPricePhp: number;
  /** Effective monthly price when billed annually (15% off). */
  annualMonthlyPricePhp: number;
  /** Exact integer amount sent to PayMongo. */
  paymongoCentavos: number;
  /** Products + recipes included in the catalog. */
  productLimit: number;
  tagline: string;
  highlights: string[];
};

export const PLAN_IDS: PlanId[] = ["mini", "business", "pro"];

export const PLANS: Record<PlanId, PlanDefinition> = {
  mini: {
    id: "mini",
    name: "Mini",
    monthlyPricePhp: 436,
    annualMonthlyPricePhp: 370,
    paymongoCentavos: 43600,
    productLimit: 100,
    tagline: "Small-menu cafés, milk tea bars and specialty shops that need smart inventory.",
    highlights: [
      "Up to 100 products & recipes",
      "POS, floor plan, offline mode",
      "Recipe stock deductions & supplier catalog",
      "Sales reports, cash shifts & VAT exports",
    ],
  },
  business: {
    id: "business",
    name: "Business",
    badge: "Popular",
    monthlyPricePhp: 1436,
    annualMonthlyPricePhp: 1220,
    paymongoCentavos: 143600,
    productLimit: 300,
    tagline: "Growing restaurants automating modifiers, promos, delivery and payroll.",
    highlights: [
      "Every Mini feature, plus:",
      "Up to 300 products & recipes",
      "Dish modifiers, promotions & delivery tracking",
      "Employee shifts & payroll",
      "Kitchen Display System (KDS)",
    ],
  },
  pro: {
    id: "pro",
    name: "Pro",
    monthlyPricePhp: 2426,
    annualMonthlyPricePhp: 2062,
    paymongoCentavos: 242600,
    productLimit: 1500,
    tagline: "High-volume venues and multi-station teams that need strict access control.",
    highlights: [
      "Every Business feature, plus:",
      "Up to 1,500 products & recipes",
      "Table reservations",
      "Batch / butchery yield management",
      "Advanced granular PIN & role access control",
    ],
  },
};

/** `✓` included, `+` optional add-on, `—` not included, `<number>` included quota. */
export type PlanComparisonValue = string;

export type PlanComparisonRow = {
  label: string;
  values: Record<PlanId, PlanComparisonValue>;
};

export type PlanComparisonSection = {
  title: string;
  rows: PlanComparisonRow[];
};

function row(label: string, mini: PlanComparisonValue, business: PlanComparisonValue, pro: PlanComparisonValue): PlanComparisonRow {
  return { label, values: { mini, business, pro } };
}

export const PLAN_COMPARISON_SECTIONS: PlanComparisonSection[] = [
  {
    title: "POS",
    rows: [
      row("Multi-device POS (Web, iOS, Android, Windows, Mac)", "✓", "✓", "✓"),
      row("Offline-first mode", "✓", "✓", "✓"),
      row("Floor plan & table map", "✓", "✓", "✓"),
      row("Table reservations", "—", "—", "✓"),
      row("Additional POS registers", "+", "+", "+"),
      row("Mobile waiter mode", "—", "+", "+"),
    ],
  },
  {
    title: "Menu",
    rows: [
      row("Number of products and recipes", "100", "300", "1,500"),
      row("Menu management", "✓", "✓", "✓"),
      row("ABC sales analysis", "✓", "✓", "✓"),
      row("Stop list / out-of-stock toggle", "✓", "✓", "✓"),
      row("Dish modifiers & add-on groups", "—", "✓", "✓"),
      row("Backdated menu & recipe edits", "—", "—", "✓"),
      row("QR menu & customer reviews", "+", "+", "+"),
    ],
  },
  {
    title: "Inventory",
    rows: [
      row("Auto/manual ingredient stock deductions", "✓", "✓", "✓"),
      row("Excel/CSV bulk supply import", "✓", "✓", "✓"),
      row("Inventory stock checks & variance audit", "✓", "✓", "✓"),
      row("Ingredient movement ledger", "✓", "✓", "✓"),
      row("Batch / butchery yield management", "—", "—", "✓"),
      row("Supply entry from supplier invoice", "+", "+", "+"),
    ],
  },
  {
    title: "Finance",
    rows: [
      row("Sales reports & analytics", "✓", "✓", "✓"),
      row("Real-time console & mobile reporting", "✓", "✓", "✓"),
      row("Cash shifts & X/Z-readings", "✓", "✓", "✓"),
      row("Cash flow & VAT/BIR CSV exports", "✓", "✓", "✓"),
      row("Profit & Loss (P&L) statement", "+", "+", "+"),
      row("Bank statement import", "+", "+", "+"),
    ],
  },
  {
    title: "Kitchen",
    rows: [
      row("Thermal receipt & kitchen ticket printing", "✓", "✓", "✓"),
      row("Production stations (Bar, Kitchen, Pastry)", "✓", "✓", "✓"),
      row("Kitchen Display System (KDS)", "—", "+", "+"),
    ],
  },
  {
    title: "Marketing",
    rows: [
      row("Customer database", "✓", "✓", "✓"),
      row("Loyalty & bonus points", "✓", "✓", "✓"),
      row("Automated promotions & happy-hour rules", "—", "✓", "✓"),
      row("QR menu & reviews", "+", "+", "+"),
    ],
  },
  {
    title: "Delivery",
    rows: [row("Delivery channel & rider fee tracking", "—", "✓", "✓")],
  },
  {
    title: "Team",
    rows: [
      row("Unlimited staff accounts", "✓", "✓", "✓"),
      row("Employee shift time tracking", "—", "✓", "✓"),
      row("Payroll & commission calculation", "—", "✓", "✓"),
      row("Advanced granular PIN & role access control", "—", "—", "✓"),
    ],
  },
  {
    title: "Chain",
    rows: [row("Multi-branch / franchise management", "+", "+", "+")],
  },
  {
    title: "Support",
    rows: [
      row("24/7 chat support", "✓", "✓", "✓"),
      row("Priority phone support", "—", "✓", "✓"),
    ],
  },
];

export const DEFAULT_PLAN_ID: PlanId = "pro";

/** New self-serve sign-ups get a 15-day free trial. */
export const TRIAL_DAYS = 15;

/**
 * Legacy `starter` / `enterprise` rows normalize onto the current tiers so old
 * database records, fixtures and API payloads never fail validation.
 */
export function normalizePlanId(rawPlan?: string | null): PlanId {
  if (rawPlan === "mini" || rawPlan === "starter") return "mini";
  if (rawPlan === "business") return "business";
  if (rawPlan === "pro" || rawPlan === "enterprise") return "pro";
  return DEFAULT_PLAN_ID;
}

export function getPlanById(rawPlan?: string | null): PlanDefinition {
  return PLANS[normalizePlanId(rawPlan)];
}

/** Estimated MRR for a list of active paid plan ids, in Philippine pesos. */
export function calculateMonthlyRecurringRevenuePhp(activePaidPlans: string[]): number {
  return activePaidPlans.reduce((total, plan) => total + getPlanById(plan).monthlyPricePhp, 0);
}
