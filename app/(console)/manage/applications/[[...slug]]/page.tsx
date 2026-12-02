import { Suspense } from "react";
import { ApplicationsView } from "@/components/console/views/ApplicationsView";
import { PageSkeleton } from "@/components/console/PageSkeleton";

async function ApplicationsContent({ params }: { params: Promise<{ slug?: string[] }> }) {
  const { slug } = await params;
  return <ApplicationsView slug={slug?.[0] ?? "marketplace"} />;
}

export default function ApplicationsPage({ params }: { params: Promise<{ slug?: string[] }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ApplicationsContent params={params} />
    </Suspense>
  );
}
