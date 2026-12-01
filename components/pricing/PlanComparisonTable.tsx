import type { ReactNode } from "react";
import { formatPesoWhole } from "@/lib/format";
import { PLAN_COMPARISON_SECTIONS, PLANS, PLAN_IDS } from "@/lib/plans";

/**
 * Side-by-side feature matrix shared by the public `/pricing` page and
 * Settings → Billing. Scrolls horizontally on phones.
 */
export function PlanComparisonTable({ id = "compare-plans" }: { id?: string }) {
  return (
    <section id={id} className="scroll-mt-24">
      <div className="overflow-x-auto rounded-xl border border-[#E5E8EC] bg-white dark:border-[#33373E] dark:bg-[#24272C]">
        <table className="w-full min-w-[640px] border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 bg-[#F7F8FA] dark:bg-[#1D2024]">
            <tr>
              <th className="py-3 pl-4 pr-3 text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Compare features
              </th>
              {PLAN_IDS.map((planId) => {
                const plan = PLANS[planId];
                return (
                  <th key={plan.id} className="px-3 py-3 text-center">
                    <span className="block text-sm font-bold">{plan.name}</span>
                    <span className="block text-[11px] font-normal text-slate-500 dark:text-slate-400">
                      starting {formatPesoWhole(plan.monthlyPricePhp)}/mo
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {PLAN_COMPARISON_SECTIONS.map((section) => (
              <FragmentSection key={section.title} title={section.title}>
                {section.rows.map((row) => (
                  <tr key={row.label} className="border-t border-[#EEF1F4] dark:border-[#2C3036]">
                    <td className="py-2 pl-4 pr-3 text-slate-700 dark:text-slate-300">{row.label}</td>
                    {PLAN_IDS.map((planId) => (
                      <td key={planId} className="px-3 py-2 text-center font-mono font-semibold">
                        {row.values[planId]}
                      </td>
                    ))}
                  </tr>
                ))}
              </FragmentSection>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
        <span className="font-semibold">✓</span> Included · <span className="font-semibold">+</span> Optional add-on ·{" "}
        <span className="font-semibold">—</span> Not included
      </p>
    </section>
  );
}

function FragmentSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <tr className="bg-[#F7F8FA] dark:bg-[#1D2024]">
        <td colSpan={4} className="py-1.5 pl-4 pr-3 text-[10px] font-bold uppercase tracking-wide text-[#1A73E8] dark:text-[#7EB3F5]">
          {title}
        </td>
      </tr>
      {children}
    </>
  );
}
