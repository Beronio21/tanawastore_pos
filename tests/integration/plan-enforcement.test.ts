import { describe, expect, it } from "vitest";
import {
  getPlanLimits,
  nextPlanForItemCap,
  planLimitReachedPayload,
} from "@/lib/entitlements";

describe("plan catalog cap enforcement", () => {
  it.each([
    { plan: "mini", expectedLimit: 100, expectedNext: "business" },
    { plan: "business", expectedLimit: 300, expectedNext: "pro" },
    { plan: "pro", expectedLimit: 1500, expectedNext: null },
  ] as const)("enforces $expectedLimit item cap for $plan", ({ plan, expectedLimit, expectedNext }) => {
    const limits = getPlanLimits(plan);
    expect(limits.maxItems).toBe(expectedLimit);

    const payload = planLimitReachedPayload(expectedLimit, limits.maxItems, nextPlanForItemCap(plan));
    expect(payload).toEqual({
      error: "PLAN_LIMIT_REACHED",
      feature: "catalog_items",
      limit: expectedLimit,
      current: expectedLimit,
      requiredPlan: expectedNext,
    });
  });
});
