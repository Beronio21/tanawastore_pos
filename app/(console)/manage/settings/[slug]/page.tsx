import { Suspense } from "react";
import { ManagementModuleView } from "@/components/console/views/ManagementModuleView";
import { PageSkeleton } from "@/components/console/PageSkeleton";

async function SettingsContent({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <ManagementModuleView section="settings" slug={slug} />;
}

export default function SettingsPage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SettingsContent params={params} />
    </Suspense>
  );
}
