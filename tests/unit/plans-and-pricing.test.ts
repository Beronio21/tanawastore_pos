import { describe, expect, it } from "vitest";
import {
  PLANS,
  PLAN_COMPARISON_SECTIONS,
  calculateMonthlyRecurringRevenuePhp,
  getPlanById,
  normalizePlanId,
} from "@/lib/plans";

describe("subscription plan catalog", () => {
  it("prices Mini at ₱436 with 100 catalog items", () => {
    expect(PLANS.mini.monthlyPricePhp).toBe(436);
    expect(PLANS.mini.paymongoCentavos).toBe(43600);
    expect(PLANS.mini.productLimit).toBe(100);
  });

  it("prices Business at ₱1,436 with 300 catalog items", () => {
    expect(PLANS.business.monthlyPricePhp).toBe(1436);
    expect(PLANS.business.paymongoCentavos).toBe(143600);
    expect(PLANS.business.productLimit).toBe(300);
    expect(PLANS.business.badge).toBe("Popular");
  });

  it("prices Pro at ₱2,426 with 1,500 catalog items", () => {
    expect(PLANS.pro.monthlyPricePhp).toBe(2426);
    expect(PLANS.pro.paymongoCentavos).toBe(242600);
    expect(PLANS.pro.productLimit).toBe(1500);
  });

  it("applies the 15% annual discount to the monthly equivalent", () => {
    expect(PLANS.mini.annualMonthlyPricePhp).toBe(370);
    expect(PLANS.business.annualMonthlyPricePhp).toBe(1220);
    expect(PLANS.pro.annualMonthlyPricePhp).toBe(2062);
  });
});

describe("legacy plan normalization", () => {
  it("maps starter to mini and enterprise to pro", () => {
    expect(normalizePlanId("starter")).toBe("mini");
    expect(normalizePlanId("enterprise")).toBe("pro");
    expect(normalizePlanId("mini")).toBe("mini");
    expect(normalizePlanId("business")).toBe("business");
    expect(normalizePlanId("pro")).toBe("pro");
  });

  it("resolves plan definitions and defaults for missing values", () => {
    expect(getPlanById("starter").name).toBe("Mini");
    expect(getPlanById("enterprise").name).toBe("Pro");
    expect(getPlanById(null).name).toBe("Pro");
  });
});

describe("MRR calculation", () => {
  it("sums Mini, Business and Pro to ₱4,298", () => {
    expect(calculateMonthlyRecurringRevenuePhp(["mini", "business", "pro"])).toBe(4298);
  });

  it("normalizes legacy plan ids before summing", () => {
    expect(calculateMonthlyRecurringRevenuePhp(["starter", "pro"])).toBe(436 + 2426);
  });
});

describe("comparison matrix", () => {
  it("covers all ten operational categories", () => {
    expect(PLAN_COMPARISON_SECTIONS.map((section) => section.title)).toEqual([
      "POS",
      "Menu",
      "Inventory",
      "Finance",
      "Kitchen",
      "Marketing",
      "Delivery",
      "Team",
      "Chain",
      "Support",
    ]);
  });

  it("gates pro-only and business-only rows correctly", () => {
    const tableReservations = PLAN_COMPARISON_SECTIONS[0].rows.find((row) => row.label === "Table reservations");
    expect(tableReservations?.values).toEqual({ mini: "—", business: "—", pro: "✓" });

    const modifiers = PLAN_COMPARISON_SECTIONS[1].rows.find((row) => row.label === "Dish modifiers & add-on groups");
    expect(modifiers?.values).toEqual({ mini: "—", business: "✓", pro: "✓" });
  });
});
