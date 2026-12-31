import type { Metadata } from "next";
import { Suspense } from "react";
import { ReportMonthView } from "@/features/inspector/components/db-report-views";

export const metadata: Metadata = { title: "Laporan harian" };

async function Reports({
  params,
  searchParams,
}: PageProps<"/akun/proyek/[kode]/laporan">) {
  const [{ kode }, { bulan }] = await Promise.all([params, searchParams]);
  const month =
    typeof bulan === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(bulan)
      ? bulan
      : undefined;
  return <ReportMonthView code={decodeURIComponent(kode)} month={month} />;
}

export default function ProjectReportsPage(
  props: PageProps<"/akun/proyek/[kode]/laporan">,
) {
  return (
    <Suspense
      fallback={
        <p className="py-10 text-center text-sm text-muted-foreground">
          Memuat laporan…
        </p>
      }
    >
      <Reports {...props} />
    </Suspense>
  );
}
