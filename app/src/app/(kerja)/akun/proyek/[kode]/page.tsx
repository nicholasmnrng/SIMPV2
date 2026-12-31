import type { Metadata } from "next";
import { Suspense } from "react";
import { TeamView } from "@/features/team/components/team-view";

export const metadata: Metadata = { title: "Tim proyek" };

async function Team({ params }: { params: Promise<{ kode: string }> }) {
  const { kode } = await params;
  return <TeamView code={decodeURIComponent(kode)} />;
}

export default function ProjectTeamPage({
  params,
}: PageProps<"/akun/proyek/[kode]">) {
  return (
    // Parameter dan sesi dibaca per permintaan, di balik Suspense (cacheComponents).
    <Suspense
      fallback={
        <p className="py-10 text-center text-sm text-muted-foreground">
          Memuat tim proyek…
        </p>
      }
    >
      <Team params={params} />
    </Suspense>
  );
}
