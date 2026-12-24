import type { Metadata } from "next";
import { Suspense } from "react";
import { ScheduleView } from "@/features/schedule/components/schedule-view";

export const metadata: Metadata = { title: "Jadwal proyek" };

async function Schedule({ params }: { params: Promise<{ kode: string }> }) {
  const { kode } = await params;
  return <ScheduleView code={decodeURIComponent(kode)} />;
}

export default function ProjectSchedulePage({
  params,
}: PageProps<"/akun/proyek/[kode]/jadwal">) {
  return (
    <Suspense
      fallback={
        <p className="py-10 text-center text-sm text-muted-foreground">
          Memuat jadwal…
        </p>
      }
    >
      <Schedule params={params} />
    </Suspense>
  );
}
