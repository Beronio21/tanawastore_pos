import { Suspense } from "react";
import { LocationsView } from "@/components/console/views/LocationsView";
import { PageSkeleton } from "@/components/console/PageSkeleton";

async function LocationContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LocationsView key={id} id={id} basePath="/manage/access/locations" />;
}

export default function LocationFormPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <LocationContent params={params} />
    </Suspense>
  );
}
