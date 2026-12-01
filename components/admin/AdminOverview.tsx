"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Building2,
  CalendarClock,
  Loader2,
  Receipt,
  ShieldCheck,
  TrendingUp,
  Users,
} from "lucide-react";
import { formatMoneyPrefix } from "@/lib/format";
import { businessTypeLabel, type AdminOverviewResponse, type AdminTenant } from "@/lib/admin";
import { ADMIN_CARD, ADMIN_SECONDARY, ErrorBanner, PlanBadge, StatusPill } from "./ui";

const EMPTY: AdminOverviewResponse = {
  mode: "local",
  kpis: {
    totalStores: 0,
    activeStores: 0,
    suspendedStores: 0,
    activeTrials: 0,
    expiringTrials: 0,
    paidSubscriptions: { starter: 0, pro: 0, enterprise: 0, total: 0 },
    mrr: 0,
    totalReceipts: 0,
    totalUsers: 0,
  },
  verticals: [],
  expiringTrials: [],
  recentStores: [],
  recentActivity: [],
};

function dateLabel(value: string | null): string {
  if (!value) return "Paid";
  return new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function AdminOverview() {
  const [data, setData] = useState<AdminOverviewResponse>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/v1/admin/overview", { headers: { accept: "application/json" } });
      if (!response.ok) throw new Error(response.status === 403 ? "Platform admin access required" : "Could not load overview");
      setData((await response.json()) as AdminOverviewResponse);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load overview");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Deferred so the initial paint is not blocked by the fetch + setState.
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const extendTrial = async (tenant: AdminTenant) => {
    setBusyId(tenant.id);
    try {
      const response = await fetch(`/api/v1/admin/tenants/${encodeURIComponent(tenant.id)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ extendTrialDays: 14 }),
      });
      if (!response.ok) throw new Error("Could not extend the trial");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not extend the trial");
    } finally {
      setBusyId("");
    }
  };

  const kpis = data.kpis;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold">Platform overview</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            SaaS health across every TanAwa POS store.
          </p>
        </div>
        <Link href="/admin/tenants" className={ADMIN_SECONDARY}>
          Manage stores
        </Link>
      </div>

      <ErrorBanner message={error} />

      {loading ? (
        <div className="flex items-center gap-2 py-10 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading platform metrics…
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi
              label="Total Stores"
              value={String(kpis.totalStores)}
              hint={`${kpis.activeStores} active · ${kpis.suspendedStores} suspended`}
              icon={<Building2 className="h-4 w-4" />}
            />
            <Kpi
              label="Active Paid Subscriptions"
              value={String(kpis.paidSubscriptions.total)}
              hint={`${kpis.paidSubscriptions.starter} Starter · ${kpis.paidSubscriptions.pro} Pro · ${kpis.paidSubscriptions.enterprise} Enterprise`}
              icon={<ShieldCheck className="h-4 w-4" />}
            />
            <Kpi
              label="Active Trials"
              value={String(kpis.activeTrials)}
              hint={`${kpis.expiringTrials} expiring within 7 days`}
              icon={<CalendarClock className="h-4 w-4" />}
            />
            <Kpi
              label="Estimated MRR"
              value={formatMoneyPrefix(kpis.mrr)}
              hint="Active paid plans only"
              icon={<TrendingUp className="h-4 w-4" />}
            />
            <Kpi
              label="Total Platform Receipts"
              value={kpis.totalReceipts.toLocaleString()}
              hint="Closed sales across stores"
              icon={<Receipt className="h-4 w-4" />}
            />
            <Kpi
              label="Total Users"
              value={kpis.totalUsers.toLocaleString()}
              hint="Owners and staff memberships"
              icon={<Users className="h-4 w-4" />}
            />
          </div>

          <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr]">
            <section className={ADMIN_CARD}>
              <h3 className="mb-3 text-sm font-bold">Vertical distribution</h3>
              <div className="space-y-2">
                {data.verticals.map((entry) => {
                  const max = Math.max(1, ...data.verticals.map((vertical) => vertical.count));
                  return (
                    <div key={entry.businessType} className="flex items-center gap-3 text-xs">
                      <span className="w-24 shrink-0 font-semibold">{entry.label}</span>
                      <span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-[#33373E]">
                        <span
                          className="block h-full rounded-full bg-[#1A73E8]"
                          style={{ width: `${(entry.count / max) * 100}%` }}
                        />
                      </span>
                      <span className="w-8 shrink-0 text-right font-mono">{entry.count}</span>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className={ADMIN_CARD}>
              <h3 className="mb-3 text-sm font-bold">Expiring trials</h3>
              {data.expiringTrials.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">No trials ending in the next 7 days.</p>
              ) : (
                <ul className="space-y-2">
                  {data.expiringTrials.map((tenant) => (
                    <li key={tenant.id} className="flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{tenant.name}</p>
                        <p className="text-[11px] text-slate-500">Ends {dateLabel(tenant.trialEndsAt)}</p>
                      </div>
                      <button
                        type="button"
                        disabled={busyId === tenant.id}
                        onClick={() => void extendTrial(tenant)}
                        className="shrink-0 rounded-md border border-[#E5E8EC] px-2 py-1 text-[11px] font-semibold text-[#1A73E8] disabled:opacity-50 dark:border-[#33373E] dark:text-[#7EB3F5]"
                      >
                        {busyId === tenant.id ? "Extending…" : "Extend Trial (+14 days)"}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <section className={ADMIN_CARD}>
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-bold">Recent stores</h3>
                <Link href="/admin/tenants" className="text-[11px] font-semibold text-[#1A73E8] dark:text-[#7EB3F5]">
                  View all
                </Link>
              </div>
              {data.recentStores.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">No stores yet.</p>
              ) : (
                <ul className="divide-y divide-[#F0F2F5] text-xs dark:divide-[#33373E]">
                  {data.recentStores.map((tenant) => (
                    <li key={tenant.id} className="flex items-center justify-between gap-2 py-2">
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{tenant.name}</p>
                        <p className="truncate text-[11px] text-slate-500">
                          {businessTypeLabel(tenant.businessType)} · {tenant.ownerEmail ?? "No owner yet"}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <PlanBadge plan={tenant.plan} />
                        <StatusPill status={tenant.status} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className={ADMIN_CARD}>
              <h3 className="mb-3 text-sm font-bold">Recent admin activity</h3>
              {data.recentActivity.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">No admin actions recorded yet.</p>
              ) : (
                <ul className="space-y-2 text-xs">
                  {data.recentActivity.map((entry) => (
                    <li key={entry.id} className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold">{entry.action}</p>
                        <p className="truncate text-[11px] text-slate-500">
                          {entry.actorEmail}
                          {entry.targetEmail ? ` → ${entry.targetEmail}` : ""}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono text-[10px] text-slate-400">
                        {new Date(entry.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {data.mode === "local" && (
            <p className="text-[11px] text-slate-500">
              Local/CI mode: connect DATABASE_URL to persist platform changes in PostgreSQL.
            </p>
          )}
        </>
      )}
    </div>
  );
}

function Kpi({
  label,
  value,
  hint,
  icon,
}: {
  label: string;
  value: string;
  hint: string;
  icon: React.ReactNode;
}) {
  return (
    <div className={ADMIN_CARD}>
      <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wide text-slate-500">
        <span>{label}</span>
        <span className="text-violet-500">{icon}</span>
      </div>
      <p className="mt-2 font-mono text-2xl font-bold">{value}</p>
      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{hint}</p>
    </div>
  );
}
