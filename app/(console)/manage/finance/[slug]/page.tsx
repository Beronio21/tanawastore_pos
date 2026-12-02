import { Suspense } from "react";
import { FinancesView } from "@/components/console/views/FinancesView";
import { PageSkeleton } from "@/components/console/PageSkeleton";

async function FinanceContent({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <FinancesView slug={slug} />;
}

export default function FinancePage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <FinanceContent params={params} />
    </Suspense>
  );
}
