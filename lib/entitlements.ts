import { normalizePlanId, PLANS, type PlanId } from "./plans";

export type FeatureKey =
  | "modifiers"
  | "promotions"
  | "delivery"
  | "payroll"
  | "reservations"
  | "backdated_menu"
  | "butchery"
  | "advanced_rbac";

export type PlanLimits = {
  plan: PlanId;
  maxItems: number;
  features: Record<FeatureKey, boolean>;
};

const FEATURE_MIN_PLAN: Record<FeatureKey, PlanId> = {
  modifiers: "business",
  promotions: "business",
  delivery: "business",
  payroll: "business",
  reservations: "pro",
  backdated_menu: "pro",
  butchery: "pro",
  advanced_rbac: "pro",
};

const PLAN_RANK: Record<PlanId, number> = {
  mini: 1,
  business: 2,
  pro: 3,
};

export function getPlanLimits(rawPlan: string | null | undefined): PlanLimits {
  const plan = normalizePlanId(rawPlan);
  const rank = PLAN_RANK[plan];
  return {
    plan,
    maxItems: PLANS[plan].productLimit,
    features: {
      modifiers: rank >= PLAN_RANK[FEATURE_MIN_PLAN.modifiers],
      promotions: rank >= PLAN_RANK[FEATURE_MIN_PLAN.promotions],
      delivery: rank >= PLAN_RANK[FEATURE_MIN_PLAN.delivery],
      payroll: rank >= PLAN_RANK[FEATURE_MIN_PLAN.payroll],
      reservations: rank >= PLAN_RANK[FEATURE_MIN_PLAN.reservations],
      backdated_menu: rank >= PLAN_RANK[FEATURE_MIN_PLAN.backdated_menu],
      butchery: rank >= PLAN_RANK[FEATURE_MIN_PLAN.butchery],
      advanced_rbac: rank >= PLAN_RANK[FEATURE_MIN_PLAN.advanced_rbac],
    },
  };
}

export function hasFeature(rawPlan: string | null | undefined, feature: FeatureKey): boolean {
  return getPlanLimits(rawPlan).features[feature];
}

export function requiredPlanForFeature(feature: FeatureKey): PlanId {
  return FEATURE_MIN_PLAN[feature];
}

export function nextPlanForItemCap(rawPlan: string | null | undefined): PlanId | null {
  const plan = normalizePlanId(rawPlan);
  if (plan === "mini") return "business";
  if (plan === "business") return "pro";
  return null;
}

export type SubscriptionState = {
  plan?: string | null;
  subscriptionStatus?: string | null;
  trialEndsAt?: Date | string | null;
};

/**
 * Returns true when the tenant has an active paid subscription or is within
 * its 15-day free trial window. Returns false for `past_due` or expired trials.
 */
export function isSubscriptionActive(state: SubscriptionState, now: Date = new Date()): boolean {
  const status = (state.subscriptionStatus ?? "trialing").toLowerCase();
  if (status === "active") return true;
  if (status === "trialing") {
    if (!state.trialEndsAt) return true;
    const endsAt = state.trialEndsAt instanceof Date ? state.trialEndsAt : new Date(state.trialEndsAt);
    return Number.isFinite(endsAt.getTime()) ? endsAt.getTime() >= now.getTime() : true;
  }
  return false;
}

export const SUBSCRIPTION_REQUIRED_PAYLOAD = {
  error: "SUBSCRIPTION_REQUIRED",
  upgradeUrl: "/manage/settings/billing",
} as const;

export function planLimitReachedPayload(current: number, limit: number, requiredPlan: PlanId | null) {
  return {
    error: "PLAN_LIMIT_REACHED",
    feature: "catalog_items",
    limit,
    current,
    requiredPlan,
  };
}

export function featureLockedPayload(feature: FeatureKey) {
  return {
    error: "FEATURE_LOCKED",
    feature,
    requiredPlan: requiredPlanForFeature(feature),
    upgradeUrl: "/manage/settings/billing",
  };
}
