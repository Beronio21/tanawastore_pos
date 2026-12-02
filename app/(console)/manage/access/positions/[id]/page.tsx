import { Suspense } from "react";
import { ManagementModuleView } from "@/components/console/views/ManagementModuleView";
import { PageSkeleton } from "@/components/console/PageSkeleton";

async function PositionContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ManagementModuleView section="access" slug="positions" positionId={id} />;
}

export default function PositionFormPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PositionContent params={params} />
    </Suspense>
  );
}
