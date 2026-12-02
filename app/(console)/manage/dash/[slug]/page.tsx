import { Suspense } from "react";
import { ReportsView } from "@/components/console/views/ReportsView";
import { PageSkeleton } from "@/components/console/PageSkeleton";

async function DashContent({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <ReportsView slug={slug} />;
}

export default function ReportsPage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DashContent params={params} />
    </Suspense>
  );
}
