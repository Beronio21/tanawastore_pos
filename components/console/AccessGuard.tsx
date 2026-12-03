"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { NAV_SECTIONS } from "./nav";
import { canSeeSectionWithAccess, isSectionViewOnly } from "@/lib/rbac";
import { useSession } from "@/lib/session-context";

const SECTION_PREFIXES: { sectionId: string; prefix: string }[] = [
  { sectionId: "reports", prefix: "/manage/dash" },
  { sectionId: "reports", prefix: "/manage/reports" },
  { sectionId: "finances", prefix: "/manage/finance" },
  { sectionId: "finances", prefix: "/manage/finances" },
  { sectionId: "menu", prefix: "/manage/menu" },
  { sectionId: "calculations", prefix: "/manage/inventory" },
  { sectionId: "calculations", prefix: "/manage/calculations" },
  { sectionId: "marketing", prefix: "/manage/marketing" },
  { sectionId: "access", prefix: "/manage/access" },
  { sectionId: "applications", prefix: "/manage/applications" },
  { sectionId: "settings", prefix: "/manage/settings" },
];

function sectionForPath(pathname: string): string {
  if (pathname.startsWith("/manage/welcome")) return "get-started";
  return SECTION_PREFIXES.find((entry) => pathname.startsWith(entry.prefix))?.sectionId ?? "get-started";
}

/** Redirects employees away from console sections their Position cannot see. */
export function ConsoleAccessGuard({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const session = useSession();
  const sectionId = sectionForPath(pathname);
  const allowed = canSeeSectionWithAccess(session.role, session.permissions, session.consoleAccess, sectionId);

  useEffect(() => {
    if (allowed) return;
    const consoleSections = NAV_SECTIONS.filter((section) => section.id !== "get-started" && section.id !== "applications");
    const anyConsoleAccess = consoleSections.some((section) =>
      canSeeSectionWithAccess(session.role, session.permissions, session.consoleAccess, section.id),
    );
    const firstAllowed = NAV_SECTIONS.find((section) =>
      canSeeSectionWithAccess(session.role, session.permissions, session.consoleAccess, section.id),
    );
    const target = anyConsoleAccess
      ? firstAllowed?.href ?? firstAllowed?.children[0]?.href ?? "/manage/welcome"
      : "/pos";
    router.replace(target);
  }, [allowed, router, session.consoleAccess, session.permissions, session.role]);

  if (!allowed) {
    return (
      <div className="mx-auto max-w-md rounded-xl border border-[#E5E8EC] bg-white p-6 text-center shadow-sm dark:border-[#33373E] dark:bg-[#2C3036]">
        <ShieldAlert className="mx-auto h-8 w-8 text-rose-500" />
        <h1 className="mt-3 text-base font-bold">Access Restricted</h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Your position does not include this console section. Returning to the first allowed page.
        </p>
        <Link href="/pos" className="mt-4 inline-block rounded-lg bg-[#1A73E8] px-4 py-2 text-xs font-bold text-white">
          Open POS
        </Link>
      </div>
    );
  }

  const viewOnly = isSectionViewOnly(session.role, session.consoleAccess, sectionId);
  return (
    <>
      {viewOnly && (
        <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
          View only — your position cannot create, edit, or delete records in this section.
        </div>
      )}
      {children}
    </>
  );
}
