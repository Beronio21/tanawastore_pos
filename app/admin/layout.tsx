import type { ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { AdminMobileNav, AdminSidebar } from "@/components/admin/AdminSidebar";
import { getServerTenantContext } from "@/lib/tenant";

/** Dedicated SaaS operator shell. Non-admins never see this route. */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const context = await getServerTenantContext();
  if (!context.isPlatformAdmin) redirect("/manage/dash/stat");

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#1F2328] dark:bg-[#1D2024] dark:text-[#E6E8EC]">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E8EC] bg-white px-4 py-2.5 dark:border-[#33373E] dark:bg-[#24272C]">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-600 text-white">
            <ShieldCheck className="h-4 w-4" />
          </span>
          <div>
            <h1 className="text-sm font-bold leading-tight">TanAwa POS • Platform Admin</h1>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {context.email ?? "Signed-in administrator"}
            </p>
          </div>
        </div>
        {context.tenantName && (
          <Link
            href="/manage/dash/stat"
            className="inline-flex items-center gap-1 rounded-lg border border-[#E5E8EC] px-3 py-1.5 text-xs font-semibold text-[#1A73E8] dark:border-[#33373E] dark:text-[#7EB3F5]"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Open Store Console
          </Link>
        )}
      </header>

      <div className="flex items-stretch">
        <AdminSidebar />
        <div className="min-w-0 flex-1">
          <AdminMobileNav />
          <main className="mx-auto w-full max-w-[1400px] p-4 sm:p-6">{children}</main>
        </div>
      </div>
    </div>
  );
}
