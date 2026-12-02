"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown, Columns3, MoreHorizontal, Printer, Search, Sparkles, Trash2, Upload } from "lucide-react";
import { usePosStore } from "@/lib/pos-store";

const GHOST =
  "flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium text-[#1A73E8] hover:bg-sky-500/10 dark:text-[#7EB3F5]";

type PageActions = {
  trash?: boolean;
  columns?: boolean;
  export?: boolean;
  print?: boolean;
  dateRange?: string;
  aiImport?: boolean;
  importLabel?: string;
  addLabel?: string;
  addOnClick?: () => void;
  addClass?: string;
  onExport?: () => void;
  onPrint?: () => void;
  extra?: ReactNode;
};

/** Poster view header: title, record count and the right-hand action row. */
export function PageHeader({
  title,
  count,
  actions = {},
}: {
  title: string;
  count?: number | string;
  actions?: PageActions;
}) {
  const { actions: storeActions } = usePosStore();
  const [moreOpen, setMoreOpen] = useState(false);

  const secondary: { key: string; label: string; icon: typeof Trash2; onClick: () => void }[] = [
    actions.trash
      ? { key: "trash", label: "Trash", icon: Trash2, onClick: () => storeActions.showToast("Trash is empty") }
      : null,
    actions.columns
      ? {
          key: "columns",
          label: "Columns",
          icon: Columns3,
          onClick: () => storeActions.showToast("All table columns displayed"),
        }
      : null,
    actions.export
      ? {
          key: "export",
          label: "Export",
          icon: Upload,
          onClick: () => {
            if (actions.onExport) actions.onExport();
            else storeActions.showToast(`Exported ${title} report to CSV`, "success");
          },
        }
      : null,
    actions.print
      ? {
          key: "print",
          label: "Print",
          icon: Printer,
          onClick: () => (actions.onPrint ? actions.onPrint() : window.print()),
        }
      : null,
    actions.aiImport
      ? { key: "ai", label: "Import with AI", icon: Sparkles, onClick: () => storeActions.openModal("postie-ai") }
      : null,
    actions.importLabel
      ? {
          key: "import",
          label: actions.importLabel,
          icon: Upload,
          onClick: () => storeActions.showToast(`${actions.importLabel} started`, "blue"),
        }
      : null,
  ].filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  const runSecondary = (onClick: () => void) => {
    setMoreOpen(false);
    onClick();
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E8EC] pb-3.5 dark:border-[#33373E]">
      <div className="flex items-baseline gap-2.5">
        <h1 className="text-xl font-bold tracking-tight">{title}</h1>
        {count !== undefined && count !== "" && (
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{count}</span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1">
        {secondary.length > 0 && (
          <>
            <div className="hidden items-center gap-1 sm:flex">
              {secondary.map((action) => (
                <button key={action.key} type="button" className={GHOST} onClick={action.onClick}>
                  <action.icon className="h-3.5 w-3.5" />
                  <span>{action.key === "columns" ? "Columns ▾" : action.label}</span>
                </button>
              ))}
            </div>
            <div className="relative sm:hidden">
              <button
                type="button"
                aria-label="More actions"
                aria-expanded={moreOpen}
                onClick={() => setMoreOpen((open) => !open)}
                className="flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-2 text-xs font-medium text-[#1A73E8] hover:bg-sky-500/10 dark:text-[#7EB3F5]"
              >
                <MoreHorizontal className="h-4 w-4" />
                <span>More</span>
                <ChevronDown className={`h-3 w-3 transition-transform ${moreOpen ? "" : "-rotate-90"}`} />
              </button>
              {moreOpen && (
                <div className="absolute right-0 top-full z-30 mt-1 w-48 rounded-lg border border-slate-200 bg-white py-1 shadow-xl dark:border-[#3E434C] dark:bg-[#2C3036]">
                  {secondary.map((action) => (
                    <button
                      key={action.key}
                      type="button"
                      onClick={() => runSecondary(action.onClick)}
                      className="flex w-full cursor-pointer items-center gap-2 px-3 py-2.5 text-left text-xs font-medium text-slate-700 hover:bg-sky-500/10 dark:text-slate-200"
                    >
                      <action.icon className="h-3.5 w-3.5 text-[#1A73E8] dark:text-[#7EB3F5]" />
                      <span>{action.key === "columns" ? "Columns" : action.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
        {actions.dateRange && (
          <button
            type="button"
            className="rounded-md border border-[#E5E8EC] px-3 py-1.5 text-xs font-medium text-[#1A73E8] dark:border-[#33373E] dark:text-[#7EB3F5]"
          >
            {actions.dateRange}
          </button>
        )}
        {actions.addLabel && (
          <button
            type="button"
            onClick={actions.addOnClick}
            className={`ml-1 cursor-pointer rounded-md px-4 py-1.5 text-xs font-bold text-white shadow-2xs ${
              actions.addClass ?? "bg-[#1DB954] hover:bg-[#18A348]"
            }`}
          >
            {actions.addLabel}
          </button>
        )}
        {actions.extra}
      </div>
    </div>
  );
}

/** Search box plus the Category / Station / Location filter pills. */
export function FilterToolbar({
  search,
  onSearchChange,
  placeholder = "Quick search",
  pills = [],
  showSearch = true,
}: {
  search?: string;
  onSearchChange?: (value: string) => void;
  placeholder?: string;
  pills?: { label: string; variant?: "boxed" | "highlight" | "plain" }[];
  showSearch?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2.5 py-3.5 text-xs">
      {showSearch && (
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search ?? ""}
            onChange={(event) => onSearchChange?.(event.target.value)}
            placeholder={placeholder}
            className="w-full rounded-md border border-[#D1D5DB] bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1A73E8] focus:outline-none dark:border-[#3E434C] dark:bg-[#1D2024] dark:text-white dark:placeholder:text-slate-500"
          />
        </div>
      )}

      {pills.map((pill) => (
        <span
          key={pill.label}
          className={`cursor-pointer rounded-md px-2.5 py-1.5 font-medium ${
            pill.variant === "boxed"
              ? "border border-[#E5E8EC] text-[#1A73E8] dark:border-[#33373E] dark:text-[#7EB3F5]"
              : pill.variant === "highlight"
                ? "bg-[#E8EFF7] text-[#1A73E8] dark:bg-[#33373E] dark:text-[#60A5FA]"
                : "text-[#1A73E8] hover:bg-sky-500/10 dark:text-[#7EB3F5]"
          }`}
        >
          {pill.label}
        </span>
      ))}
    </div>
  );
}

/** Card container using the console light/dark surface tokens. */
export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`rounded-xl border border-[#E5E8EC] bg-white text-[#1F2328] dark:border-[#33373E] dark:bg-[#2C3036] dark:text-[#E6E8EC] ${className}`}
    >
      {children}
    </div>
  );
}

/** Poster-style iOS switch used by finance category/P&L flags. */
export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={`inline-flex h-5 w-9 cursor-pointer items-center rounded-full p-0.5 transition-colors ${
        checked ? "justify-end bg-[#34C759]" : "justify-start bg-[#D1D5DB] dark:bg-slate-600"
      }`}
    >
      <span className="block h-4 w-4 rounded-full bg-white shadow-2xs" />
    </button>
  );
}

/** Empty state used by inbox-style views (transactions, payroll, feedback). */
export function EmptyState({
  emoji,
  title,
  description,
  action,
}: {
  emoji: string;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-md space-y-3 px-4 py-20 text-center">
      <div className="text-5xl">{emoji}</div>
      <h2 className="text-lg font-bold">{title}</h2>
      {description && (
        <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">{description}</p>
      )}
      {action}
    </div>
  );
}

export const TH =
  "whitespace-nowrap px-3 py-3 text-left text-[11px] font-semibold text-slate-500 dark:text-slate-400";
export const TD = "whitespace-nowrap px-3 py-3 text-xs";
export const ROW =
  "border-b border-[#E5E8EC] last:border-0 hover:bg-slate-50/90 dark:border-[#33373E] dark:hover:bg-white/[0.03]";
