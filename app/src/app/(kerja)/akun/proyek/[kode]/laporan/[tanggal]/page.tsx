import type { Metadata } from "next";
import { Suspense } from "react";
import { ReportDayView } from "@/features/inspector/components/db-report-views";

export const metadata: Metadata = { title: "Laporan harian" };

type Props = PageProps<"/akun/proyek/[kode]/laporan/[tanggal]">;

async function Report({ params, searchParams }: Props) {
  const [{ kode, tanggal }, { versi }] = await Promise.all([
    params,
    searchParams,
  ]);
  const versionNo =
    typeof versi === "string" && /^\d{1,4}$/.test(versi)
      ? Number(versi)
      : undefined;
  return (
    <ReportDayView
      code={decodeURIComponent(kode)}
      date={tanggal}
      versionNo={versionNo}
    />
  );
}

export default function ProjectReportPage(props: Props) {
  return (
    <Suspense
      fallback={
        <p className="py-10 text-center text-sm text-muted-foreground">
          Memuat laporan…
        </p>
      }
    >
      <Report {...props} />
    </Suspense>
  );
}
