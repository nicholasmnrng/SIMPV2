"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ReportList } from "@/features/inspector/components/report-list";
import { useProjectReports } from "@/features/reports/store";
import { ownerReportHref } from "../paths";

const INITIAL = 5;

/** Laporan harian yang sudah disetujui Team Leader. Draf, antrean dan revisi tidak ditampilkan. */
export function OwnerReports({ slug }: { slug: string }) {
  const approved = useProjectReports(slug).filter(
    (r) => r.status === "disetujui",
  );
  const [all, setAll] = useState(false);
  const shown = all ? approved : approved.slice(0, INITIAL);
  return (
    <div>
      <ReportList
        reports={shown}
        hrefFor={(r) => ownerReportHref(r.projectSlug, r.date)}
      />
      {approved.length > INITIAL ? (
        <div className="border-t px-4 py-2">
          <Button
            variant="ghost"
            size="sm"
            className="-ml-2 text-primary"
            aria-expanded={all}
            onClick={() => setAll((v) => !v)}
          >
            {all
              ? "Tampilkan lebih sedikit"
              : `Tampilkan semua (${approved.length})`}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
