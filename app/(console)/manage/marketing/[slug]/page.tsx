import { Suspense } from "react";
import { ManagementModuleView } from "@/components/console/views/ManagementModuleView";
import { PageSkeleton } from "@/components/console/PageSkeleton";

async function MarketingContent({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <ManagementModuleView section="marketing" slug={slug} />;
}

export default function MarketingPage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MarketingContent params={params} />
    </Suspense>
  );
}
