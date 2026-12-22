"use client";

import { ChevronRight, History } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { findProject, SIM_REFERENCE_DATE } from "@/features/projects/sim-data";
import { createDraftReport, reportId } from "@/features/reports/context";
import {
  saveReport,
  useHydrated,
  useProjectReports,
} from "@/features/reports/store";
import { formatTime } from "@/lib/format";
import {
  collectPhotos,
  primaryActionLabel,
  reportHref,
} from "../report-helpers";
import { PhotoGrid } from "./photo-grid";
import { ReportList } from "./report-list";
import { ReportStatusBadge } from "./report-status";

export function InspectorHome({ slug }: { slug: string }) {
  const project = findProject(slug);
  const router = useRouter();
  const hydrated = useHydrated();
  const reports = useProjectReports(slug);
  if (!project) return null;
  const today = reports.find(
    (r) => r.id === reportId(slug, SIM_REFERENCE_DATE),
  );
  const revisions = reports.filter((r) => r.status === "perlu-revisi");
  const photos = collectPhotos(project, reports).slice(0, 6);

  const primary = () => {
    if (!today)
      saveReport(
        createDraftReport(
          project,
          SIM_REFERENCE_DATE,
          new Date().toISOString(),
        ),
      );
    router.push(reportHref(slug, SIM_REFERENCE_DATE));
  };

  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      <section
        aria-labelledby="judul-hari-ini"
        className="rounded-lg border bg-card p-4"
        aria-busy={!hydrated}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="judul-hari-ini" className="text-base font-semibold">
            Laporan hari ini
          </h2>
          {hydrated ? (
            <ReportStatusBadge status={today?.status ?? "belum-dibuat"} />
          ) : null}
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {!hydrated
            ? "Memuat…"
            : !today
              ? "Belum ada laporan untuk hari ini."
              : today.status === "draf"
                ? `Draf tersimpan pukul ${formatTime(today.updatedAt)}.`
                : today.status === "perlu-revisi"
                  ? today.revisionNote
                  : today.status === "menunggu-persetujuan"
                    ? `Terkirim${today.submittedAt ? ` pukul ${formatTime(today.submittedAt)}` : ""}. Menunggu Team Leader.`
                    : "Sudah disetujui Team Leader."}
        </p>
        <Button
          size="lg"
          className="mt-3 h-12 w-full text-base sm:w-auto"
          disabled={!hydrated}
          onClick={primary}
        >
          {primaryActionLabel(today)}
        </Button>
      </section>

      <div className="grid gap-3 sm:gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-3 sm:gap-4 lg:col-span-2">
          {revisions.length > 0 ? (
            <Panel
              title={`Perlu revisi (${revisions.length})`}
              titleId="judul-revisi"
            >
              <ul className="divide-y">
                {revisions.map((r) => (
                  <li key={r.id}>
                    <Link
                      href={reportHref(slug, r.date)}
                      className="flex min-h-14 items-start gap-3 px-4 py-3 hover:bg-accent"
                    >
                      <History
                        aria-hidden
                        className="mt-0.5 size-5 shrink-0 text-danger"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-semibold">
                          Perbaiki {r.number}
                        </span>
                        <span className="block text-sm text-muted-foreground">
                          {r.revisionNote}
                        </span>
                      </span>
                      <ChevronRight
                        aria-hidden
                        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
          <Panel
            title="Laporan terbaru"
            titleId="judul-laporan-terbaru"
            actions={
              <Link
                href={`/proyek/${slug}/inspector/laporan`}
                className="inline-flex min-h-11 items-center px-1 text-sm font-medium text-primary hover:underline"
              >
                Semua laporan
              </Link>
            }
          >
            <ReportList reports={reports.slice(0, 5)} />
          </Panel>
        </div>
        <Panel
          title="Dokumentasi terbaru"
          titleId="judul-dok-inspector"
          actions={
            <Link
              href={`/proyek/${slug}/inspector/foto`}
              className="inline-flex min-h-11 items-center px-1 text-sm font-medium text-primary hover:underline"
            >
              Semua foto
            </Link>
          }
        >
          <PhotoGrid photos={photos} slug={slug} compact />
        </Panel>
      </div>
    </div>
  );
}
