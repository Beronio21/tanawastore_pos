"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Check, Plus } from "lucide-react";
import { formatPesoWhole } from "@/lib/format";
import { PLANS, PLAN_IDS } from "@/lib/plans";
import { PlanComparisonTable } from "./PlanComparisonTable";

const CARD_HEADER: Record<string, string> = {
  mini: "bg-sky-500",
  business: "bg-[#2274E0]",
  pro: "bg-indigo-600",
};

const peso = formatPesoWhole;

export function PricingPage({ signedIn = false }: { signedIn?: boolean }) {
  const [billing, setBilling] = useState<"monthly" | "annual">("monthly");

  return (
    <main className="min-h-screen bg-[#F7F8FA] text-[#1F2328] dark:bg-[#24272C] dark:text-[#E6E8EC]">
      <header className="border-b border-[#E5E8EC] bg-white dark:border-[#33373E] dark:bg-[#1D2024]">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Link href="/" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#F5A623] text-sm font-black text-white">
              T
            </span>
            <span className="text-sm font-bold">TanAwa POS</span>
          </Link>
          <Link href={signedIn ? "/manage/settings/billing" : "/"} className="text-xs font-semibold text-[#1A73E8] dark:text-[#7EB3F5]">
            {signedIn ? "Open console" : "Sign in"}
          </Link>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-4 py-10">
        <div className="text-center">
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">TanAwa POS subscription plans</h1>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            15 days free trial • 24/7 Support • Frequent updates
          </p>

          <div className="mt-6 inline-flex rounded-full border border-[#E5E8EC] bg-white p-1 text-xs font-semibold dark:border-[#33373E] dark:bg-[#1D2024]">
            <button
              type="button"
              onClick={() => setBilling("monthly")}
              className={`cursor-pointer rounded-full px-4 py-1.5 ${billing === "monthly" ? "bg-[#2274E0] text-white" : "text-slate-600 dark:text-slate-300"}`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setBilling("annual")}
              className={`cursor-pointer rounded-full px-4 py-1.5 ${billing === "annual" ? "bg-[#2274E0] text-white" : "text-slate-600 dark:text-slate-300"}`}
            >
              Annual payment (Save 15%)
            </button>
          </div>
        </div>

        <div className="mt-8 grid gap-4 lg:grid-cols-3">
          {PLAN_IDS.map((planId) => {
            const plan = PLANS[planId];
            const price = billing === "monthly" ? plan.monthlyPricePhp : plan.annualMonthlyPricePhp;
            return (
              <section
                key={plan.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-[#E5E8EC] bg-white shadow-sm dark:border-[#33373E] dark:bg-[#2C3036]"
              >
                <div className={`flex items-center justify-between px-5 py-3 text-white ${CARD_HEADER[plan.id]}`}>
                  <h2 className="text-base font-bold">{plan.name}</h2>
                  {plan.badge && (
                    <span className="rounded-full bg-[#1DB954] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide">
                      {plan.badge}
                    </span>
                  )}
                </div>
                <div className="flex flex-1 flex-col p-5">
                  <div className="font-mono text-3xl font-extrabold text-[#1F2328] dark:text-white">
                    {peso(price)}
                    <span className="text-xs font-normal text-slate-500 dark:text-slate-400">/mo</span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {billing === "annual" ? "billed annually · save 15%" : "billed monthly"} · {plan.productLimit.toLocaleString()} products & recipes
                  </p>
                  <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{plan.tagline}</p>

                  <ul className="mt-4 space-y-2 text-xs">
                    {plan.highlights.map((highlight) => {
                      const isAddon = highlight.startsWith("Every ");
                      return (
                        <li key={highlight} className="flex items-start gap-2">
                          {isAddon ? (
                            <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1A73E8]" />
                          ) : (
                            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1DB954]" />
                          )}
                          <span className={isAddon ? "font-semibold" : "text-slate-600 dark:text-slate-300"}>{highlight}</span>
                        </li>
                      );
                    })}
                  </ul>

                  <div className="mt-auto pt-5">
                    <Link
                      href={signedIn ? `/manage/settings/billing?plan=${plan.id}` : `/sign-up?plan=${plan.id}`}
                      className="block rounded-lg bg-[#1DB954] py-2.5 text-center text-sm font-bold text-white hover:bg-[#18A64A]"
                    >
                      Try for free
                    </Link>
                    <a
                      href="#compare-plans"
                      className="mt-2 block text-center text-[11px] font-semibold text-[#1A73E8] hover:underline dark:text-[#7EB3F5]"
                    >
                      Compare features
                    </a>
                  </div>
                </div>
              </section>
            );
          })}
        </div>

        <section className="mt-6 flex flex-col items-start justify-between gap-3 rounded-2xl border border-[#E5E8EC] bg-white p-5 sm:flex-row sm:items-center dark:border-[#33373E] dark:bg-[#2C3036]">
          <div>
            <h2 className="text-sm font-bold">Do you have more than 1,500 dishes and goods or a multi-branch chain?</h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Contact us for a custom rollout across every branch.
            </p>
          </div>
          <Link
            href="mailto:sales@tanawa.pos"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2274E0] px-4 py-2 text-xs font-bold text-white hover:bg-[#1B62C4]"
          >
            <Plus className="h-3.5 w-3.5" /> Contact sales
          </Link>
        </section>

        <div className="mt-10">
          <h2 className="mb-3 text-lg font-bold">Compare plans side by side</h2>
          <PlanComparisonTable />
        </div>
      </div>
    </main>
  );
}
