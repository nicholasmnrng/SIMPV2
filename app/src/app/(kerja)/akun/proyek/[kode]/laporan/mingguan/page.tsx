import type { Metadata } from "next";
import { Suspense } from "react";
import { WeekListView } from "@/features/measurement/components/measurement-views";

export const metadata: Metadata = { title: "Laporan mingguan" };

async function Weeks({
  params,
}: PageProps<"/akun/proyek/[kode]/laporan/mingguan">) {
  const { kode } = await params;
  return <WeekListView code={decodeURIComponent(kode)} />;
}

export default function WeeklyReportsPage(
  props: PageProps<"/akun/proyek/[kode]/laporan/mingguan">,
) {
  return (
    <Suspense
      fallback={
        <p className="py-10 text-center text-sm text-muted-foreground">
          Memuat laporan mingguan…
        </p>
      }
    >
      <Weeks {...props} />
    </Suspense>
  );
}
