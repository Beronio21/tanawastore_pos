"use client";

import Link from "next/link";
import { isSubscriptionActive } from "@/lib/entitlements";
import { usePosStore } from "@/lib/pos-store";

/** Sticky 32px subscription banner shown on every console and POS screen. */
export function TopTrialBanner() {
  const { state, actions } = usePosStore();

  if (state.subscriptionStatus === "Paid") return null;

  const active = isSubscriptionActive({
    plan: state.plan,
    subscriptionStatus: "trialing",
    trialEndsAt: state.trialEndsAt,
  });

  if (!active) {
    return (
      <div className="sticky top-0 z-50 flex h-8 shrink-0 items-center justify-center bg-rose-600 px-3 py-0.5 text-center text-[11px] font-medium leading-tight text-white">
        <p className="line-clamp-2">
          Your free trial has expired. Upgrade your plan to continue creating items and opening POS shifts.
          <Link
            href="/manage/settings/billing"
            className="ml-1.5 font-semibold underline underline-offset-2 hover:text-rose-100"
          >
            Upgrade now
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div className="sticky top-0 z-50 flex h-8 shrink-0 items-center justify-center bg-[#0077FF] px-3 py-0.5 text-center text-[11px] font-medium leading-tight text-white">
      <p className="line-clamp-2">
        Trial period ends on 7 December 2026 year. To avoid blocking the POS, pay for the subscription.
        <button
          type="button"
          onClick={() => actions.openModal("subscription")}
          className="ml-1 cursor-pointer font-semibold underline underline-offset-2 hover:text-sky-100"
        >
          Pay
        </button>
      </p>
    </div>
  );
}
