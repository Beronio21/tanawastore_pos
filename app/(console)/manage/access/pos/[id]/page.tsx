import { Suspense } from "react";
import { ManagementModuleView } from "@/components/console/views/ManagementModuleView";
import { PageSkeleton } from "@/components/console/PageSkeleton";

async function RegisterAliasContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <ManagementModuleView section="access" slug="pos" registerId={id} registerBasePath="/manage/access/pos" />
  );
}

export default function RegisterAliasFormPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <RegisterAliasContent params={params} />
    </Suspense>
  );
}
