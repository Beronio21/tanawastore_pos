"use client";

import { Suspense, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { UserButton } from "@clerk/nextjs";
import { Menu, Monitor } from "lucide-react";
import { TopTrialBanner } from "./TopTrialBanner";
import { Sidebar } from "./Sidebar";
import { SupportWidget } from "./SupportWidget";
import { ConsoleModals } from "./Modals";
import { SyncStatusPill } from "./SyncStatusPill";
import { ConsoleAccessGuard } from "./AccessGuard";
import { pageTitleForPath } from "./nav";
import { useSession } from "@/lib/session-context";

/** Poster management console shell: banner, sidebar, mobile header, content. */
export function ConsoleShell({ children }: { children: ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const session = useSession();

  return (
    <div className="flex min-h-screen flex-col bg-white text-[#1F2328] dark:bg-[#24272C] dark:text-[#E6E8EC]">
      <TopTrialBanner />
      {session.tenantStatus === "suspended" && (
        <div
          role="alert"
          className="sticky top-8 z-30 border-b border-rose-700/40 bg-rose-600 px-4 py-2 text-center text-xs font-semibold text-white"
        >
          This store is suspended. Console edits and state sync are blocked until platform support reactivates it.
        </div>
      )}
      <div className="relative flex min-h-[calc(100vh-32px)] items-start">
        <Suspense fallback={<aside className="hidden w-14 shrink-0 lg:block" />}>
          <Sidebar mobileOpen={mobileOpen} onCloseMobile={() => setMobileOpen(false)} />
        </Suspense>
        <main className="flex min-w-0 flex-1 flex-col">
          <Suspense fallback={<div className="h-11 lg:hidden" />}>
            <MobileHeader onOpen={() => setMobileOpen(true)} />
          </Suspense>

          <div className="mx-auto flex w-full max-w-[1520px] justify-end px-4 pt-1.5 sm:px-6 lg:px-8">
            <SyncStatusPill />
          </div>
          <div className="mx-auto w-full max-w-[1520px] flex-1 p-4 pb-24 sm:p-6 sm:pb-24 lg:px-8 lg:py-5">
            <Suspense fallback={<div className="h-64 animate-pulse rounded-xl bg-slate-100 dark:bg-[#2C3036]" />}>
              <ConsoleAccessGuard>{children}</ConsoleAccessGuard>
            </Suspense>
          </div>
        </main>
      </div>
      <SupportWidget />
      <ConsoleModals />
    </div>
  );
}

function MobileHeader({ onOpen }: { onOpen: () => void }) {
  const pathname = usePathname();
  return (
    <div className="sticky top-8 z-40 flex items-center gap-1 border-b border-[#E5E8EC] bg-[#F7F8FA] px-2 py-1.5 text-slate-800 lg:hidden dark:border-[#33373E] dark:bg-[#1D2024] dark:text-white">
      <button
        type="button"
        onClick={onOpen}
        aria-label="Open menu"
        className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg transition-colors hover:bg-black/5 dark:hover:bg-white/10"
      >
        <Menu className="h-5 w-5" />
      </button>
      <Link href="/manage/welcome" className="flex shrink-0 items-center gap-1.5" title="TanAwa POS">
        <img src="/logo.jpg" alt="TanAwa" className="h-7 w-7 rounded-md object-contain" />
        <span className="hidden text-xs font-bold sm:inline">TanAwa POS</span>
      </Link>
      <span className="min-w-0 flex-1 truncate px-1 text-xs font-bold">{pageTitleForPath(pathname)}</span>
      <Link
        href="/pos"
        title="Open POS"
        className="flex h-11 shrink-0 items-center gap-1.5 rounded-lg bg-[#1A73E8] px-3 text-xs font-bold text-white transition-colors hover:bg-[#1A73E8]/90"
      >
        <Monitor className="h-4 w-4" />
        <span className="hidden sm:inline">Open POS</span>
      </Link>
      <div className="flex shrink-0 items-center">
        <UserButton />
      </div>
    </div>
  );
}
