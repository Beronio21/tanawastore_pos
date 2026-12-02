import { Suspense } from "react";
import { ManagementModuleView } from "@/components/console/views/ManagementModuleView";
import { PageSkeleton } from "@/components/console/PageSkeleton";

async function AccessContent({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <ManagementModuleView section="access" slug={slug} />;
}

export default function AccessPage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AccessContent params={params} />
    </Suspense>
  );
}
