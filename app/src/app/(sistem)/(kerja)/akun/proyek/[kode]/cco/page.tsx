import type { Metadata } from "next";
import { Suspense } from "react";
import { CcoView } from "@/features/cco/components/cco-view";

export const metadata: Metadata = { title: "CCO & Addendum" };

async function Changes({ params }: { params: Promise<{ kode: string }> }) {
  const { kode } = await params;
  return <CcoView code={decodeURIComponent(kode)} />;
}

export default function ProjectChangesPage({
  params,
}: PageProps<"/akun/proyek/[kode]/cco">) {
  return (
    <Suspense
      fallback={
        <p className="py-10 text-center text-sm text-muted-foreground">
          Memuat perubahan kontrak…
        </p>
      }
    >
      <Changes params={params} />
    </Suspense>
  );
}
