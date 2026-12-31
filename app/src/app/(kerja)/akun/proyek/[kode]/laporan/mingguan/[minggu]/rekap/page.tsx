import type { Metadata } from "next";
import { Suspense } from "react";
import { WeekRecapView } from "@/features/recap/components/recap-views";

export const metadata: Metadata = { title: "Rekap mingguan" };

/** Nomor positif dari URL; 0 = tidak sah, berujung "tidak ditemukan". */
const toNumber = (v: string) => (/^\d{1,4}$/.test(v) ? Number(v) : 0);

async function Content({
  params,
  searchParams,
}: PageProps<"/akun/proyek/[kode]/laporan/mingguan/[minggu]/rekap">) {
  const [{ kode, minggu }, { versi }] = await Promise.all([
    params,
    searchParams,
  ]);
  return (
    <WeekRecapView
      code={decodeURIComponent(kode)}
      weekNo={toNumber(minggu)}
      versionNo={typeof versi === "string" ? toNumber(versi) : undefined}
    />
  );
}

export default function WeekRecapPage(
  props: PageProps<"/akun/proyek/[kode]/laporan/mingguan/[minggu]/rekap">,
) {
  return (
    <Suspense
      fallback={
        <p className="py-10 text-center text-sm text-muted-foreground">
          Memuat rekap mingguan…
        </p>
      }
    >
      <Content {...props} />
    </Suspense>
  );
}
