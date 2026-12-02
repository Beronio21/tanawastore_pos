import { Suspense } from "react";
import { LocationsView } from "@/components/console/views/LocationsView";
import { PageSkeleton } from "@/components/console/PageSkeleton";

async function PlaceContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LocationsView key={id} id={id} basePath="/manage/access/places" />;
}

export default function PlaceFormPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PlaceContent params={params} />
    </Suspense>
  );
}
