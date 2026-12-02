import { Suspense } from "react";
import { ManagementModuleView } from "@/components/console/views/ManagementModuleView";
import { PageSkeleton } from "@/components/console/PageSkeleton";

async function PositionFormContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ManagementModuleView section="access" slug="role_listing" positionId={id} />;
}

export default function PositionFormAliasPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PositionFormContent params={params} />
    </Suspense>
  );
}
