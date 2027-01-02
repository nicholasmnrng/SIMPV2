import { BackLink } from "@/components/app-shell/back-link";
import {
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  FilePen,
  History,
  Hourglass,
  TriangleAlert,
} from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { ReportStatusBadge } from "@/features/inspector/components/report-status";
import { Header, stateNotice } from "@/features/rab/components/contract-views";
import type { ContractData } from "@/features/rab/contract";
import { formatWeekRangeLong } from "@/features/schedule/calendar";
import { formatEventTime } from "@/features/team/history";
import {
  formatDateLong,
  formatDateShort,
  formatDateWeekday,
  formatPercent,
  formatPoints,
} from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  OwnerWeekListView,
  WeekRecapView,
} from "@/features/recap/components/recap-views";
import {
  loadOverview,
  loadWeek,
  type WeekPage,
  type WeekRecord,
  type WeekVersion,
} from "../measurement";
import { type ProjectProgress, versionLabel } from "../official";
import { MeasurementWorkspace } from "./measurement-workspace";
import { ReportTabs } from "./report-tabs";

const linkClass =
  "inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline";
const reportBase = (d: ContractData) =>
  `/akun/proyek/${encodeURIComponent(d.project.code)}/laporan`;

const NOT_STARTED = "Laporan mingguan dimulai setelah proyek diaktifkan.";

function WeeklyNote({
  contract,
  children,
}: {
  contract: ContractData;
  children: string;
}) {
  return (
    <div className="flex flex-col gap-4">
      <Header d={contract} current="laporan" />
      <ReportTabs base={reportBase(contract)} current="mingguan" />
      <p role="note" className="text-sm text-muted-foreground">
        {children}
      </p>
    </div>
  );
}

