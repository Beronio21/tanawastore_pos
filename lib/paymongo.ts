
/**
 * PayMongo (Philippines) helpers.
 *
 * Live calls happen only when `PAYMONGO_SECRET_KEY` is set; otherwise the POS
 * uses the sandbox simulator so CI and offline demos never need network access.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { PLANS, type PlanId } from "./plans";

export const PAYMONGO_API = "https://api.paymongo.com/v1";

export type PaymongoMode = "live" | "sandbox";

export type PaymongoIntent = {
  paymentIntentId: string;
  checkoutUrl: string | null;
  qrCodeData: string | null;
  mode: PaymongoMode;
  method: string;
  amount: number;
};

/**
 * Sanitized PayMongo secret key: trims whitespace and strips surrounding
 * single/double quotes that get pasted into .env files.
 */
export function paymongoSecretKey(): string | null {
  const raw = process.env.PAYMONGO_SECRET_KEY;
  if (!raw) return null;
  const key = raw.trim().replace(/^['"]|['"]$/g, "");
  return key || null;
}

/** Sanitized key or a thrown diagnostic when missing/malformed. */
export function requirePaymongoSecretKey(): string {
  const key = paymongoSecretKey();
  if (!key) throw new Error("PAYMONGO_SECRET_KEY is not configured");
  if (!key.startsWith("sk_test_") && !key.startsWith("sk_live_")) {
    throw new Error(
      "PAYMONGO_SECRET_KEY is invalid: expected a PayMongo secret key starting with sk_test_ or sk_live_ (check for extra whitespace or quotes in .env.local)",
    );
  }
  return key;
}

export function paymongoConfigured(): boolean {
  return paymongoSecretKey() !== null;
}

export function paymongoPublicKey(): string {
  return process.env.NEXT_PUBLIC_PAYMONGO_PUBLIC_KEY ?? process.env.EXPO_PUBLIC_PAYMONGO_PUBLIC_KEY ?? "";
}

export function paymongoMode(): PaymongoMode {
  return paymongoConfigured() ? "live" : "sandbox";
}

/** PayMongo amounts are integer centavos. */
export function toCentavos(amount: number): number {
  return Math.max(0, Math.round((Number(amount) || 0) * 100));
}

export function paymongoHeaders(secret: string): Record<string, string> {
  return {
    Authorization: `Basic ${Buffer.from(`${secret}:`).toString("base64")}`,
    "Content-Type": "application/json",
    Accept: "application/json",
  };
}

/**
 * Verify the `Paymongo-Signature` header: `t=<ts>,te=<test sig>,li=<live sig>`.
 * The signed payload is `${timestamp}.${rawBody}` (HMAC-SHA256, hex).
 */
export function verifyPaymongoSignature(
  rawBody: string,
  header: string | null | undefined,
  secret: string | null | undefined,
  options: { toleranceSeconds?: number; now?: number } = {},
): boolean {
  if (!header || !secret) return false;
  const parts = new Map<string, string>();
  for (const segment of header.split(",")) {
    const [key, ...rest] = segment.trim().split("=");
    if (key && rest.length) parts.set(key, rest.join("="));
  }
  const timestamp = parts.get("t");
  const signature = parts.get("te") ?? parts.get("li");
  if (!timestamp || !signature) return false;

  if (options.toleranceSeconds) {
    const sent = Number(timestamp) * 1000;
    const now = options.now ?? Date.now();
    if (!Number.isFinite(sent) || Math.abs(now - sent) > options.toleranceSeconds * 1000) return false;
  }

  const expected = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
  const given = Buffer.from(signature, "utf8");
  const wanted = Buffer.from(expected, "utf8");
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}

/** Map a subscription amount (centavos) back to a plan tier. */
export function planForAmount(centavos: number): PlanId | null {
  for (const plan of Object.values(PLANS)) {
    if (plan.paymongoCentavos === centavos) return plan.id;
  }
  return null;
}

export type CheckoutInput = {
  amount: number;
  method: string;
  description: string;
  reference: string;
  /** Copied onto the PayMongo session; the billing webhook reads `planId`. */
  metadata?: Record<string, string>;
  successUrl?: string;
  cancelUrl?: string;
};

/**
 * Philippine e-wallets offered on the hosted PayMongo checkout page.
 * Ordered richest-first; each rung drops the methods most likely to be
 * disabled on test/sandbox merchant accounts (qrph, grab_pay) before
 * falling back to plain card payments.
 */
const CHECKOUT_METHOD_LADDER: string[][] = [
  ["card", "gcash", "paymaya", "grab_pay", "qrph"],
  ["card", "gcash", "paymaya", "grab_pay"],
  ["card", "gcash", "paymaya"],
  ["card", "gcash"],
  ["card"],
];

/** Statuses that can indicate an unsupported payment_method_types combo. */
const RETRYABLE_CHECKOUT_STATUSES = new Set([400, 404, 422]);

/** Create a PayMongo Checkout Session. Throws on non-2xx responses. */
export async function createPaymongoCheckout(input: CheckoutInput): Promise<PaymongoIntent> {
  const secret = requirePaymongoSecretKey();
  const url = `${PAYMONGO_API}/checkout_sessions`;

  const body = (paymentMethodTypes: string[]) =>
    JSON.stringify({
      data: {
        attributes: {
          send_email_receipt: false,
          show_description: true,
          show_line_items: true,
          description: input.description,
          reference_number: input.reference,
          metadata: input.metadata ?? {},
          payment_method_types: paymentMethodTypes,
          line_items: [
            {
              currency: "PHP",
              amount: toCentavos(input.amount),
              name: input.description,
              quantity: 1,
            },
          ],
          success_url: input.successUrl ?? "http://localhost:3000/pos",
          cancel_url: input.cancelUrl ?? "http://localhost:3000/pos",
        },
      },
    });

  // Some methods (e.g. qrph) may not be enabled on the merchant account; on a
  // retryable failure walk down the ladder so checkout creation never
  // hard-fails on an unsupported payment method type.
  let response: Response | null = null;
  let lastError = "";
  for (const methods of CHECKOUT_METHOD_LADDER) {
    response = await fetch(url, {
      method: "POST",
      headers: paymongoHeaders(secret),
      body: body(methods),
    });
    if (response.ok) break;
    lastError = await response.text();
    console.error(
      `PayMongo checkout failed: POST ${url} status=${response.status} methods=[${methods.join(",")}] body=${lastError.slice(0, 500)}`,
    );
    if (!RETRYABLE_CHECKOUT_STATUSES.has(response.status)) break;
  }

  if (!response?.ok) {
    throw new Error(
      `PayMongo checkout failed (POST ${url} ${response?.status ?? "network"}): ${(lastError || "").slice(0, 300)}`,
    );
  }

  const json = (await response.json()) as {
    data?: { id?: string; attributes?: { checkout_url?: string } };
  };
  const id = json.data?.id ?? `cs_${Date.now()}`;
  return {
    paymentIntentId: id,
    checkoutUrl: json.data?.attributes?.checkout_url ?? null,
    qrCodeData: null,
    mode: "live",
    method: input.method,
    amount: input.amount,
  };
}
