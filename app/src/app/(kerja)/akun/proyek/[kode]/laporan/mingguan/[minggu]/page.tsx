import type { Metadata } from "next";
import { Suspense } from "react";
import { WeekView } from "@/features/measurement/components/measurement-views";

export const metadata: Metadata = { title: "Hasil ukur mingguan" };

/** Nomor positif dari URL; 0 = tidak sah, berujung "tidak ditemukan". */
const toNumber = (v: string) => (/^\d{1,4}$/.test(v) ? Number(v) : 0);

async function Week({
  params,
  searchParams,
}: PageProps<"/akun/proyek/[kode]/laporan/mingguan/[minggu]">) {
  const [{ kode, minggu }, { versi }] = await Promise.all([
    params,
    searchParams,
  ]);
  return (
    <WeekView
      code={decodeURIComponent(kode)}
      weekNo={toNumber(minggu)}
      versionNo={typeof versi === "string" ? toNumber(versi) : undefined}
    />
  );
}

export default function WeeklyMeasurementPage(
  props: PageProps<"/akun/proyek/[kode]/laporan/mingguan/[minggu]">,
) {
  return (
    <Suspense
      fallback={
        <p className="py-10 text-center text-sm text-muted-foreground">
          Memuat hasil ukur…
        </p>
      }
    >
      <Week {...props} />
    </Suspense>
  );
}
