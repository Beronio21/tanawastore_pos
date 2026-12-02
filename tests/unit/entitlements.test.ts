import { describe, expect, it } from "vitest";
import {
  getPlanLimits,
  hasFeature,
  isSubscriptionActive,
  requiredPlanForFeature,
  type FeatureKey,
} from "@/lib/entitlements";

describe("lib/entitlements", () => {
  it("returns correct item limits for mini, business, and pro", () => {
    expect(getPlanLimits("mini").maxItems).toBe(100);
    expect(getPlanLimits("business").maxItems).toBe(300);
    expect(getPlanLimits("pro").maxItems).toBe(1500);
  });

  it("normalizes legacy starter -> mini and enterprise -> pro", () => {
    expect(getPlanLimits("starter").plan).toBe("mini");
    expect(getPlanLimits("starter").maxItems).toBe(100);
    expect(getPlanLimits("enterprise").plan).toBe("pro");
    expect(getPlanLimits("enterprise").maxItems).toBe(1500);
    expect(getPlanLimits(undefined).plan).toBe("pro");
  });

  it("enforces feature gates per tier", () => {
    const businessFeatures: FeatureKey[] = ["modifiers", "promotions", "delivery", "payroll"];
    const proFeatures: FeatureKey[] = ["reservations", "backdated_menu", "butchery", "advanced_rbac"];

    for (const f of businessFeatures) {
      expect(hasFeature("mini", f)).toBe(false);
      expect(hasFeature("business", f)).toBe(true);
      expect(hasFeature("pro", f)).toBe(true);
      expect(requiredPlanForFeature(f)).toBe("business");
    }

    for (const f of proFeatures) {
      expect(hasFeature("mini", f)).toBe(false);
      expect(hasFeature("business", f)).toBe(false);
      expect(hasFeature("pro", f)).toBe(true);
      expect(requiredPlanForFeature(f)).toBe("pro");
    }
  });

  it("evaluates subscription active & trial expiration states", () => {
    const now = new Date("2026-12-01T12:00:00Z");
    expect(isSubscriptionActive({ subscriptionStatus: "active" }, now)).toBe(true);
    expect(
      isSubscriptionActive({ subscriptionStatus: "trialing", trialEndsAt: "2026-12-07T00:00:00Z" }, now),
    ).toBe(true);
    expect(
      isSubscriptionActive({ subscriptionStatus: "trialing", trialEndsAt: "2026-11-30T00:00:00Z" }, now),
    ).toBe(false);
    expect(isSubscriptionActive({ subscriptionStatus: "past_due" }, now)).toBe(false);
  });
});
