import { Suspense } from "react";
import { ManagementModuleView } from "@/components/console/views/ManagementModuleView";
import { PageSkeleton } from "@/components/console/PageSkeleton";

async function MenuContent({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <ManagementModuleView section="menu" slug={slug} />;
}

export default function MenuSectionPage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MenuContent params={params} />
    </Suspense>
  );
}
