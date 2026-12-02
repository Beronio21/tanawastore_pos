import { Suspense } from "react";
import { ManagementModuleView } from "@/components/console/views/ManagementModuleView";
import { PageSkeleton } from "@/components/console/PageSkeleton";

async function RegisterContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <ManagementModuleView section="access" slug="tablets" registerId={id} registerBasePath="/manage/access/tablets" />
  );
}

export default function RegisterFormPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <RegisterContent params={params} />
    </Suspense>
  );
}
