"use client";

import { Panel } from "@/components/ui/panel";
import { useHydrated, useProjectReports } from "@/features/reports/store";
import { ReportList } from "./report-list";

export function ReportIndex({ slug }: { slug: string }) {
  const hydrated = useHydrated();
  const reports = useProjectReports(slug);
  return (
    <Panel
      title="Semua laporan"
      titleId="judul-semua-laporan"
      aria-busy={!hydrated}
    >
      <ReportList reports={reports} />
    </Panel>
  );
}
