import type { Metadata } from "next";
import { Suspense } from "react";
import { DashboardView } from "@/features/dashboard/components/dashboard-view";

export const metadata: Metadata = { title: "Dashboard proyek" };

async function Dashboard({ params }: { params: Promise<{ kode: string }> }) {
  const { kode } = await params;
  return <DashboardView code={decodeURIComponent(kode)} />;
}

export default function ProjectDashboardPage({
  params,
}: PageProps<"/akun/proyek/[kode]/dashboard">) {
  return (
    <Suspense
      fallback={
        <p className="py-10 text-center text-sm text-muted-foreground">
          Memuat dashboard…
        </p>
      }
    >
      <Dashboard params={params} />
    </Suspense>
  );
}
