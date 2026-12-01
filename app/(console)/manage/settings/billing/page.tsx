import { BillingView } from "@/components/console/views/BillingView";

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ checkout?: string; plan?: string }>;
}) {
  const { checkout, plan } = await searchParams;
  return <BillingView initialTab="overview" checkout={checkout} checkoutPlan={plan} />;
}
