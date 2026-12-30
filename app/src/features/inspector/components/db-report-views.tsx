import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { Header, stateNotice } from "@/features/rab/components/contract-views";
import {
  loadReportMonth,
  loadReportPage,
  type ReportHistoryRow,
} from "@/features/reports/daily";
import { isEditable } from "@/features/reports/workflow";
import { formatEventTime } from "@/features/team/history";
import { formatDateWeekday, parseIsoDate } from "@/lib/format";
import { DbReportForm } from "./db-report-form";
import { OpenReportForm } from "./open-report-form";
import { ReportPreview } from "./report-preview";
import { ReportStatusBadge } from "./report-status";

const monthLabel = (month: string) =>
  new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric" }).format(
    parseIsoDate(`${month}-01`),
  );

const navClass =
  "inline-flex min-h-11 items-center gap-1 px-2 text-sm font-medium text-primary underline-offset-4 hover:underline";

/** Daftar laporan harian satu bulan dan tombol Laporan Hari Ini (LH-01). */
export async function ReportMonthView({
  code,
  month,
}: {
  code: string;
  month: string | undefined;
}) {
  const state = await loadReportMonth(code, month);
  if (state.kind !== "ok") return stateNotice(state.kind);
  const d = state.data;
  const { project } = d.contract;
  const base = `/akun/proyek/${encodeURIComponent(project.code)}/laporan`;
  return (
    <div className="flex flex-col gap-4">
      <Header d={d.contract} current="laporan" />
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        {d.canOpenToday ? (
          <OpenReportForm
            projectId={project.id}
            code={project.code}
            date={d.today}
            label="Laporan Hari Ini"
          />
        ) : (
          <p role="note" className="text-sm text-muted-foreground">
            {project.status === "draf"
              ? "Laporan harian dimulai setelah proyek diaktifkan."
              : project.status === "arsip"
                ? "Proyek diarsipkan. Laporan hanya dapat dibaca."
                : d.canWrite
                  ? "Hari ini di luar masa pelaksanaan."
                  : "Laporan diisi oleh Inspector dan Team Leader proyek."}
          </p>
        )}
        {d.days.length > 0 ? (
          <section
            aria-labelledby="judul-bulan"
            className="rounded-lg border bg-card"
          >
            <div className="flex items-center justify-between gap-2 border-b px-2 sm:px-4">
              {d.previousMonth ? (
                <Link
                  href={`${base}?bulan=${d.previousMonth}`}
                  className={navClass}
                  aria-label={`Bulan ${monthLabel(d.previousMonth)}`}
                >
                  <ChevronLeft aria-hidden className="size-4" />
                  Sebelumnya
                </Link>
              ) : (
                <span className="w-24" />
              )}
              <h2 id="judul-bulan" className="py-3 text-base font-semibold">
                {monthLabel(d.month)}
              </h2>
              {d.nextMonth ? (
                <Link
                  href={`${base}?bulan=${d.nextMonth}`}
                  className={navClass}
                  aria-label={`Bulan ${monthLabel(d.nextMonth)}`}
                >
                  Berikutnya
                  <ChevronRight aria-hidden className="size-4" />
                </Link>
              ) : (
                <span className="w-24" />
              )}
            </div>
            <ul className="divide-y" aria-label="Laporan harian">
              {d.days.map((day) => (
                <li key={day.date}>
                  <Link
                    href={`${base}/${day.date}`}
                    className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2 hover:bg-accent"
                  >
                    <span className="min-w-0">
                      <span className="block text-[15px] font-medium">
                        {formatDateWeekday(day.date)}
                      </span>
                      {day.summary ? (
                        <span className="block text-[13px] text-muted-foreground">
                          {day.summary}
                        </span>
                      ) : null}
                    </span>
                    <ReportStatusBadge status={day.status} />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </div>
  );
}

function History({
  rows,
  timezone,
}: {
  rows: ReportHistoryRow[];
  timezone: string;
}) {
  if (!rows.length) return null;
  return (
    <section
      aria-labelledby="judul-riwayat"
      className="mt-4 rounded-lg border bg-card px-4 py-3"
    >
      <h2 id="judul-riwayat" className="text-sm font-semibold">
        Riwayat laporan
      </h2>
      <ul className="mt-1 flex flex-col gap-1 text-sm">
        {rows.map((r) => (
          <li key={r.id}>
            {r.text}{" "}
            <span className="tabular text-muted-foreground">
              • {formatEventTime(r.occurredAt, timezone)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Formulir atau tampilan baca laporan satu tanggal. */
export async function ReportDayView({
  code,
  date,
}: {
  code: string;
  date: string;
}) {
  const state = await loadReportPage(code, date);
  if (state.kind !== "ok") return stateNotice(state.kind);
  const d = state.data;
  const { project } = d.contract;
  const backHref = `/akun/proyek/${encodeURIComponent(project.code)}/laporan`;
  const footer = <History rows={d.history} timezone={project.timezone} />;

  if (!d.snapshot)
    return (
      <div className="mx-auto flex w-full max-w-md flex-col items-center gap-3 py-12 text-center">
        <h1 className="text-lg font-semibold">
          Laporan {formatDateWeekday(d.date)} belum dibuat
        </h1>
        {d.reportable && d.access.canWrite ? (
          <OpenReportForm
            projectId={project.id}
            code={project.code}
            date={d.date}
            label="Buat laporan"
          />
        ) : (
          <p className="text-sm text-muted-foreground">
            {!d.reportable
              ? "Tanggal ini di luar masa pelaksanaan atau belum tiba."
              : "Laporan diisi oleh Inspector dan Team Leader proyek aktif."}
          </p>
        )}
        <Link href={backHref} className={navClass}>
          Laporan harian
        </Link>
      </div>
    );

  if (!d.access.canWrite && isEditable(d.snapshot.report))
    return (
      <div className="mx-auto w-full max-w-3xl">
        <Link href={backHref} className={navClass}>
          <ChevronLeft aria-hidden className="size-4" />
          Laporan harian
        </Link>
        <div className="my-2 flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-semibold">
            Laporan {d.snapshot.report.number}
          </h1>
          <ReportStatusBadge status={d.snapshot.report.status} />
        </div>
        <p role="note" className="mb-3 text-sm text-muted-foreground">
          Hanya baca. Laporan ini masih diisi PIC ({d.context.identity.pic}).
        </p>
        <div className="rounded-lg border bg-card px-4 py-1">
          <ReportPreview report={d.snapshot.report} context={d.context} />
        </div>
        {footer}
      </div>
    );

  return (
    <DbReportForm
      key={d.snapshot.revisionId}
      initial={d.snapshot}
      context={d.context}
      previous={d.previous}
      isKeeper={d.access.isKeeper}
      backHref={backHref}
      footer={footer}
      target={{
        projectId: project.id,
        projectCode: project.code,
        date: d.date,
        pic: d.context.identity.pic,
        userId: d.access.userId,
        userName: d.access.userName,
        itemIds: d.itemIds,
      }}
    />
  );
}
