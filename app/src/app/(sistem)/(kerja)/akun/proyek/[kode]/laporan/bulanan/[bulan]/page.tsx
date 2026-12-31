import type { Metadata } from "next";
import { Suspense } from "react";
import { MonthRecapView } from "@/features/recap/components/recap-views";

export const metadata: Metadata = { title: "Rekap bulanan" };

/** Nomor positif dari URL; 0 = tidak sah, berujung "tidak ditemukan". */
const toNumber = (v: string) => (/^\d{1,4}$/.test(v) ? Number(v) : 0);

async function Content({
  params,
  searchParams,
}: PageProps<"/akun/proyek/[kode]/laporan/bulanan/[bulan]">) {
  const [{ kode, bulan }, { versi }] = await Promise.all([
    params,
    searchParams,
  ]);
  return (
    <MonthRecapView
      code={decodeURIComponent(kode)}
      month={toNumber(bulan)}
      version={
        versi === "baru"
          ? "baru"
          : typeof versi === "string"
            ? toNumber(versi)
            : undefined
      }
    />
  );
}

export default function MonthRecapPage(
  props: PageProps<"/akun/proyek/[kode]/laporan/bulanan/[bulan]">,
) {
  return (
    <Suspense
      fallback={
        <p className="py-10 text-center text-sm text-muted-foreground">
          Memuat rekap bulanan…
        </p>
      }
    >
      <Content {...props} />
    </Suspense>
  );
}
