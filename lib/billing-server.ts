/** Server-side plan activation shared by the PayMongo webhook and sandbox confirm. */
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { PLANS, normalizePlanId, type PlanId } from "./plans";

export type PaidPlanResult = {
  ok: boolean;
  mode: "postgres" | "local";
  tenantId: string;
  plan: PlanId;
  invoiceNumber: string;
  trialEndsAt: string;
};

/** Accepts current ids plus legacy `starter` / `enterprise` payloads. */
export function isPlanId(value: unknown): value is PlanId | "starter" | "enterprise" {
  return (
    typeof value === "string" &&
    (value === "mini" || value === "business" || value === "pro" || value === "starter" || value === "enterprise")
  );
}

/**
 * Activate `plan` for a tenant, record a Paid invoice covering the next 30
 * days and clear `trialEndsAt` so the store stops showing the trial banner.
 * Safe to call twice for the same webhook reference.
 */
export async function applyPaidPlan(input: {
  tenantId: string;
  plan: PlanId | string;
  amount?: number;
  invoiceNumber?: string;
  reference?: string | null;
}): Promise<PaidPlanResult> {
  const plan = normalizePlanId(input.plan);
  const invoiceNumber = input.invoiceNumber ?? `INV-${Date.now()}`;
  // Paid stores clear the trial marker; the invoice `paidAt` is the billing
  // period anchor (renewals simply insert another paid invoice).
  const trialEndsAt = null;
  const periodEndsAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

  const db = getDb();
  if (!db) {
    return {
      ok: true,
      mode: "local",
      tenantId: input.tenantId,
      plan,
      invoiceNumber,
      trialEndsAt: periodEndsAt.toISOString(),
    };
  }

  await db
    .update(schema.tenants)
    .set({ plan, trialEndsAt, onboardingCompleted: true })
    .where(eq(schema.tenants.id, input.tenantId));

  await db
    .insert(schema.invoices)
    .values({
      id: randomUUID(),
      tenantId: input.tenantId,
      number: invoiceNumber,
      plan,
      amount: String(input.amount ?? PLANS[plan].monthlyPricePhp),
      currency: "PHP",
      status: "paid",
      provider: "paymongo",
      providerReference: input.reference ?? null,
      paidAt: new Date(),
    })
    .onConflictDoNothing();

  return {
    ok: true,
    mode: "postgres",
    tenantId: input.tenantId,
    plan,
    invoiceNumber,
    trialEndsAt: periodEndsAt.toISOString(),
  };
}
