"use client";

import type { ReactNode } from "react";
import { X } from "lucide-react";
import { getPlanById, normalizePlanId } from "@/lib/plans";

export const ADMIN_CARD =
  "rounded-xl border border-[#E5E8EC] bg-white p-4 dark:border-[#33373E] dark:bg-[#24272C]";
export const ADMIN_FIELD =
  "w-full rounded-lg border border-[#E5E8EC] bg-white px-3 py-2 text-sm text-[#1F2328] outline-none focus:border-[#1A73E8] dark:border-[#33373E] dark:bg-[#1D2024] dark:text-white";
export const ADMIN_LABEL =
  "mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400";
export const ADMIN_PRIMARY =
  "inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#1DB954] px-3.5 py-2 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-50";
export const ADMIN_SECONDARY =
  "inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E5E8EC] px-3 py-1.5 text-xs font-semibold text-[#1A73E8] dark:border-[#33373E] dark:text-[#7EB3F5]";
export const ADMIN_DANGER =
  "inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-bold text-white disabled:opacity-50";

export function PlanBadge({ plan }: { plan: string }) {
  const normalized = normalizePlanId(plan);
  const tone =
    normalized === "pro"
      ? "bg-violet-500/15 text-violet-700 dark:text-violet-300"
      : normalized === "business"
        ? "bg-sky-500/15 text-sky-700 dark:text-sky-300"
        : "bg-slate-500/15 text-slate-700 dark:text-slate-300";
  return <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${tone}`}>{getPlanById(normalized).name}</span>;
}

export function StatusPill({ status }: { status: string }) {
  const active = status === "active";
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
        active
          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
          : "bg-rose-500/15 text-rose-700 dark:text-rose-300"
      }`}
    >
      {active ? "Active" : "Suspended"}
    </span>
  );
}

export function AdminModal({
  title,
  onClose,
  children,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/50 p-4 py-10"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-label={title}
        className={`w-full ${wide ? "max-w-2xl" : "max-w-md"} rounded-2xl border border-[#E5E8EC] bg-white p-5 shadow-2xl dark:border-[#33373E] dark:bg-[#24272C]`}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-bold">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="cursor-pointer rounded-md p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-[#33373E]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ErrorBanner({ message }: { message: string }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
    >
      {message}
    </div>
  );
}

export function SuccessBanner({ message }: { message: string }) {
  if (!message) return null;
  return (
    <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
      {message}
    </div>
  );
}
