import { SignIn } from "@clerk/nextjs";
import { auth } from "@clerk/nextjs/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { getServerTenantContext } from "@/lib/tenant";

async function HomeSignIn() {
  const { userId } = await auth();
  if (userId) {
    const context = await getServerTenantContext();
    // Platform admins always land in the operator console first, even when they
    // also own a store; tenant users go to their console and new users onboard.
    if (context.isPlatformAdmin) redirect("/admin");
    if (!context.membershipStatus && !context.tenantName) redirect("/onboarding");
    redirect("/manage/dash/stat");
  }

  return (
    <SignIn
      routing="hash"
      signUpUrl="/sign-up"
      fallbackRedirectUrl="/"
      forceRedirectUrl="/"
    />
  );
}

export default function Home() {
  return (
    <AuthShell>
      <Suspense
        fallback={<div className="h-[420px] w-full animate-pulse rounded-2xl bg-slate-100 dark:bg-[#2C3036]" />}
      >
        <HomeSignIn />
      </Suspense>
      <p className="mt-4 text-center text-xs text-slate-500 dark:text-slate-400">
        New to TanAwa?{" "}
        <Link href="/pricing" className="font-semibold text-[#1A73E8] hover:underline dark:text-[#7EB3F5]">
          View Pricing (from ₱436/mo)
        </Link>
      </p>
    </AuthShell>
  );
}
