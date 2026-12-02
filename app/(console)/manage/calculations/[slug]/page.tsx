import { Suspense } from "react";
import { ManagementModuleView } from "@/components/console/views/ManagementModuleView";
import { PageSkeleton } from "@/components/console/PageSkeleton";

async function CalculationsContent({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <ManagementModuleView section="calculations" slug={slug} />;
}

export default function CalculationsPage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <CalculationsContent params={params} />
    </Suspense>
  );
}
