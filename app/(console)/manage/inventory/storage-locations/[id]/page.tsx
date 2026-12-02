import { Suspense } from "react";
import { ManagementModuleView } from "@/components/console/views/ManagementModuleView";
import { PageSkeleton } from "@/components/console/PageSkeleton";

async function StorageContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ManagementModuleView section="calculations" slug="storages" storageLocationId={id} />;
}

export default function StorageLocationFormPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <StorageContent params={params} />
    </Suspense>
  );
}
