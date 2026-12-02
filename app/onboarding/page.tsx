import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getServerTenantContext } from "@/lib/tenant";
import OnboardingWizard from "@/components/onboarding/OnboardingWizard";

async function OnboardingContent({
  searchParams,
}: {
  searchParams: Promise<{ newStore?: string | string[] }>;
}) {
  const params = await searchParams;
  const newStore = Array.isArray(params?.newStore) ? params.newStore[0] : params?.newStore;
  const context = await getServerTenantContext();
  if (context.isPlatformAdmin && newStore !== "1") {
    redirect("/admin");
  }
  return <OnboardingWizard />;
}

export default function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ newStore?: string | string[] }>;
}) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-50 dark:bg-[#1D2024]" />}>
      <OnboardingContent searchParams={searchParams} />
    </Suspense>
  );
}
