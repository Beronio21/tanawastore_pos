import { Suspense } from "react";
import { BillingView } from "@/components/console/views/BillingView";
import { PageSkeleton } from "@/components/console/PageSkeleton";

async function BillingContent({
  searchParams,
}: {
  searchParams: Promise<{ checkout?: string; plan?: string }>;
}) {
  const { checkout, plan } = await searchParams;
  return <BillingView initialTab="overview" checkout={checkout} checkoutPlan={plan} />;
}

export default function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ checkout?: string; plan?: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <BillingContent searchParams={searchParams} />
    </Suspense>
  );
}
