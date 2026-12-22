"use client";

import { ArrowLeft, History } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { ReportPreview } from "@/features/inspector/components/report-preview";
import { ReportStatusBadge } from "@/features/inspector/components/report-status";
import { findProject } from "@/features/projects/sim-data";
import { buildReportContext, reportId } from "@/features/reports/context";
import { saveReport, useHydrated, useReport } from "@/features/reports/store";
import { approveReport, requestRevision } from "@/features/reports/workflow";
import { formatDateWeekday, formatTime } from "@/lib/format";

const ACTOR = "Team Leader";
const ACTION_LABEL = {
  dibuat: "Draf dibuat",
  dikirim: "Dikirim",
  "revisi-diminta": "Revisi diminta",
  "dikirim-ulang": "Dikirim ulang",
  disetujui: "Disetujui",
} as const;

/** Pemeriksaan laporan harian oleh Team Leader (simulasi). */
export function ReviewReport({ slug, date }: { slug: string; date: string }) {
  const project = findProject(slug);
  const hydrated = useHydrated();
  const report = useReport(reportId(slug, date));
  const context = useMemo(
    () => (project ? buildReportContext(project, date) : null),
    [project, date],
  );
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState(false);

  if (!project || !context) return null;
  if (!hydrated)
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Memuat laporan…
      </p>
    );
  const back = (
    <Link
      href={`/proyek/${slug}`}
      className="-ml-2 inline-flex min-h-11 w-fit items-center gap-1 px-2 text-sm font-medium text-muted-foreground hover:text-foreground"
    >
      <ArrowLeft aria-hidden className="size-4" />
      Dashboard
    </Link>
  );
  if (!report || report.status === "draf") {
    return (
      <div className="mx-auto max-w-3xl">
        {back}
        <p className="py-10 text-center text-sm text-muted-foreground">
          Laporan belum dikirim Inspector.
        </p>
      </div>
    );
  }
  const waiting = report.status === "menunggu-persetujuan";
  const now = () => new Date().toISOString();

  return (
    <div className="mx-auto w-full max-w-3xl">
      {back}
      <div className="mb-4 flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-semibold tracking-tight">
            Periksa {report.number}
          </h1>
          <ReportStatusBadge status={report.status} />
          {report.resubmitted && waiting ? (
            <span className="text-sm font-medium text-brand">
              Revisi dikirim ulang
            </span>
          ) : null}
        </div>
        <p className="text-sm text-muted-foreground">
          {formatDateWeekday(report.date)} • {report.pic}
        </p>
      </div>

      {report.status === "perlu-revisi" ? (
        <div
          role="status"
          className="mb-4 flex gap-2 rounded-md border border-danger/40 bg-danger-soft p-3 text-sm"
        >
          <History aria-hidden className="size-5 shrink-0 text-danger" />
          <p>
            <span className="font-semibold">Dikembalikan ke Inspector.</span>{" "}
            {report.revisionNote}
          </p>
        </div>
      ) : null}

      <div className="rounded-lg border bg-card px-4 py-1">
        <ReportPreview report={report} context={context} />
      </div>

      <section
        aria-labelledby="judul-riwayat"
        className="mt-4 rounded-lg border bg-card p-4"
      >
        <h2 id="judul-riwayat" className="mb-2 text-sm font-semibold">
          Riwayat
        </h2>
        <ol className="flex flex-col gap-1 text-sm">
          {report.history.map((h, i) => (
            <li key={i} className="tabular">
              {formatTime(h.at)} • {ACTION_LABEL[h.action]} oleh {h.actor}
              {h.note ? (
                <span className="block text-muted-foreground">{h.note}</span>
              ) : null}
            </li>
          ))}
        </ol>
      </section>

      {waiting ? (
        <div
          data-sticky-bottom=""
          className="sticky bottom-0 z-20 -mx-3 mt-4 flex justify-end gap-2 border-t bg-card/95 px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur sm:-mx-4 sm:px-4 lg:mx-0 lg:rounded-lg lg:border"
        >
          <Button
            variant="outline"
            size="lg"
            className="h-11 flex-1 sm:flex-none"
            onClick={() => setAsking(true)}
          >
            Minta revisi
          </Button>
          <Button
            size="lg"
            className="h-11 flex-1 sm:flex-none"
            onClick={() => saveReport(approveReport(report, ACTOR, now()))}
          >
            Setujui
          </Button>
        </div>
      ) : null}

      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent className="sm:max-w-md">
          <DialogTitle>Minta revisi {report.number}</DialogTitle>
          <DialogDescription>
            Tulis bagian yang perlu diperbaiki Inspector.
          </DialogDescription>
          <div>
            <label
              htmlFor="alasan-revisi"
              className="mb-1 block text-sm font-medium"
            >
              Alasan revisi
            </label>
            <textarea
              id="alasan-revisi"
              rows={3}
              value={note}
              aria-invalid={noteError || undefined}
              onChange={(e) => {
                setNote(e.currentTarget.value);
                setNoteError(false);
              }}
              className="w-full rounded-md border border-input bg-card px-3 py-2 text-base md:text-sm"
            />
            {noteError ? (
              <p className="mt-1 text-[13px] font-medium text-danger">
                Alasan revisi wajib diisi.
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              size="lg"
              onClick={() => setAsking(false)}
            >
              Batal
            </Button>
            <Button
              size="lg"
              onClick={() => {
                if (!note.trim()) {
                  setNoteError(true);
                  return;
                }
                saveReport(requestRevision(report, note, ACTOR, now()));
                setAsking(false);
                setNote("");
              }}
            >
              Kirim permintaan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
