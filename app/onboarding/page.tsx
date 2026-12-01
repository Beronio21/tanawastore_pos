import { redirect } from "next/navigation";
import { getServerTenantContext } from "@/lib/tenant";
import OnboardingWizard from "@/components/onboarding/OnboardingWizard";

export default async function OnboardingPage({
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
