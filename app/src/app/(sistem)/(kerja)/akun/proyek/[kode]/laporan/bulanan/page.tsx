import type { Metadata } from "next";
import { Suspense } from "react";
import { MonthListView } from "@/features/recap/components/recap-views";

export const metadata: Metadata = { title: "Rekap bulanan" };

async function Content({
  params,
}: PageProps<"/akun/proyek/[kode]/laporan/bulanan">) {
  const { kode } = await params;
  return <MonthListView code={decodeURIComponent(kode)} />;
}

export default function MonthlyRecapsPage(
  props: PageProps<"/akun/proyek/[kode]/laporan/bulanan">,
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
