import type { Metadata } from "next";
import { Suspense } from "react";
import { ReportDayView } from "@/features/inspector/components/db-report-views";

export const metadata: Metadata = { title: "Laporan harian" };

type Props = PageProps<"/akun/proyek/[kode]/laporan/[tanggal]">;

async function Report({ params }: { params: Props["params"] }) {
  const { kode, tanggal } = await params;
  return <ReportDayView code={decodeURIComponent(kode)} date={tanggal} />;
}

export default function ProjectReportPage({ params }: Props) {
  return (
    <Suspense
      fallback={
        <p className="py-10 text-center text-sm text-muted-foreground">
          Memuat laporan…
        </p>
      }
    >
      <Report params={params} />
    </Suspense>
  );
}
