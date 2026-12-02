import { Suspense } from "react";
import { ManagementModuleView } from "@/components/console/views/ManagementModuleView";
import { PageSkeleton } from "@/components/console/PageSkeleton";

async function SupplierFormContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ManagementModuleView section="calculations" slug="suppliers" supplierId={id} />;
}

export default function CalculationsSupplierFormPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SupplierFormContent params={params} />
    </Suspense>
  );
}
