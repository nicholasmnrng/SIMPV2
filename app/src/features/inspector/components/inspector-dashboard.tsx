import Link from "next/link";
import { Suspense } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Header, stateNotice } from "@/features/rab/components/contract-views";
import { loadReportMonth, type ReportMonth } from "@/features/reports/daily";
import { TaskPanel } from "@/features/reports/components/task-panel";
import { formatDateWeekday } from "@/lib/format";
import { cn } from "@/lib/utils";
import { OpenReportForm } from "./open-report-form";
import { ProjectClosing } from "./project-closing";
import { ReportStatusBadge } from "./report-status";

const ACTION = {
  draf: "Lanjutkan Draf",
  "perlu-revisi": "Perbaiki Laporan",
  "menunggu-persetujuan": "Lihat Laporan",
  disetujui: "Lihat Laporan",
} as const;

function idleNote(d: ReportMonth): string {
  switch (d.contract.project.status) {
    case "draf":
      return "Laporan harian dimulai setelah proyek diaktifkan.";
    case "arsip":
      return "Proyek diarsipkan. Laporan hanya dapat dibaca.";
    default:
      return "Hari ini di luar masa pelaksanaan.";
  }
}

/** UX-01: proyek, tanggal hari ini dan satu tombol utama sesuai status. */
export async function InspectorDashboard({ code }: { code: string }) {
  const state = await loadReportMonth(code, undefined);
  if (state.kind !== "ok") return stateNotice(state.kind);
  const d = state.data;
  const { project } = d.contract;
  const base = `/akun/proyek/${encodeURIComponent(project.code)}/laporan`;
  const status =
    d.days.find((day) => day.date === d.today)?.status ?? "belum-dibuat";
  const open = d.canOpenToday || status !== "belum-dibuat";
  return (
    <div className="flex flex-col gap-4">
      <Header d={d.contract} current="dashboard" />
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        <section
          aria-labelledby="judul-hari-ini"
          className="flex flex-col gap-3 rounded-lg border bg-card px-4 py-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 id="judul-hari-ini" className="text-base font-semibold">
                Laporan hari ini
              </h2>
              <p className="text-sm text-muted-foreground">
                {formatDateWeekday(d.today)}
              </p>
            </div>
            {open ? <ReportStatusBadge status={status} /> : null}
          </div>
          {!open ? (
            <p role="note" className="text-sm text-muted-foreground">
              {idleNote(d)}
            </p>
          ) : status === "belum-dibuat" ? (
            <OpenReportForm
              projectId={project.id}
              code={project.code}
              date={d.today}
              label="Buat Laporan"
            />
          ) : (
            <Link
              href={`${base}/${d.today}`}
              className={cn(
                buttonVariants({ size: "lg" }),
                "h-11 self-stretch sm:self-start",
              )}
            >
              {ACTION[status]}
            </Link>
          )}
        </section>
        <TaskPanel
          tasks={d.tasks.filter((t) => t.date !== d.today)}
          base={base}
        />
        {!open && project.status !== "draf" ? (
          <Suspense
            fallback={
              <p className="text-sm text-muted-foreground">Memuat ringkasan…</p>
            }
          >
            <ProjectClosing contract={d.contract} today={d.today} base={base} />
          </Suspense>
        ) : null}
        <Link
          href={base}
          className="inline-flex min-h-11 items-center self-start text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          Semua laporan harian
        </Link>
      </div>
    </div>
  );
}
