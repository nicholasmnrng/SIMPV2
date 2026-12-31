import type { Metadata } from "next";
import { Suspense } from "react";
import { ContractIdentityView } from "@/features/rab/components/contract-views";

export const metadata: Metadata = { title: "Identitas kontrak" };

async function Identity({ params }: { params: Promise<{ kode: string }> }) {
  const { kode } = await params;
  return <ContractIdentityView code={decodeURIComponent(kode)} />;
}

export default function ContractIdentityPage({
  params,
}: PageProps<"/akun/proyek/[kode]/kontrak">) {
  return (
    // Parameter dan sesi dibaca per permintaan, di balik Suspense (cacheComponents).
    <Suspense
      fallback={
        <p className="py-10 text-center text-sm text-muted-foreground">
          Memuat identitas kontrak…
        </p>
      }
    >
      <Identity params={params} />
    </Suspense>
  );
}
