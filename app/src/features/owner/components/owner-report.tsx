"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { ReportPreview } from "@/features/inspector/components/report-preview";
import { ReportStatusBadge } from "@/features/inspector/components/report-status";
import { findProject } from "@/features/projects/sim-data";
import { buildReportContext, reportId } from "@/features/reports/context";
import { useHydrated, useReport } from "@/features/reports/store";
import { formatDateWeekday } from "@/lib/format";
import { ownerHome } from "../paths";

/**
 * Laporan harian untuk Owner: hanya bila sudah disetujui. Tanpa tombol ubah,
 * catatan revisi atau riwayat pemeriksaan internal (PRD 03).
 */
export function OwnerReport({ slug, date }: { slug: string; date: string }) {
  const project = findProject(slug);
  const hydrated = useHydrated();
  const report = useReport(reportId(slug, date));
  const context = useMemo(
    () => (project ? buildReportContext(project, date) : null),
    [project, date],
  );
  if (!project || !context) return null;
  const back = (
    <Link
      href={ownerHome(slug)}
      className="-ml-2 inline-flex min-h-11 w-fit items-center gap-1 px-2 text-sm font-medium text-muted-foreground hover:text-foreground"
    >
      <ArrowLeft aria-hidden className="size-4" />
      Ringkasan resmi
    </Link>
  );
  if (!hydrated)
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Memuat laporan…
      </p>
    );
  if (!report || report.status !== "disetujui")
    return (
      <div className="mx-auto w-full max-w-3xl">
        {back}
        <p className="py-10 text-center text-sm text-muted-foreground">
          Laporan tanggal ini belum disetujui sehingga belum dapat dilihat.
        </p>
      </div>
    );
  return (
    <div className="mx-auto w-full max-w-3xl">
      {back}
      <div className="mb-4 flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-semibold tracking-tight">
            {report.number}
          </h1>
          <ReportStatusBadge status={report.status} />
        </div>
        <p className="text-sm text-muted-foreground">
          {formatDateWeekday(report.date)} • {project.name}
        </p>
      </div>
      <div className="rounded-lg border bg-card px-4 py-1">
        <ReportPreview report={report} context={context} />
      </div>
    </div>
  );
}
