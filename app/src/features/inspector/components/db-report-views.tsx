import {
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  History,
  Hourglass,
} from "lucide-react";
import Link from "next/link";
import { DocumentPanel } from "@/features/documents/components/document-panel";
import { Header, stateNotice } from "@/features/rab/components/contract-views";
import {
  loadReportMonth,
  loadReportPage,
  type ReportHistoryRow,
  type ReportPage,
  type ReportTask,
} from "@/features/reports/daily";
import {
  type ReportVersion,
  versionName,
  versionState,
} from "@/features/reports/versions";
import {
  OwnerDayView,
  OwnerReportsView,
} from "@/features/owner/components/owner-views";
import { ReportTabs } from "@/features/measurement/components/report-tabs";
import { isEditable } from "@/features/reports/workflow";
import { formatEventTime } from "@/features/team/history";
import { formatDateWeekday, parseIsoDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { DbReportForm } from "./db-report-form";
import { OpenReportForm } from "./open-report-form";
import {
  CancelRevisionButton,
  EngineerNoteForm,
  OpenRevisionButton,
  ReviewActions,
} from "./report-decisions";
import { ReportPreview } from "./report-preview";
import { ReportStatusBadge } from "./report-status";

const monthLabel = (month: string) =>
  new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric" }).format(
    parseIsoDate(`${month}-01`),
  );

const navClass =
  "inline-flex min-h-11 items-center gap-1 px-2 text-sm font-medium text-primary underline-offset-4 hover:underline";

const TASK_LABEL: Record<ReportTask["kind"], string> = {
  "perlu-revisi": "Perlu revisi",
  "menunggu-persetujuan": "Menunggu persetujuan",
  draf: "Draf belum dikirim",
  "belum-diisi": "Belum diisi",
};
const TASKS_SHOWN = 5;

