/** Subscription plan tiers and limit checks for Access → Locations / Tablets. */
import type { ConsoleState } from "./console-data";
import { PLANS, normalizePlanId, getPlanById, type PlanDefinition, type PlanId } from "./plans";

export type { PlanId };
export type PlanResource = "locations" | "registers" | "employees";

export type BillingPlan = {
  id: PlanId;
  name: string;
  /** Monthly price in Philippine pesos. */
  price: number;
  limits: Record<PlanResource, number>;
  description: string;
};

/** Register/location/staff caps per tier; `Infinity` renders as “Unlimited”. */
const PLAN_RESOURCE_LIMITS: Record<PlanId, Record<PlanResource, number>> = {
  mini: { locations: 1, registers: 1, employees: 5 },
  business: { locations: 3, registers: 5, employees: 25 },
  pro: { locations: Number.POSITIVE_INFINITY, registers: Number.POSITIVE_INFINITY, employees: Number.POSITIVE_INFINITY },
};

function toBillingPlan(plan: PlanDefinition): BillingPlan {
  return {
    id: plan.id,
    name: plan.name,
    price: plan.monthlyPricePhp,
    limits: PLAN_RESOURCE_LIMITS[plan.id],
    description: plan.tagline,
  };
}

export const BILLING_PLANS: Record<PlanId, BillingPlan> = {
  mini: toBillingPlan(PLANS.mini),
  business: toBillingPlan(PLANS.business),
  pro: toBillingPlan(PLANS.pro),
};

/** The plan new stores and the demo tenant ship on. */
export const DEFAULT_PLAN: PlanId = "pro";

export function getPlan(id: PlanId | string | null | undefined): BillingPlan {
  return BILLING_PLANS[normalizePlanId(id)];
}

export function planLimit(id: PlanId | string | null | undefined, resource: PlanResource): number {
  return getPlan(id).limits[resource];
}

export function planLimitLabel(value: number): string {
  return Number.isFinite(value) ? String(value) : "Unlimited";
}

/** True when adding one more resource stays within the tier cap. */
export function withinPlanLimit(id: PlanId | string | null | undefined, resource: PlanResource, currentCount: number): boolean {
  return currentCount + 1 <= planLimit(id, resource);
}

export function planUsage(state: ConsoleState, resource: PlanResource): number {
  if (resource === "locations") return state.locations.length;
  if (resource === "registers") return state.registers.length;
  return state.employees.length;
}

export function planForState(state: ConsoleState): PlanId {
  return normalizePlanId(state.plan);
}

export { getPlanById, normalizePlanId };
