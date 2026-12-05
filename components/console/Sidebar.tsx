"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  ChevronDown,
  ChevronsLeft,
  ShieldCheck,
  ChevronsRight,
  ExternalLink,
  Lock,
  Monitor,
  Moon,
  RotateCcw,
  Sun,
  X,
} from "lucide-react";
import { UserButton } from "@clerk/nextjs";
import { usePosStore } from "@/lib/pos-store";
import { filterNavSectionsByAccess } from "@/lib/rbac";
import { roleBadgeLabel, useSession } from "@/lib/session-context";
import { NAV_SECTIONS } from "./nav";

function rolePillClass(role: string): string {
  if (role === "Admin") return "bg-violet-500/15 text-violet-600 dark:text-violet-300";
  if (role === "Owner") return "bg-amber-500/15 text-amber-700 dark:text-amber-300";
  return "bg-[#1A73E8]/10 text-[#1A73E8] dark:text-[#7EB3F5]";
}

/**
 * Whether the signed-in staff member may open the POS terminal. Owners and
 * platform admins always can; employees need a Position with `posAccess`.
 */
function canOpenPosTerminal(
  session: { role: string; positionTitle: string | null },
  state: { employees: { id: string; position: string }[]; positions: { title: string; posAccess: boolean }[]; currentStaffId: string },
): boolean {
  if (session.role !== "employee") return true;
  const employee = state.employees.find((entry) => entry.id === state.currentStaffId);
  const title = employee?.position ?? session.positionTitle;
  const position = state.positions.find((entry) => entry.title === title);
  return position?.posAccess === true;
}

function remainingSteps(onboarding: { createdItem: boolean; madeSale: boolean; viewedReports: boolean }) {
  return 3 - Number(onboarding.createdItem) - Number(onboarding.madeSale) - Number(onboarding.viewedReports);
}

/** Sidebar sections that render as a single-open dropdown. */
const COLLAPSIBLE_GROUPS = new Set([
  "Reports",
  "Finances",
  "Menu",
  "Inventory",
  "Marketing",
  "Access",
  "Applications",
  "Settings",
]);

/** Resolve which collapsible group the current route belongs to (null when standalone). */
function groupForPath(pathname: string): string | null {
  for (const section of NAV_SECTIONS) {
    if (!COLLAPSIBLE_GROUPS.has(section.label)) continue;
    const inGroup =
      section.children.some((entry) => pathname === entry.href || pathname.startsWith(`${entry.href}/`)) ||
      (section.id === "access" && pathname.startsWith("/manage/access"));
    if (inGroup) return section.label;
  }
  return null;
}