function TaskList({ tasks, base }: { tasks: ReportTask[]; base: string }) {
  return (
    <ul className="divide-y">
      {tasks.map((t) => (
        <li key={t.date}>
          <Link
            href={`${base}/${t.date}`}
            className="flex min-h-11 flex-col justify-center px-4 py-2 text-sm hover:bg-accent"
          >
            <span>
              <span className="font-medium">{TASK_LABEL[t.kind]}</span> •{" "}
              {formatDateWeekday(t.date)}
            </span>
            {t.reason ? (
              <span className="text-muted-foreground">{t.reason}</span>
            ) : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** LH-12: antrean pengguna ini; tiap baris membuka laporannya. */
export function Tasks({ tasks, base }: { tasks: ReportTask[]; base: string }) {
  if (!tasks.length) return null;
  const rest = tasks.slice(TASKS_SHOWN);
  return (
    <section
      aria-labelledby="judul-tindak-lanjut"
      className="rounded-lg border bg-card"
    >
      <h2
        id="judul-tindak-lanjut"
        className="border-b px-4 py-3 text-base font-semibold"
      >
        Perlu ditindaklanjuti ({tasks.length})
      </h2>
      <TaskList tasks={tasks.slice(0, TASKS_SHOWN)} base={base} />
      {rest.length ? (
        <details className="border-t">
          <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-medium text-primary">
            Tampilkan {rest.length} lainnya
          </summary>
          <TaskList tasks={rest} base={base} />
        </details>
      ) : null}
    </section>
  );
}

/** Daftar laporan harian satu bulan dan tombol Laporan Hari Ini (LH-01). */
export async function ReportMonthView({
  code,
  month,
}: {
  code: string;
  month: string | undefined;
}) {
  const state = await loadReportMonth(code, month);
  // RLS menutup kontrak bagi Owner; Owner membaca laporan yang disetujui.
  if (state.kind === "forbidden") return <OwnerReportsView code={code} />;
  if (state.kind !== "ok") return stateNotice(state.kind);
  const d = state.data;
  const { project } = d.contract;
  const base = `/akun/proyek/${encodeURIComponent(project.code)}/laporan`;
  return (
    <div className="flex flex-col gap-4">
      <Header d={d.contract} current="laporan" />
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        <ReportTabs base={base} current="harian" />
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
        <Tasks tasks={d.tasks} base={base} />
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
                <li key={day.date} className="flex items-center">
                  <Link
                    href={`${base}/${day.date}`}
                    className="flex min-h-12 min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2 hover:bg-accent"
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
                      {day.revisionLabel ? (
                        <span className="block text-[13px] font-medium text-brand">
                          {day.revisionLabel}
                        </span>
                      ) : null}
                    </span>
                    {day.optional ? (
                      <span className="text-[13px] text-muted-foreground">
                        Opsional
                      </span>
                    ) : (
                      <ReportStatusBadge status={day.status} />
                    )}
                  </Link>
                  {day.hasVersions ? (
                    <Link
                      href={`${base}/${day.date}#versi`}
                      className={navClass}
                      aria-label={`Riwayat ${formatDateWeekday(day.date)}`}
                    >
                      Riwayat
                    </Link>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </div>
  );
}

function Events({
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
            {r.text}
            {r.reason ? `: ${r.reason}` : ""}{" "}
            <span className="tabular text-muted-foreground">
              • {formatEventTime(r.occurredAt, timezone)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Versions({
  versions,
  openId,
  href,
  timezone,
}: {
  versions: readonly ReportVersion[];
  openId: string;
  href: string;
  timezone: string;
}) {
  if (versions.length < 2) return null;
  return (
    <section
      id="versi"
      aria-labelledby="judul-versi"
      className="mt-4 scroll-mt-20 rounded-lg border bg-card px-4 py-3"
    >
      <h2 id="judul-versi" className="text-sm font-semibold">
        Versi laporan
      </h2>
      <ul className="mt-1 divide-y text-sm">
        {versions.map((v) => (
          <li key={v.id} className="py-2">
            <p>
              {v.id === openId ? (
                <span className="font-semibold">
                  {versionName(v.no)} (sedang dibuka)
                </span>
              ) : (
                <Link
                  href={`${href}?versi=${v.no}`}
                  className="font-semibold text-primary underline-offset-4 hover:underline"
                >
                  {versionName(v.no)}
                </Link>
              )}{" "}
              • {versionState(v)}
            </p>
            {v.reason ? <p>Alasan revisi: {v.reason}</p> : null}
            {v.closedAs === "dibatalkan" ? (
              <p>Alasan pembatalan: {v.closedReason}</p>
            ) : null}
            <p className="tabular text-muted-foreground">
              {[
                v.submittedAt &&
                  `Dikirim ${v.submittedBy ?? "—"} ${formatEventTime(v.submittedAt, timezone)}`,
                v.decidedAt &&
                  `Diputuskan ${v.decidedBy ?? "—"} ${formatEventTime(v.decidedAt, timezone)}`,
              ]
                .filter(Boolean)
                .join(" • ")}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Notes({ d }: { d: ReportPage }) {
  const s = d.snapshot;
  if (!s) return null;
  const canAdd =
    d.access.isEngineer &&
    !d.viewingOld &&
    s.report.status === "menunggu-persetujuan";
  if (!s.notes.length && !canAdd) return null;
  return (
    <section
      aria-labelledby="judul-catatan-engineer"
      className="mt-4 rounded-lg border bg-card px-4 py-3"
    >
      <h2 id="judul-catatan-engineer" className="text-sm font-semibold">
        Catatan Engineer
      </h2>
      <ul className="mt-1 flex flex-col gap-2 text-sm">
        {s.notes.map((n) => (
          <li key={n.id}>
            <p className="whitespace-pre-line">{n.body}</p>
            <p className="tabular text-muted-foreground">
              {n.author} • {formatEventTime(n.at, d.contract.project.timezone)}
            </p>
          </li>
        ))}
      </ul>
      {canAdd ? (
        <EngineerNoteForm revisionId={s.revisionId} noteId={d.noteId} />
      ) : null}
    </section>
  );
}

/** Pelaksana dan pengesah dicatat terpisah; pengesahan sendiri ditandai (K1). */
function StatusBanner({
  d,
  version,
}: {
  d: ReportPage;
  version: ReportVersion;
}) {
  const time = (iso: string) =>
    formatEventTime(iso, d.contract.project.timezone);
  const waiting =
    version.status === "menunggu-persetujuan" && version.closedAs === null;
  const approved = version.status === "disetujui";
  return (
    <div
      role="status"
      className={cn(
        "mb-4 flex gap-2 rounded-md border p-3 text-sm",
        approved && version.inUse
          ? "border-success/30 bg-success-soft"
          : waiting
            ? "border-brand/30 bg-brand-soft"
            : "bg-muted",
      )}
    >
      {approved ? (
        <CircleCheck aria-hidden className="size-5 shrink-0 text-success" />
      ) : waiting ? (
        <Hourglass aria-hidden className="size-5 shrink-0 text-brand" />
      ) : (
        <History aria-hidden className="size-5 shrink-0" />
      )}
      <div>
        {d.viewingOld ? (
          <p className="font-semibold">
            {versionName(version.no)} • {versionState(version)}
          </p>
        ) : null}
        {version.submittedAt ? (
          <p>
            Dikirim {version.submittedBy ?? "—"} {time(version.submittedAt)}.
            {waiting ? " Menunggu persetujuan Team Leader." : ""}
          </p>
        ) : (
          <p>
            {version.closedAs
              ? "Versi ini belum pernah dikirim."
              : `Masih diisi PIC (${d.context.identity.pic}).`}
          </p>
        )}
        {approved && version.decidedAt ? (
          <p>
            Disetujui {version.decidedBy ?? "—"} {time(version.decidedAt)}.
          </p>
        ) : null}
        {version.selfApprovalReason ? (
          <p className="mt-1 font-medium text-warning">
            Pengesah juga pelaksana laporan ini. Alasan:{" "}
            {version.selfApprovalReason}
          </p>
        ) : null}
        {version.closedReason ? (
          <p>
            {version.closedAs === "dibatalkan"
              ? "Alasan pembatalan"
              : "Alasan revisi"}
            : {version.closedReason}
          </p>
        ) : version.reason ? (
          <p>Alasan revisi: {version.reason}</p>
        ) : null}
      </div>
    </div>
  );
}

/** Formulir, pemeriksaan atau tampilan baca laporan satu tanggal. */
export async function ReportDayView({
  code,
  date,
  versionNo,
}: {
  code: string;
  date: string;
  versionNo?: number;
}) {
  const state = await loadReportPage(code, date, versionNo);
  if (state.kind === "forbidden")
    return <OwnerDayView code={code} date={date} />;
  if (state.kind !== "ok") return stateNotice(state.kind);
  const d = state.data;
  const { project } = d.contract;
  const backHref = `/akun/proyek/${encodeURIComponent(project.code)}/laporan`;
  const dayHref = `${backHref}/${d.date}`;
  const s = d.snapshot;

  if (!s)
    return (
      <div className="mx-auto flex w-full max-w-md flex-col items-center gap-3 py-12 text-center">
        <h1 className="text-lg font-semibold">
          {versionNo === undefined
            ? `Laporan ${formatDateWeekday(d.date)} belum dibuat`
            : "Versi laporan ini tidak ditemukan"}
        </h1>
        {versionNo !== undefined ? null : d.reportable && d.access.canWrite ? (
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

  const { report } = s;
  const version = s.versions.find((v) => v.id === s.revisionId);
  const inUse = s.versions.find((v) => v.inUse);
  const footer = (
    <>
      <Notes d={d} />
      <Versions
        versions={s.versions}
        openId={s.revisionId}
        href={dayHref}
        timezone={project.timezone}
      />
      <Events rows={d.history} timezone={project.timezone} />
    </>
  );

  if (version && (d.viewingOld || !d.access.canWrite || !isEditable(report)))
    return (
      <div className="mx-auto w-full max-w-3xl">
        <Link
          href={d.viewingOld ? dayHref : backHref}
          className={cn(navClass, "-ml-2")}
        >
          <ChevronLeft aria-hidden className="size-4" />
          {d.viewingOld ? "Versi terbaru" : "Laporan harian"}
        </Link>
        <div className="mb-4 flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">
              Laporan {report.number}
            </h1>
            {d.viewingOld ? null : <ReportStatusBadge status={report.status} />}
            {version.no > 0 ? (
              <span className="text-sm font-medium text-brand">
                {versionName(version.no)}
              </span>
            ) : null}
          </div>
          <p className="text-sm text-muted-foreground">
            {formatDateWeekday(report.date)} • {project.name} •{" "}
            {d.contract.version.label} (versi {d.contract.version.versionNo})
          </p>
        </div>
        <StatusBanner d={d} version={version} />
        <div className="rounded-lg border bg-card px-4 py-1">
          <ReportPreview report={report} context={d.context} />
        </div>
        {d.viewingOld && !version.inUse ? null : (
          <DocumentPanel
            code={code}
            kind="harian"
            period={d.date}
            versionNo={version.no}
          />
        )}
        {footer}
        {!d.access.isTeamLeader || d.viewingOld ? null : report.status ===
          "menunggu-persetujuan" ? (
          <ReviewActions
            key={s.revisionId}
            revisionId={s.revisionId}
            number={report.number}
            own={d.ownReport}
          />
        ) : report.status === "disetujui" ? (
          <OpenRevisionButton reportId={s.reportId} number={report.number} />
        ) : null}
      </div>
    );

  return (
    <DbReportForm
      key={s.revisionId}
      initial={s}
      context={d.context}
      previous={d.previous}
      isKeeper={d.access.isKeeper}
      backHref={backHref}
      revisionNotice={
        inUse && version ? (
          <div
            role="note"
            className="mb-4 rounded-md border border-brand/30 bg-brand-soft p-3 text-sm"
          >
            <p className="font-semibold">
              {versionName(version.no)} atas laporan yang sudah disetujui
            </p>
            {report.status === "draf" ? <p>Alasan: {version.reason}</p> : null}
            <p>
              <Link
                href={`${dayHref}?versi=${inUse.no}`}
                className="font-medium text-primary underline underline-offset-4"
              >
                {versionName(inUse.no)}
              </Link>{" "}
              tetap dipakai sampai revisi ini disetujui.
            </p>
            {d.access.isTeamLeader ? (
              <CancelRevisionButton revisionId={s.revisionId} />
            ) : null}
          </div>
        ) : null
      }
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
