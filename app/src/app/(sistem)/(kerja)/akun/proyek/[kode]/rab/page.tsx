import type { Metadata } from "next";
import { Suspense } from "react";
import { RabView } from "@/features/rab/components/contract-views";

export const metadata: Metadata = { title: "RAB proyek" };

async function Rab({ params }: { params: Promise<{ kode: string }> }) {
  const { kode } = await params;
  return <RabView code={decodeURIComponent(kode)} />;
}

export default function ProjectRabPage({
  params,
}: PageProps<"/akun/proyek/[kode]/rab">) {
  return (
    <Suspense
      fallback={
        <p className="py-10 text-center text-sm text-muted-foreground">
          Memuat RAB…
        </p>
      }
    >
      <Rab params={params} />
    </Suspense>
  );
}
