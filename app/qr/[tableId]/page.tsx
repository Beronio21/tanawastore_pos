import { Suspense } from "react";
import { QrMenuClient } from "@/components/qr/QrMenuClient";

async function QrMenuContent({ params }: { params: Promise<{ tableId: string }> }) {
  const { tableId } = await params;
  return <QrMenuClient tableId={tableId} />;
}

export default function QrMenuPage({ params }: { params: Promise<{ tableId: string }> }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-50 dark:bg-[#1D2024]" />}>
      <QrMenuContent params={params} />
    </Suspense>
  );
}
