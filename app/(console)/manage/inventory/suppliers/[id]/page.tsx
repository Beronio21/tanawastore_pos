import { Suspense } from "react";
import { ManagementModuleView } from "@/components/console/views/ManagementModuleView";
import { PageSkeleton } from "@/components/console/PageSkeleton";

async function SupplierContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ManagementModuleView section="calculations" slug="suppliers" supplierId={id} />;
}

export default function SupplierFormPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SupplierContent params={params} />
    </Suspense>
  );
}