/** True when `pathname` equals `href` or is a nested route under it. */
function pathMatches(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** `/manage/access/pos*` device pages belong to the Tablets nav entry — but
 * `/manage/access/positions` must never match the `/pos` prefix. */
function isPosDevicePath(pathname: string): boolean {
  return pathname === "/manage/access/pos" || pathname.startsWith("/manage/access/pos/");
}

function isTabletsPath(pathname: string): boolean {
  return (
    pathname === "/manage/access/tablets" ||
    pathname.startsWith("/manage/access/tablets/") ||
    isPosDevicePath(pathname)
  );
}

function SidebarBody({
  collapsed,
  onNavigate,
  inDrawer = false,
}: {
  collapsed: boolean;
  onNavigate?: () => void;
  inDrawer?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { state, actions } = usePosStore();
  const session = useSession();
  const remaining = remainingSteps(state.onboarding);
  const isTabletsRoute = isTabletsPath(pathname);
  const dark = state.theme === "dark";
  const visibleSections = filterNavSectionsByAccess(NAV_SECTIONS, session.role, session.permissions, session.consoleAccess);
  const storeName = session.tenantName || state.settings.companyName || "TanAwa";
  const badge = roleBadgeLabel(session);
  const canOpenPos = canOpenPosTerminal(session, state);
  const [openGroup, setOpenGroup] = useState<string | null>(() => groupForPath(pathname));
  const [syncedPathname, setSyncedPathname] = useState(pathname);

  // Route changes are rare; adjust the accordion during render so only the
  // active section stays open (and standalone routes collapse everything).
  if (pathname !== syncedPathname) {
    setSyncedPathname(pathname);
    setOpenGroup(groupForPath(pathname));
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-[#E5E8EC] px-2.5 dark:border-[#33373E]">
        <button
          type="button"
          onClick={actions.toggleSidebar}
          title="Collapse / Expand Sidebar"
          aria-label="Collapse / Expand Sidebar"
          className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-white/5 dark:hover:text-white"
        >
          {collapsed ? <ChevronsRight className="h-4 w-4" /> : <ChevronsLeft className="h-4 w-4" />}
        </button>

        {!collapsed && (
          <Link
            href="/manage/welcome"
            onClick={onNavigate}
            title="Go to Get started"
            className="flex items-center gap-2 overflow-hidden"
          >
            <img
              src="/logo.jpg"
              alt="TanAwa"
              className="h-8 w-8 shrink-0 rounded-lg object-contain shadow-2xs"
            />
            <span className="max-w-[105px] truncate text-xs font-bold tracking-wide text-[#1F2328] dark:text-white">
              TanAwa POS
            </span>
          </Link>
        )}

        {!collapsed && canOpenPos && (
          <Link
            href="/pos"
            title="Open POS Terminal"
            aria-label="Open POS Terminal"
            className="rounded-lg p-1.5 text-[#1A73E8] transition-colors hover:bg-[#E8EFF7] dark:hover:bg-white/10"
          >
            <Monitor className="h-4 w-4" />
          </Link>
        )}
      </div>

      {!collapsed && (
        <div className="shrink-0 border-b border-[#E5E8EC] px-2 py-2 dark:border-[#33373E]">
          <div
            aria-label={`Active store: ${storeName}`}
            className="rounded-md border border-[#E5E8EC] bg-white px-2.5 py-1.5 dark:border-[#33373E] dark:bg-[#24272C]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate text-[12px] font-semibold text-[#1F2328] dark:text-white">
                {storeName}
              </span>
              <span
                className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${rolePillClass(badge)}`}
              >
                {badge}
              </span>
            </div>
            <span className="mt-0.5 block truncate text-[10px] text-slate-500 dark:text-slate-400">
              {session.role === "employee" ? "Employee access" : session.role === "admin" ? "Platform operator" : "Store owner"}
            </span>
          </div>
        </div>
      )}

      <nav className="flex-1 space-y-0.5 overflow-y-auto px-1.5 py-2">
        {visibleSections.map((section) => {
          const isSectionActive = section.href
            ? pathMatches(pathname, section.href)
            : section.children.some((entry) => pathMatches(pathname, entry.href)) || (section.id === "access" && isTabletsRoute);
          const isExpanded = openGroup === section.label && !collapsed;
          const Icon = section.icon;

          const parentClass = isSectionActive && !isExpanded
            ? dark
              ? "bg-white/10 text-white font-semibold"
              : "bg-[#E8EFF7] text-[#1A73E8] font-semibold"
            : isSectionActive
              ? dark
                ? "text-white font-semibold"
                : "text-[#1F2328] font-semibold"
              : dark
                ? "text-[#A0A6B1] hover:bg-white/5 hover:text-white"
                : "text-[#4B5563] hover:bg-slate-200/60 hover:text-slate-900";

          const openSection = () => {
            if (section.children.length === 0) {
              router.push(section.href ?? "/manage/welcome");
              setOpenGroup(null);
              onNavigate?.();
              return;
            }
            if (openGroup === section.label) {
              setOpenGroup(null);
            } else {
              setOpenGroup(section.label);
              // In the slide-over drawer a parent tap only toggles the
              // accordion; the drawer stays open until a child link is hit.
              if (!inDrawer) router.push(section.children[0]?.href ?? "/manage/welcome");
            }
            if (!inDrawer) onNavigate?.();
          };

          return (
            <div key={section.id}>
              <button
                type="button"
                onClick={openSection}
                title={section.label}
                className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-2 text-[13px] transition-colors ${inDrawer ? "min-h-11" : ""} ${parentClass} ${
                  collapsed ? "justify-center" : ""
                }`}
              >
                <span className={`flex min-w-0 items-center gap-2.5 ${collapsed ? "justify-center" : ""}`}>
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isSectionActive ? (dark ? "text-white" : "text-[#1F2328]") : "opacity-75"
                    }`}
                  />
                  {!collapsed && <span className="truncate">{section.label}</span>}
                  {!collapsed && section.children.length > 0 && (
                    <ChevronDown
                      className={`h-3.5 w-3.5 shrink-0 opacity-60 transition-transform ${isExpanded ? "" : "-rotate-90"}`}
                    />
                  )}
                </span>
                {!collapsed && section.badgeType === "onboarding" && remaining > 0 && (
                  <span
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white ${
                      dark ? "bg-[#1DB954]" : "bg-[#E5484D]"
                    }`}
                  >
                    {remaining}
                  </span>
                )}
              </button>

              {isExpanded && section.children.length > 0 && (
                <div className="mb-1.5 mt-0.5 space-y-0.5">
                  {section.children.map((entry) => {
                    const active = pathMatches(pathname, entry.href) || (section.id === "access" && entry.id === "tablets" && isTabletsRoute);
                    return (
                      <Link
                        key={entry.id}
                        href={entry.href}
                        onClick={onNavigate}
                        className={`flex items-center justify-between gap-1 rounded-md py-1.5 pl-9 pr-2.5 text-[13px] leading-snug transition-colors ${inDrawer ? "min-h-11" : ""} ${
                          active
                            ? dark
                              ? "bg-white/10 font-semibold text-white"
                              : "bg-[#E8EFF7] font-semibold text-[#1F2328]"
                            : dark
                              ? "text-[#3B82F6] hover:bg-white/5 hover:text-sky-300"
                              : "text-[#1A73E8] hover:bg-slate-200/50"
                        }`}
                      >
                        <span className="truncate">{entry.label}</span>
                        {entry.badge && (
                          <span className="shrink-0 rounded-sm bg-[#1A73E8] px-1.5 py-0.5 text-[9px] font-bold text-white">
                            {entry.badge}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {canOpenPos && (
          <div className="mt-1 border-t border-[#E5E8EC] pt-1 dark:border-[#33373E]">
            <Link
              href="/pos"
              onClick={onNavigate}
              title="Open POS"
              className={`flex w-full items-center justify-between rounded-md px-2.5 py-2 text-[13px] transition-colors ${
                dark
                  ? "text-[#A0A6B1] hover:bg-white/5 hover:text-white"
                  : "text-[#4B5563] hover:bg-slate-200/60 hover:text-slate-900"
              } ${collapsed ? "justify-center" : ""}`}
            >
              <span className="flex items-center gap-2.5">
                <Monitor className="h-4 w-4 shrink-0 opacity-80" />
                {!collapsed && <span>Open POS</span>}
              </span>
              {!collapsed && <ExternalLink className="h-3.5 w-3.5 opacity-60" />}
            </Link>
          </div>
        )}
      </nav>
    </div>
  );
}

export function Sidebar({
  mobileOpen,
  onCloseMobile,
}: {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}) {
  const { state, actions } = usePosStore();
  const [profileOpen, setProfileOpen] = useState(false);
  const collapsed = state.sidebarCollapsed;
  const dark = state.theme === "dark";
  const session = useSession();
  const employee = state.employees.find((entry) => entry.id === state.currentStaffId) ?? state.employees[0];
  const canOpenPos = canOpenPosTerminal(session, state);

  const footer = (
    <div className="relative shrink-0 border-t border-[#E5E8EC] p-2 dark:border-[#33373E]">
      {session.isPlatformAdmin && (
        <Link
          href="/admin"
          title="Switch to Platform Admin console"
          className={`mb-1.5 flex w-full items-center gap-2 rounded-md bg-violet-600 px-2 py-1.5 text-[12px] font-semibold text-white transition-colors hover:bg-violet-700 ${
            collapsed ? "justify-center" : ""
          }`}
        >
          <ShieldCheck className="h-4 w-4 shrink-0" />
          {!collapsed && <span>Platform Admin</span>}
        </Link>
      )}
      {profileOpen && (
        <div className="absolute bottom-12 left-2 right-2 z-50 space-y-1 rounded-xl border border-slate-200 bg-white p-1.5 text-xs text-slate-800 shadow-xl dark:border-[#33373E] dark:bg-[#2C3036] dark:text-white">
          <button
            type="button"
            onClick={() => {
              actions.toggleTheme();
              setProfileOpen(false);
            }}
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 hover:bg-sky-500/10"
          >
            <span className="flex items-center gap-2">
              {dark ? <Sun className="h-3.5 w-3.5 text-amber-400" /> : <Moon className="h-3.5 w-3.5 text-[#1A73E8]" />}
              <span>Console Theme</span>
            </span>
            <span className="text-[10px] font-bold uppercase opacity-75">{dark ? "Light" : "Dark"}</span>
          </button>
          {canOpenPos && (
            <Link
              href="/pos"
              onClick={() => setProfileOpen(false)}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-sky-500/10"
            >
              <ExternalLink className="h-3.5 w-3.5 text-[#1DB954]" />
              <span>Open POS Terminal</span>
            </Link>
          )}
          <button
            type="button"
            onClick={() => {
              actions.openModal("pin-lock");
              setProfileOpen(false);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-sky-500/10"
          >
            <Lock className="h-3.5 w-3.5 text-amber-500" />
            <span>Switch Staff / PIN</span>
          </button>
          <button
            type="button"
            onClick={() => {
              actions.resetDemoData();
              setProfileOpen(false);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-sky-500/10"
          >
            <RotateCcw className="h-3.5 w-3.5 text-slate-400" />
            <span>Reset Demo Data</span>
          </button>
        </div>
      )}

      <div className="flex items-center justify-between gap-1">
        <button
          type="button"
          onClick={() => setProfileOpen((open) => !open)}
          className={`flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1.5 py-1.5 text-left transition-colors hover:bg-black/5 dark:hover:bg-white/5 ${
            collapsed ? "justify-center" : ""
          }`}
        >
          <span
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white ${
              dark ? "bg-white/15" : "bg-pink-500"
            }`}
          >
            {employee?.initials ?? "PV"}
          </span>
          {!collapsed && (
            <>
              <span className="flex-1 truncate text-xs font-medium text-slate-700 dark:text-slate-300">
                {session.employeeName ?? employee?.name ?? "Staff"}
              </span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
            </>
          )}
        </button>

        {!collapsed && (
          <button
            type="button"
            onClick={actions.toggleTheme}
            title="Toggle Light / Dark Console Theme"
            aria-label="Toggle Light / Dark Console Theme"
            className="shrink-0 cursor-pointer rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-200/70 dark:text-amber-400 dark:hover:bg-white/10"
          >
            {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        )}

        <UserButton />
      </div>
    </div>
  );

  return (
    <>
      <aside
        className={`sticky top-8 z-40 hidden h-[calc(100vh-32px)] shrink-0 flex-col justify-between border-r border-[#E5E8EC] bg-[#F7F8FA] text-[#4B5563] transition-all duration-200 lg:flex dark:border-[#33373E] dark:bg-[#1D2024] dark:text-[#A0A6B1] ${
          collapsed ? "w-[56px]" : "w-[220px]"
        }`}
      >
        <SidebarBody collapsed={collapsed} />
        {footer}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={onCloseMobile} aria-hidden="true" />
          <aside
            aria-label="Mobile navigation"
            className="relative flex h-full w-[280px] max-w-[85vw] flex-col border-r border-[#E5E8EC] bg-[#F7F8FA] text-[#4B5563] dark:border-[#33373E] dark:bg-[#1D2024] dark:text-[#A0A6B1]"
          >
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close menu"
              className="absolute right-2 top-2 z-10 rounded-md p-1.5 text-slate-500 hover:bg-black/5 dark:text-slate-300 dark:hover:bg-white/10"
            >
              <X className="h-4 w-4" />
            </button>
            <SidebarBody collapsed={false} inDrawer onNavigate={onCloseMobile} />
            {footer}
          </aside>
        </div>
      )}
    </>
  );
}