/** Progres resmi paling menonjol; angka lain sebagai pembanding (PG-04–PG-06). */
function Progress({ p }: { p: ProjectProgress }) {
  const rest: [string, string][] = [
    ...(p.official !== null
      ? ([
          ["Target", p.target === null ? "—" : formatPercent(p.target)],
          ["Deviasi", p.deviation === null ? "—" : formatPoints(p.deviation)],
        ] as [string, string][])
      : []),
    [
      "Progres sementara",
      p.provisional === null ? "—" : formatPercent(p.provisional),
    ],
  ];
  return (
    <section
      aria-label="Progres proyek"
      className="flex flex-wrap items-end gap-x-8 gap-y-3 rounded-lg border bg-card px-4 py-3"
    >
      {p.official === null || !p.closedOn ? (
        <p className="text-base font-semibold">Belum ada progres resmi</p>
      ) : (
        <div>
          <p className="text-[13px] text-muted-foreground">
            Progres resmi per {formatDateLong(p.closedOn)}
          </p>
          <p className="tabular text-2xl font-semibold">
            {formatPercent(p.official)}
          </p>
        </div>
      )}
      <dl className="flex flex-wrap gap-x-8 gap-y-2">
        {rest.map(([label, value]) => (
          <div key={label}>
            <dt className="text-[13px] text-muted-foreground">{label}</dt>
            <dd className="tabular text-[15px] font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      {p.basis ? (
        <p className="w-full text-[13px] text-muted-foreground">
          Resmi, target dan deviasi memakai {p.basis.official}. Progres
          sementara memakai {p.basis.provisional}.
        </p>
      ) : null}
    </section>
  );
}

const needsReview = (r: WeekRecord | null | undefined) =>
  Boolean(r && (r.sourceChanged || r.changedBy !== null));

function WeekStatus({
  record,
  ended,
}: {
  record: WeekRecord | null | undefined;
  ended: boolean;
}) {
  if (needsReview(record))
    return (
      <StatusBadge tone="warning" icon={TriangleAlert}>
        Perlu Ditinjau
      </StatusBadge>
    );
  if (record?.approvedAt)
    return (
      <StatusBadge tone="success" icon={CircleCheck}>
        Disahkan
      </StatusBadge>
    );
  if (!ended) return <StatusBadge tone="neutral">Minggu berjalan</StatusBadge>;
  return record?.hasDraft ? (
    <StatusBadge tone="info" icon={FilePen}>
      Draf
    </StatusBadge>
  ) : (
    <StatusBadge tone="brand" icon={Hourglass}>
      Belum disahkan
    </StatusBadge>
  );
}

function reviewReason(r: WeekRecord): string {
  return [
    r.sourceChanged ? "Laporan harian dikoreksi setelah minggu disahkan." : "",
    r.changedBy !== null
      ? `Minggu ${r.changedBy} disahkan ulang, sehingga volume kumulatifnya berubah.`
      : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/** Laporan → Mingguan: progres resmi, lalu minggu terbaru lebih dulu. */
export async function WeekListView({ code }: { code: string }) {
  const state = await loadOverview(code);
  // RLS menutup hasil ukur bagi Owner; Owner membaca rekap yang disahkan.
  if (state.kind === "forbidden") return <OwnerWeekListView code={code} />;
  if (state.kind === "not-started")
    return <WeeklyNote contract={state.contract}>{NOT_STARTED}</WeeklyNote>;
  if (state.kind !== "ok") return stateNotice(state.kind);
  const d = state.data;
  const base = reportBase(d.contract);
  const started = d.calendar.weeks.filter((w) => w.start <= d.today);
  const next = started.find((w) => !d.summary.weeks.get(w.n)?.approvedAt);
  const nextReady = d.isTeamLeader && next && next.end <= d.today;
  return (
    <div className="flex flex-col gap-4">
      <Header d={d.contract} current="laporan" />
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        <ReportTabs base={base} current="mingguan" />
        <Progress p={d.progress} />
        {nextReady ? (
          <Link
            href={`${base}/mingguan/${next.n}`}
            className={cn(
              buttonVariants({ size: "lg" }),
              "h-11 self-stretch sm:self-start",
            )}
          >
            Periksa Minggu {next.n}
          </Link>
        ) : null}
        {started.length ? (
          <section
            aria-labelledby="judul-minggu"
            className="rounded-lg border bg-card"
          >
            <h2
              id="judul-minggu"
              className="border-b px-4 py-3 text-base font-semibold"
            >
              Laporan mingguan
            </h2>
            <ul className="divide-y" aria-label="Laporan mingguan">
              {started.toReversed().map((w) => {
                const r = d.summary.weeks.get(w.n);
                return (
                  <li key={w.n}>
                    <Link
                      href={`${base}/mingguan/${w.n}`}
                      className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2 hover:bg-accent"
                    >
                      <span className="min-w-0">
                        <span className="block text-[15px] font-medium">
                          Minggu {w.n} • {formatWeekRangeLong(w)}
                        </span>
                        {r?.approvedAt ? (
                          <span className="block text-[13px] text-muted-foreground">
                            Disahkan {r.approvedBy ?? "—"}{" "}
                            {formatEventTime(
                              r.approvedAt,
                              d.contract.project.timezone,
                            )}
                            {(r.versionNo ?? 1) > 1
                              ? ` • versi ${r.versionNo}`
                              : ""}
                          </span>
                        ) : null}
                        {r && needsReview(r) ? (
                          <span className="block text-[13px]">
                            {reviewReason(r)}
                          </span>
                        ) : null}
                        {r?.approvedAt && r.hasDraft ? (
                          <span className="block text-[13px] font-medium text-brand">
                            Koreksi belum disahkan
                          </span>
                        ) : null}
                      </span>
                      <WeekStatus record={r} ended={w.end <= d.today} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : (
          <p role="note" className="text-sm text-muted-foreground">
            Masa pelaksanaan belum dimulai.
          </p>
        )}
      </div>
    </div>
  );
}

function Days({ d, base }: { d: WeekPage; base: string }) {
  const required = d.days.filter((x) => x.required);
  const done = required.filter((x) => x.approved).length;
  return (
    <section
      aria-labelledby="judul-harian"
      className="rounded-lg border bg-card px-4 py-3"
    >
      <h2 id="judul-harian" className="text-sm font-semibold">
        Laporan harian{" "}
        <span className="font-normal text-muted-foreground">
          • {done} dari {required.length} hari wajib disetujui
        </span>
      </h2>
      <ul className="mt-1 grid sm:grid-cols-2 sm:gap-x-6 md:grid-cols-3 xl:grid-cols-4">
        {d.days.map((day) => (
          <li key={day.date}>
            <Link
              href={`${base}/${day.date}`}
              className="flex min-h-11 flex-wrap items-center justify-between gap-x-2 gap-y-1 py-1 text-sm hover:underline"
            >
              <span>
                <span className="sr-only">Laporan </span>
                {formatDateWeekday(day.date).split(",")[0]},{" "}
                {formatDateShort(day.date)}
              </span>
              {!day.required && day.status === "belum-dibuat" ? (
                <span className="text-[13px] text-muted-foreground">
                  Opsional
                </span>
              ) : (
                <ReportStatusBadge status={day.status} />
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

const versionState = (v: WeekVersion) =>
  v.inUse ? "Versi aktif" : v.isDraft ? "Draf" : "Sudah diganti";

function Versions({
  versions,
  openId,
  href,
  timezone,
}: {
  versions: readonly WeekVersion[];
  openId: string | undefined;
  href: string;
  timezone: string;
}) {
  if (versions.length < 2) return null;
  return (
    <section
      aria-labelledby="judul-versi"
      className="rounded-lg border bg-card px-4 py-3"
    >
      <h2 id="judul-versi" className="text-sm font-semibold">
        Versi hasil ukur
      </h2>
      <ul className="mt-1 divide-y text-sm">
        {versions.map((v) => (
          <li key={v.id} className="py-2">
            <p>
              {v.id === openId ? (
                <span className="font-semibold">
                  Versi {v.versionNo} (sedang dibuka)
                </span>
              ) : (
                <Link
                  href={`${href}?versi=${v.versionNo}`}
                  className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline"
                >
                  Versi {v.versionNo}
                </Link>
              )}{" "}
              • {versionState(v)}
            </p>
            {v.reason ? <p>Alasan koreksi: {v.reason}</p> : null}
            {v.approvedAt ? (
              <p className="tabular text-muted-foreground">
                Disahkan {v.approvedBy ?? "—"}{" "}
                {formatEventTime(v.approvedAt, timezone)}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Alert({ title, children }: { title: string; children: string }) {
  return (
    <div
      role="note"
      className="flex gap-2 rounded-md border border-warning/40 bg-warning-soft p-3 text-sm"
    >
      <TriangleAlert aria-hidden className="size-5 shrink-0 text-warning" />
      <div>
        <p className="font-semibold">{title}</p>
        <p>{children}</p>
      </div>
    </div>
  );
}

/** Satu minggu: kelengkapan harian, hasil ukur, pengesahan dan koreksi. */
export async function WeekView({
  code,
  weekNo,
  versionNo,
}: {
  code: string;
  weekNo: number;
  versionNo?: number;
}) {
  const state = await loadWeek(code, weekNo, versionNo);
  if (state.kind === "forbidden")
    return <WeekRecapView code={code} weekNo={weekNo} versionNo={versionNo} />;
  if (state.kind === "not-started")
    return <WeeklyNote contract={state.contract}>{NOT_STARTED}</WeeklyNote>;
  if (state.kind === "no-week")
    return (
      <WeeklyNote contract={state.contract}>
        Minggu atau versi hasil ukur ini tidak ditemukan.
      </WeeklyNote>
    );
  if (state.kind !== "ok") return stateNotice(state.kind);
  const d = state.data;
  const { contract, calendar, summary, today, isTeamLeader } = d.overview;
  const { timezone } = contract.project;
  const base = reportBase(contract);
  const href = `${base}/mingguan/${weekNo}`;
  const { shown } = d;
  const latest = d.versions[0] ?? null;
  const viewingOld = shown !== null && shown.id !== latest?.id;
  const correcting = shown?.isDraft === true && shown.versionNo > 1;
  const months = d.months.map((m) => ({
    no: m.no,
    label: `Bulan ${m.no} (${formatDateShort(m.start)}–${formatDateShort(m.end)})`,
  }));
  const closing = d.contracts.at(-1);
  const contracts = d.contracts.map((c, i) => ({
    id: c.id,
    label: `${c.label} (${i === 0 ? "sebelum" : "mulai"} ${formatDateShort((i === 0 ? d.contracts[1] : c)?.effectiveDate ?? c.effectiveDate)})`,
  }));
  const active = summary.weeks.get(weekNo);
  const started = d.week.start <= today;
  const affected = d.laterWeeks.length
    ? ` Volume kumulatif Minggu ${d.laterWeeks.join(", ")} ikut berubah dan ditandai Perlu Ditinjau setelah koreksi disahkan.`
    : "";
  const neighbour = (n: number, label: string, back: boolean) =>
    calendar.weeks[n - 1] && (calendar.weeks[n - 1]?.start ?? "") <= today ? (
      <Link href={`${base}/mingguan/${n}`} className={linkClass}>
        {back ? <ChevronLeft aria-hidden className="size-4" /> : null}
        {label} {n}
        {back ? null : <ChevronRight aria-hidden className="size-4" />}
      </Link>
    ) : null;
  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-x-4">
          <BackLink href={viewingOld ? href : `${base}/mingguan`}>
            {viewingOld ? "Versi terbaru" : "Laporan mingguan"}
          </BackLink>
          <nav aria-label="Pindah minggu" className="flex gap-4">
            {neighbour(weekNo - 1, "Minggu", true)}
            {neighbour(weekNo + 1, "Minggu", false)}
          </nav>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-semibold tracking-tight">
            Minggu {weekNo} • {formatWeekRangeLong(d.week)}
          </h1>
          {viewingOld && shown ? (
            <StatusBadge tone="neutral" icon={History}>
              Versi {shown.versionNo} • {versionState(shown)}
            </StatusBadge>
          ) : (
            <WeekStatus record={active} ended={d.week.end <= today} />
          )}
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {contract.project.name} •{" "}
          {d.contracts.map(versionLabel).join(" lalu ")} •{" "}
          {months.map((m) => m.label).join(" dan ")}
        </p>
        {shown?.approvedAt ? (
          <p role="status" className="mt-1 text-sm">
            Disahkan {shown.approvedBy ?? "—"}{" "}
            {formatEventTime(shown.approvedAt, timezone)}. Hasil ukur diisi{" "}
            {shown.measuredBy ?? "—"}.{" "}
            {shown.selfReason
              ? `Diisi dan disahkan orang yang sama: ${shown.selfReason}. `
              : null}
            <Link
              href={`${href}/rekap${shown.inUse ? "" : `?versi=${shown.versionNo}`}`}
              className="font-medium text-primary underline underline-offset-4 pointer-coarse:py-3.5"
            >
              Buka rekap minggu
            </Link>
          </p>
        ) : null}
      </div>

      {active && needsReview(active) && !viewingOld ? (
        <Alert title="Perlu Ditinjau">
          {`${reviewReason(active)} Angka resmi tetap memakai versi aktif sampai koreksi disahkan. Rekap yang terdampak: ${months.map((m) => m.label).join(" dan ")}.${affected}`}
        </Alert>
      ) : correcting ? (
        <Alert title="Koreksi belum disahkan">
          {`Angka resmi tetap memakai versi aktif. Rekap yang terdampak: ${months.map((m) => m.label).join(" dan ")}.${affected}`}
        </Alert>
      ) : null}

      <Days d={d} base={base} />
      {d.blockers.length && !active?.approvedAt ? (
        <p role="note" className="text-sm">
          <span className="font-semibold">Belum dapat disahkan.</span>{" "}
          {d.blockers.join(" ")}
        </p>
      ) : null}
      {months.length > 1 ? (
        <p role="note" className="text-sm text-muted-foreground">
          Minggu ini melintasi dua bulan kontrak. Bagi Hasil Ukur setiap
          pekerjaan ke kedua bulan; jumlahnya harus tepat sama.
        </p>
      ) : null}

      {closing && d.contracts.length > 1 ? (
        <p role="note" className="text-sm text-muted-foreground">
          {closing.label} berlaku mulai {formatDateLong(closing.effectiveDate)},
          di tengah minggu ini. Bagi Hasil Ukur ke kontrak sebelum dan sesudah
          tanggal itu; isi 0 bila tidak ada. Ringkasan akhir memakai volume{" "}
          {closing.label}.
        </p>
      ) : null}

      {started ? (
        <MeasurementWorkspace
          key={`${weekNo}-${versionNo ?? "kini"}-${active?.versionNo ?? 0}`}
          projectId={contract.project.id}
          weekNo={weekNo}
          months={months}
          contracts={contracts}
          items={d.items}
          shown={shown}
          stored={d.stored}
          active={active?.volumes ?? new Map()}
          evidence={d.evidence}
          canEdit={isTeamLeader && !viewingOld}
          outdated={viewingOld}
          blockers={d.blockers}
        />
      ) : null}

      <Versions
        versions={d.versions}
        openId={shown?.id}
        href={href}
        timezone={timezone}
      />
    </div>
  );
}
