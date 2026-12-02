/**
 * Neon Function: PayMongo webhook receiver.
 *
 * Deploy with:
 *   neon functions deploy paymongo-webhook --src neon/functions/paymongo-webhook.ts \
 *     --env PAYMONGO_WEBHOOK_SECRET=whsec_... --env DATABASE_URL=...   (DATABASE_URL is auto-injected on Neon branches)
 *
 * Required env:
 *   PAYMONGO_WEBHOOK_SECRET — webhook signing secret from the PayMongo dashboard.
 *   DATABASE_URL            — injected automatically when deployed on a Neon branch.
 *
 * Handles `checkout_session.payment.paid` and `payment.paid` events, resolves the
 * tenant + plan from event metadata, and marks the subscription active for the
 * next 30 days.
 */
import { neon } from "@neondatabase/serverless";
import { createHmac, timingSafeEqual } from "node:crypto";

const SIGNATURE_TOLERANCE_SECONDS = 300;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

/** Parse `Paymongo-Signature: t=<ts>,te=<test sig>,li=<live sig>`. */
function parseSignatureHeader(header: string | null): { timestamp: string; signature: string } | null {
  if (!header) return null;
  const parts = new Map<string, string>();
  for (const segment of header.split(",")) {
    const [key, ...rest] = segment.trim().split("=");
    if (key && rest.length) parts.set(key, rest.join("="));
  }
  const timestamp = parts.get("t");
  const signature = parts.get("te") ?? parts.get("li");
  if (!timestamp || !signature) return null;
  return { timestamp, signature };
}

function signatureValid(rawBody: string, header: string | null, secret: string): boolean {
  const parsed = parseSignatureHeader(header);
  if (!parsed) return false;

  const sentAt = Number(parsed.timestamp) * 1000;
  if (
    !Number.isFinite(sentAt) ||
    Math.abs(Date.now() - sentAt) > SIGNATURE_TOLERANCE_SECONDS * 1000
  ) {
    return false;
  }

  const expected = createHmac("sha256", secret).update(`${parsed.timestamp}.${rawBody}`).digest("hex");
  const given = Buffer.from(parsed.signature, "utf8");
  const wanted = Buffer.from(expected, "utf8");
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}

type PaymongoEvent = {
  data?: {
    id?: string;
    attributes?: {
      type?: string;
      data?: {
        id?: string;
        attributes?: {
          reference_number?: string;
          amount?: number;
          metadata?: Record<string, string>;
        };
      };
    };
  };
};

const PLAN_IDS = new Set(["mini", "business", "pro"]);
const PLAN_AMOUNTS_PHP: Record<string, number> = {
  mini: 436,
  business: 1436,
  pro: 2426,
};

/** Accepts current ids plus legacy `starter` / `enterprise` payloads. */
function normalizePlan(raw: string | undefined): string | null {
  if (!raw) return null;
  const value = raw.trim().toLowerCase();
  if (value === "starter") return "mini";
  if (value === "enterprise") return "pro";
  return PLAN_IDS.has(value) ? value : null;
}

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method !== "POST") {
      return json({ error: "Method not allowed" }, 405);
    }

    const secret = process.env.PAYMONGO_WEBHOOK_SECRET;
    if (!secret) {
      return json({ error: "PAYMONGO_WEBHOOK_SECRET is not configured" }, 500);
    }

    const rawBody = await request.text();
    if (!signatureValid(rawBody, request.headers.get("paymongo-signature"), secret)) {
      return json({ error: "Invalid signature" }, 401);
    }

    let event: PaymongoEvent;
    try {
      event = JSON.parse(rawBody) as PaymongoEvent;
    } catch {
      return json({ error: "Invalid JSON body" }, 400);
    }

    const type = event.data?.attributes?.type ?? "";
    if (type !== "checkout_session.payment.paid" && type !== "payment.paid") {
      return json({ received: true, ignored: type || "unknown" });
    }

    const attributes = event.data?.attributes?.data?.attributes;
    const metadata = attributes?.metadata ?? {};
    const tenantId = metadata.tenant_id ?? metadata.tenantId ?? attributes?.reference_number ?? null;
    const plan = normalizePlan(metadata.planId ?? metadata.plan_id ?? metadata.plan);

    if (!tenantId || !plan) {
      return json({ error: "Missing tenantId or plan in event metadata" }, 400);
    }

    const sql = neon(process.env.DATABASE_URL!);
    const updated = await sql`
      UPDATE tenants
      SET plan = ${plan},
          subscription_status = 'active',
          current_period_end = NOW() + INTERVAL '30 days',
          trial_ends_at = NULL,
          onboarding_completed = true
      WHERE id = ${tenantId}
      RETURNING id
    `;

    if (updated.length === 0) {
      return json({ error: "Tenant not found" }, 404);
    }

    const providerRef =
      event.data?.attributes?.data?.id ??
      event.data?.id ??
      attributes?.reference_number ??
      `${tenantId}_${plan}`;
    const invoiceNumber = `PM-${providerRef}`;
    const amountPhp =
      typeof attributes?.amount === "number" && attributes.amount > 0
        ? (attributes.amount / 100).toFixed(2)
        : String(PLAN_AMOUNTS_PHP[plan] ?? 436);

    await sql`
      INSERT INTO invoices (
        id, tenant_id, number, plan, amount, currency, status, provider, provider_reference, paid_at
      )
      VALUES (
        ${`inv_${providerRef}`},
        ${tenantId},
        ${invoiceNumber},
        ${plan},
        ${amountPhp},
        'PHP',
        'paid',
        'paymongo',
        ${providerRef},
        NOW()
      )
      ON CONFLICT (tenant_id, number) DO NOTHING
    `;

    return json({ received: true });
  },
};
