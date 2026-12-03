import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { createPaymongoCheckout, paymongoSecretKey, toCentavos } from "@/lib/paymongo";
import { PLANS, normalizePlanId, type PlanId } from "@/lib/plans";
import { REGISTER_COOKIE, cookieFromRequest, getRequestTenantContext } from "@/lib/tenant";

const METHODS = ["GCash", "Maya", "QR Ph", "Card"];

/** POST /api/v1/payments/paymongo/intent — create a PHP payment intent/checkout. */
export async function POST(request: Request) {
  const tenant = await getRequestTenantContext(cookieFromRequest(request, REGISTER_COOKIE));
  if (!tenant) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  let body: { amount?: number; method?: string; reference?: string; description?: string; planId?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // A plan checkout always charges the canonical price for that tier.
  const requestedPlan = body.planId ? normalizePlanId(body.planId) : null;
  const plan = body.planId ? PLANS[requestedPlan as PlanId] : null;
  const amount = plan ? plan.monthlyPricePhp : Number(body.amount ?? 0);
  const method = body.method ?? "QR Ph";
  if (!Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json({ error: "amount must be greater than zero" }, { status: 400 });
  }
  if (!METHODS.includes(method)) {
    return NextResponse.json({ error: `method must be one of ${METHODS.join(", ")}` }, { status: 400 });
  }

  if (!paymongoSecretKey()) {
    const paymentIntentId = `pi_sandbox_${randomUUID()}`;
    return NextResponse.json({
      paymentIntentId,
      checkoutUrl: null,
      qrCodeData: `https://sandbox.paymongo.test/qr/${paymentIntentId}`,
      mode: "sandbox",
      method,
      amount,
      centavos: toCentavos(amount),
    });
  }

  try {
    // Subscription checkouts return to Billing; in-store POS payments return to /pos.
    const base = new URL(request.url).origin;
    const successUrl = plan
      ? `${base}/manage/settings/billing?checkout=success&plan=${plan.id}`
      : `${base}/pos`;
    const cancelUrl = plan ? `${base}/manage/settings/billing?checkout=cancelled` : `${base}/pos`;
    const intent = await createPaymongoCheckout({
      amount,
      method,
      description: plan ? `TanAwa ${plan.name} plan` : body.description ?? `TanAwa POS ${method} payment`,
      reference: body.reference ?? tenant.tenantId,
      metadata: {
        tenant_id: tenant.tenantId,
        ...(plan ? { planId: plan.id } : {}),
      },
      successUrl,
      cancelUrl,
    });
    return NextResponse.json({ ...intent, centavos: toCentavos(amount) });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "PayMongo request failed" },
      { status: 502 },
    );
  }
}
