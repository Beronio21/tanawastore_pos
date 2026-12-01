"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeftRight, Building2, LayoutDashboard, Store, Users } from "lucide-react";

const LINKS = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard, exact: true },
  { href: "/admin/tenants", label: "Tenants & Stores", icon: Store },
  { href: "/admin/owners", label: "Owners & Staff", icon: Users },
];

export function AdminSidebar() {
  const pathname = usePathname();

  return (
    <aside className="hidden w-[220px] shrink-0 border-r border-[#E5E8EC] bg-[#F7F8FA] p-2 lg:block dark:border-[#33373E] dark:bg-[#1D2024]">
      <Link href="/admin" className="flex items-center gap-2 px-1.5 py-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-600 text-white">
          <Building2 className="h-4 w-4" />
        </span>
        <span className="text-xs font-bold leading-tight">
          TanAwa POS
          <span className="block text-[10px] font-semibold uppercase tracking-wide text-violet-500">
            Platform Admin
          </span>
        </span>
      </Link>
      <nav className="mt-3 space-y-0.5">
        {LINKS.map((link) => {
          const active = link.exact ? pathname === link.href : pathname.startsWith(link.href);
          const Icon = link.icon;
          return (
            <Link
              key={link.href}
              href={link.href}
              aria-current={active ? "page" : undefined}
              className={`flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] transition-colors ${
                active
                  ? "bg-[#E8EFF7] font-semibold text-[#1A73E8] dark:bg-white/10 dark:text-white"
                  : "text-[#4B5563] hover:bg-slate-200/60 hover:text-slate-900 dark:text-[#A0A6B1] dark:hover:bg-white/5 dark:hover:text-white"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{link.label}</span>
            </Link>
          );
        })}
      </nav>
      <Link
        href="/manage/dash/stat"
        className="mt-3 flex items-center gap-2.5 rounded-md border border-violet-500/30 px-2.5 py-2 text-[12px] font-semibold text-violet-600 transition-colors hover:bg-violet-500/10 dark:text-violet-300"
      >
        <ArrowLeftRight className="h-4 w-4 shrink-0" />
        <span>Store Console</span>
      </Link>
    </aside>
  );
}

/** Horizontal navigation for small screens. */
export function AdminMobileNav() {
  const pathname = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto border-b border-[#E5E8EC] bg-white px-3 py-2 lg:hidden dark:border-[#33373E] dark:bg-[#24272C]">
      {LINKS.map((link) => {
        const active = link.exact ? pathname === link.href : pathname.startsWith(link.href);
        return (
          <Link
            key={link.href}
            href={link.href}
            className={`shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold ${
              active ? "bg-[#E8EFF7] text-[#1A73E8]" : "text-slate-600 dark:text-slate-300"
            }`}
          >
            {link.label}
          </Link>
        );
      })}
      <Link
        href="/manage/dash/stat"
        className="shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold text-violet-600 dark:text-violet-300"
      >
        Store Console
      </Link>
    </nav>
  );
}
