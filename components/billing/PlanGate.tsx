"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Lock, Sparkles } from "lucide-react";
import { hasFeature, requiredPlanForFeature, type FeatureKey } from "@/lib/entitlements";
import { PLANS, type PlanId } from "@/lib/plans";
import { usePosStore } from "@/lib/pos-store";

type PlanGateProps = {
  feature: FeatureKey;
  requiredPlan?: PlanId;
  title?: string;
  description?: string;
  children: ReactNode;
};

export function PlanGate({ feature, requiredPlan, title, description, children }: PlanGateProps) {
  const { state } = usePosStore();
  const currentPlan = state.plan ?? "mini";

  if (hasFeature(currentPlan, feature)) {
    return <>{children}</>;
  }

  const targetPlan = requiredPlan ?? requiredPlanForFeature(feature);
  const planDef = PLANS[targetPlan];

  return (
    <div className="rounded-xl border border-[#E5E8EC] bg-[#F7F8FA] p-6 text-center dark:border-[#33373E] dark:bg-[#1D2024]">
      <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
        <Lock className="h-5 w-5" />
      </div>
      <h3 className="text-base font-semibold text-[#1F2328] dark:text-[#E6E8EC]">
        {title ?? `${planDef.name} Plan Feature`}
      </h3>
      <p className="mx-auto mt-1.5 max-w-md text-xs text-slate-500 dark:text-slate-400">
        {description ??
          `Upgrade to the ${planDef.name} plan (₱${planDef.monthlyPricePhp.toLocaleString()}/mo) to unlock this module for your store.`}
      </p>
      <div className="mt-4">
        <Link
          href={`/manage/settings/billing?highlight=${targetPlan}`}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#1DB954] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#19a34a]"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Upgrade to {planDef.name}
        </Link>
      </div>
    </div>
  );
}
