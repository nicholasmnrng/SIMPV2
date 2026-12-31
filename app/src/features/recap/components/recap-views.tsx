import { BackLink } from "@/components/app-shell/back-link";
import {
  ChevronRight,
  CircleCheck,
  FilePen,
  History,
  Hourglass,
  TriangleAlert,
} from "lucide-react";
import Link from "next/link";
import type * as React from "react";
import { Panel } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { DocumentPanel } from "@/features/documents/components/document-panel";
import { ReportTabs } from "@/features/measurement/components/report-tabs";
import { versionLabel } from "@/features/measurement/official";
import {
  OWNER_NOT_STARTED,
  OwnerHeader,
  OwnerNote,
  ownerBase,
} from "@/features/owner/components/owner-views";
import type { OfficialState } from "@/features/owner/official-data";
import { canManageTeam } from "@/features/team/team";
import { Header, stateNotice } from "@/features/rab/components/contract-views";
import { formatWeekRangeLong } from "@/features/schedule/calendar";
import { formatEventTime } from "@/features/team/history";
import {
  formatDateLong,
  formatDateRange,
  formatPercent,
  formatPoints,
} from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  loadMonthRecap,
  loadRecapIndex,
  loadWeekRecap,
  type MonthRecapPage,
  type MonthStatus,
  monthEntries,
  type RecapIndex,
  type Target,
} from "../load";
import type { Recap } from "../recap";
import { IssueForm } from "./issue-form";
import { RecapTable } from "./recap-table";

const linkClass =
  "inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline";
const rowClass =
  "flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2 hover:bg-accent";

const baseOf = (index: RecapIndex) =>
  `${ownerBase(index.official.project)}/laporan`;

async function ProjectHead({ index }: { index: RecapIndex }) {
  const { project, current } = index.official;
  return index.internal ? (
    <Header
      d={{
        project,
        version: current,
        canEdit: false,
        locked: await canManageTeam(project.id),
      }}
      current="laporan"
    />
  ) : (
    <OwnerHeader project={project} current="laporan" />
  );
}

function ListPage({
  index,
  tab,
  children,
}: {
  index: RecapIndex;
  tab: "mingguan" | "bulanan";
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4">
      <ProjectHead index={index} />
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        <ReportTabs base={baseOf(index)} current={tab} />
        {children}
      </div>
    </div>
  );
}

const Empty = ({ children }: { children: string }) => (
  <p role="note" className="text-sm text-muted-foreground">
    {children}
  </p>
);

function notReady(state: Exclude<OfficialState, { kind: "ok" }>) {
  return state.kind === "not-started" ? (
    <OwnerNote project={state.project} current="laporan">
      {OWNER_NOT_STARTED}
    </OwnerNote>
  ) : (
    stateNotice(state.kind)
  );
}

function Alert({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div
      role="note"
      className="flex gap-2 rounded-md border border-warning/40 bg-warning-soft p-3 text-sm"
    >
      <TriangleAlert aria-hidden className="size-5 shrink-0 text-warning" />
      <div>
        <p className="font-semibold">{title}</p>
        {children}
      </div>
    </div>
  );
}

const points = (v: number | null) => (v === null ? "—" : formatPoints(v));
const percent = (v: number | null) => (v === null ? "—" : formatPercent(v));

/** Kumulatif paling menonjol; sebelum, periode ini, target dan deviasi menyusul. */
function Summary({
  recap,
  target,
  closedOn,
  beforeLabel,
  duringLabel,
  official,
  contract,
}: {
  recap: Recap;
  target: Target | null;
  closedOn: string | null;
  beforeLabel: string;
  duringLabel: string;
  official: boolean;
  contract: string;
}) {
  const cells = [
    [beforeLabel, percent(recap.before)],
    [duringLabel, points(recap.during)],
    ["Target", percent(target?.target ?? null)],
    ["Deviasi", points(target?.deviation ?? null)],
  ] as const;
  return (
    <section
      aria-label="Ringkasan rekap"
      className="flex flex-wrap items-end gap-x-8 gap-y-3 rounded-lg border bg-card px-4 py-3"
    >
      <div>
        <p className="text-[13px] text-muted-foreground">
          {official ? "Progres resmi" : "Progres dari minggu disahkan"}
          {closedOn ? ` s.d. ${formatDateLong(closedOn)}` : ""}
        </p>
        <p className="tabular text-2xl font-semibold">
          {percent(recap.cumulative)}
        </p>
      </div>
      <dl className="flex flex-wrap gap-x-8 gap-y-2">
        {cells.map(([label, value]) => (
          <div key={label}>
            <dt className="text-[13px] text-muted-foreground">{label}</dt>
            <dd className="tabular text-[15px] font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="w-full text-[13px] text-muted-foreground">
        Dihitung dengan {contract}.
        {target === null && closedOn
          ? " Target jadwal tersedia per akhir minggu, sehingga tidak ditampilkan karena bulan ini berakhir di tengah minggu."
          : ""}
        {recap.outside
          ? ` ${recap.outside} pekerjaan bervolume tidak ada di kontrak ini dan tidak dihitung.`
          : ""}
      </p>
    </section>
  );
}

function Items({
  recap,
  beforeLabel,
  duringLabel,
}: {
  recap: Recap;
  beforeLabel: string;
  duringLabel: string;
}) {
  const labels = { beforeLabel, duringLabel };
  const done = recap.rows.filter((r) => r.cumulative > 0n);
  const rest = recap.rows.filter((r) => r.cumulative === 0n);
  return (
    <Panel title="Volume per pekerjaan" titleId="judul-volume">
      {done.length ? (
        <RecapTable rows={done} label="Volume per pekerjaan" {...labels} />
      ) : (
        <p className="px-4 py-5 text-sm text-muted-foreground">
          Belum ada volume resmi sampai periode ini.
        </p>
      )}
      {rest.length ? (
        <details className="group border-t">
          <summary className="flex min-h-11 cursor-pointer items-center gap-1 px-4 text-sm font-medium text-primary">
            <ChevronRight aria-hidden className="size-4 group-open:rotate-90" />
            {rest.length} pekerjaan belum bervolume
          </summary>
          <RecapTable
            rows={rest}
            label="Pekerjaan belum bervolume"
            {...labels}
          />
        </details>
      ) : null}
    </Panel>
  );
}

/** Versi yang tersimpan; versi lama tetap dapat dibuka (MG-04). */
function Versions({
  items,
}: {
  items: {
    no: number;
    open: boolean;
    href: string;
    note: string;
    reason: string | null;
  }[];
}) {
  if (items.length < 2) return null;
  return (
    <Panel title="Versi rekap" titleId="judul-versi">
      <ul className="divide-y text-sm">
        {items.map((v) => (
          <li key={v.no} className="px-4 py-2">
            {v.open ? (
              <p className="font-semibold">Versi {v.no} (sedang dibuka)</p>
            ) : (
              <Link href={v.href} className={linkClass}>
                Versi {v.no}
              </Link>
            )}
            {v.reason ? <p>Alasan: {v.reason}</p> : null}
            <p className="tabular text-muted-foreground">{v.note}</p>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Title({
  back,
  backLabel,
  title,
  badge,
  children,
}: {
  back: string;
  backLabel: string;
  title: string;
  badge: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div>
      <BackLink href={back}>{backLabel}</BackLink>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {badge}
      </div>
      <div className="mt-1 text-sm text-muted-foreground">{children}</div>
    </div>
  );
}

const oldBadge = (no: number) => (
  <StatusBadge tone="neutral" icon={History}>
    Versi {no} • Sudah diganti
  </StatusBadge>
);

/** Laporan → Mingguan untuk Owner: minggu yang sudah disahkan. */
export async function OwnerWeekListView({ code }: { code: string }) {
  const state = await loadRecapIndex(code);
  if (state.kind !== "ok") return notReady(state);
  const { data: index } = state;
  const { project, calendar } = index.official;
  const weeks = index.approvals.filter((a) => a.active).toReversed();
  return (
    <ListPage index={index} tab="mingguan">
      {weeks.length ? (
        <Panel title="Rekap mingguan disahkan" titleId="judul-minggu">
          <ul className="divide-y" aria-label="Rekap mingguan disahkan">
            {weeks.map((a) => {
              const w = calendar.weeks[a.week - 1];
              return (
                <li key={a.id}>
                  <Link
                    href={`${baseOf(index)}/mingguan/${a.week}/rekap`}
                    className={rowClass}
                  >
                    <span className="min-w-0">
                      <span className="block text-[15px] font-medium">
                        Minggu {a.week}
                        {w ? ` • ${formatWeekRangeLong(w)}` : ""}
                      </span>
                      <span className="block text-[13px] text-muted-foreground">
                        Disahkan {a.approvedBy ?? "—"}{" "}
                        {formatEventTime(a.approvedAt, project.timezone)}
                        {a.versionNo > 1 ? ` • versi ${a.versionNo}` : ""}
                      </span>
                    </span>
                    <ChevronRight aria-hidden className="size-4" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </Panel>
      ) : (
        <Empty>Belum ada minggu yang disahkan.</Empty>
      )}
    </ListPage>
  );
}

/** Rekap satu minggu dari versi yang disahkan. */
export async function WeekRecapView({
  code,
  weekNo,
  versionNo,
}: {
  code: string;
  weekNo: number;
  versionNo?: number;
}) {
  const state = await loadWeekRecap(code, weekNo, versionNo);
  if (state.kind === "none")
    return (
      <ListPage index={state.index} tab="mingguan">
        <Empty>
          Rekap minggu ini belum tersedia. Rekap tampil setelah minggu disahkan.
        </Empty>
      </ListPage>
    );
  if (state.kind !== "ok") return notReady(state);
  const d = state.data;
  const { index, shown, week } = d;
  const { project } = index.official;
  const base = `${baseOf(index)}/mingguan`;
  const href = `${base}/${weekNo}/rekap`;
  const review = index.internal && index.flagged.includes(weekNo);
  const labels = { beforeLabel: "s.d. minggu lalu", duringLabel: "Minggu ini" };
  return (
    <div className="flex flex-col gap-4">
      <Title
        back={index.internal ? `${base}/${weekNo}` : base}
        backLabel={index.internal ? "Hasil ukur" : "Rekap mingguan"}
        title={`Rekap Minggu ${weekNo} • ${formatWeekRangeLong(week)}`}
        badge={
          !shown.active ? (
            oldBadge(shown.versionNo)
          ) : review ? (
            <StatusBadge tone="warning" icon={TriangleAlert}>
              Perlu Ditinjau
            </StatusBadge>
          ) : (
            <StatusBadge tone="success" icon={CircleCheck}>
              Disahkan
            </StatusBadge>
          )
        }
      >
        {project.name} • Disahkan {shown.approvedBy ?? "—"}{" "}
        {formatEventTime(shown.approvedAt, project.timezone)}
      </Title>
      {d.outdatedBy.length ? (
        <Alert title="Minggu sebelumnya sudah dikoreksi">
          <p>
            Minggu {d.outdatedBy.join(", ")} disahkan ulang setelah rekap ini.
            Angka di sini tetap seperti saat disahkan; dashboard memakai koreksi
            terbaru.
          </p>
        </Alert>
      ) : null}
      <Summary
        recap={d.recap}
        target={d.target}
        closedOn={week.end}
        official
        contract={versionLabel(d.contract)}
        {...labels}
      />
      <Items recap={d.recap} {...labels} />
      {shown.active ? (
        <DocumentPanel code={code} kind="mingguan" period={String(weekNo)} />
      ) : null}
      <Versions
        items={d.versions.map((v) => ({
          no: v.versionNo,
          open: v.id === shown.id,
          href: v.active ? href : `${href}?versi=${v.versionNo}`,
          note: `${v.active ? "Versi aktif" : "Sudah diganti"} • disahkan ${v.approvedBy ?? "—"} ${formatEventTime(v.approvedAt, project.timezone)}`,
          reason: null,
        }))}
      />
    </div>
  );
}

function MonthBadge({ status }: { status: MonthStatus }) {
  switch (status) {
    case "terbit":
      return (
        <StatusBadge tone="success" icon={CircleCheck}>
          Terbit
        </StatusBadge>
      );
    case "perlu-ditinjau":
      return (
        <StatusBadge tone="warning" icon={TriangleAlert}>
          Perlu Ditinjau
        </StatusBadge>
      );
    case "berjalan":
      return <StatusBadge tone="neutral">Bulan berjalan</StatusBadge>;
    case "belum-terbit":
      return (
        <StatusBadge tone="brand" icon={Hourglass}>
          Belum diterbitkan
        </StatusBadge>
      );
  }
}

/** Laporan → Bulanan, bulan terbaru lebih dulu. */
export async function MonthListView({ code }: { code: string }) {
  const state = await loadRecapIndex(code);
  if (state.kind !== "ok") return notReady(state);
  const { data: index } = state;
  const { timezone } = index.official.project;
  const months = monthEntries(index);
  return (
    <ListPage index={index} tab="bulanan">
      {months.length ? (
        <Panel title="Rekap bulanan" titleId="judul-bulanan">
          <ul className="divide-y" aria-label="Rekap bulanan">
            {months.map(({ scope, issued, status }) => {
              const last = issued.at(-1);
              return (
                <li key={scope.no}>
                  <Link
                    href={`${baseOf(index)}/bulanan/${scope.no}`}
                    className={rowClass}
                  >
                    <span className="min-w-0">
                      <span className="block text-[15px] font-medium">
                        Bulan {scope.no} •{" "}
                        {formatDateRange(
                          last?.periodStart ?? scope.start,
                          last?.periodEnd ?? scope.end,
                        )}
                      </span>
                      {last ? (
                        <span className="block text-[13px] text-muted-foreground">
                          Terbit {last.issuedBy ?? "—"}{" "}
                          {formatEventTime(last.issuedAt, timezone)}
                          {last.versionNo > 1
                            ? ` • versi ${last.versionNo}`
                            : ""}
                        </span>
                      ) : null}
                    </span>
                    <MonthBadge status={status} />
                  </Link>
                </li>
              );
            })}
          </ul>
        </Panel>
      ) : (
        <Empty>
          {index.internal
            ? "Masa pelaksanaan belum dimulai."
            : "Belum ada rekap bulanan yang terbit."}
        </Empty>
      )}
    </ListPage>
  );
}

function MonthReview({ d, href }: { d: MonthRecapPage; href: string }) {
  const { index, entry, shown } = d;
  if (!shown || entry.status !== "perlu-ditinjau") return null;
  if (shown !== entry.issued.at(-1)) return null;
  return (
    <Alert title="Perlu Ditinjau">
      <p>
        Hasil ukur atau kontrak berubah setelah rekap ini terbit. Angka di sini
        tetap versi {shown.versionNo} sampai versi pengganti diterbitkan;
        dashboard memakai pengesahan mingguan terbaru.
      </p>
      {index.internal ? (
        <Link href={`${href}?versi=baru`} className={linkClass}>
          Periksa versi pengganti
          <ChevronRight aria-hidden className="size-4" />
        </Link>
      ) : null}
    </Alert>
  );
}

/** Penerbitan: penghalang, atau tombol untuk Team Leader (PG-08). */
function Publish({ d, href }: { d: MonthRecapPage; href: string }) {
  const { index, entry, recap } = d;
  const version = entry.issued.at(-1)?.versionNo ?? 0;
  return (
    <section
      aria-label="Penerbitan rekap"
      className="flex flex-col gap-3 rounded-lg border bg-card px-4 py-3 text-sm"
    >
      {d.previous !== null ? (
        <p>
          Kumulatif berubah dari {formatPercent(d.previous)} (versi {version})
          menjadi {percent(recap.cumulative)}.
        </p>
      ) : null}
      {d.issues.length ? (
        <div>
          <p className="font-semibold">Belum dapat diterbitkan</p>
          <ul className="list-disc pl-5">
            {d.issues.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
          <Link
            href={`${baseOf(index)}/mingguan`}
            className={cn(linkClass, "mt-1")}
          >
            Buka laporan mingguan
            <ChevronRight aria-hidden className="size-4" />
          </Link>
        </div>
      ) : index.canIssue ? (
        <IssueForm
          projectId={index.official.project.id}
          month={entry.scope.no}
          version={version}
          sources={d.sources.map((s) => s.id)}
          href={href}
        />
      ) : (
        <p>Semua minggu sudah disahkan. Menunggu Team Leader menerbitkan.</p>
      )}
    </section>
  );
}

/** Satu bulan: rekap terbit, atau pratinjau dari minggu yang disahkan. */
export async function MonthRecapView({
  code,
  month,
  version,
}: {
  code: string;
  month: number;
  version?: number | "baru";
}) {
  const state = await loadMonthRecap(code, month, version);
  if (state.kind === "none")
    return (
      <ListPage index={state.index} tab="bulanan">
        <Empty>
          {state.index.internal
            ? "Bulan atau versi rekap ini tidak ditemukan."
            : "Rekap bulan ini belum terbit."}
        </Empty>
      </ListPage>
    );
  if (state.kind !== "ok") return notReady(state);
  const d = state.data;
  const { index, entry, shown, period } = d;
  const { project } = index.official;
  const base = baseOf(index);
  const href = `${base}/bulanan/${month}`;
  const latest = entry.issued.at(-1);
  const labels = { beforeLabel: "s.d. bulan lalu", duringLabel: "Bulan ini" };
  return (
    <div className="flex flex-col gap-4">
      <Title
        back={shown === latest || !latest ? `${base}/bulanan` : href}
        backLabel={
          shown === latest || !latest
            ? "Rekap bulanan"
            : "Versi terbit terakhir"
        }
        title={`Rekap Bulan ${month} • ${formatDateRange(period.start, period.end)}`}
        badge={
          !shown ? (
            <StatusBadge tone="info" icon={FilePen}>
              Pratinjau • belum terbit
            </StatusBadge>
          ) : shown === latest ? (
            <MonthBadge status={entry.status} />
          ) : (
            oldBadge(shown.versionNo)
          )
        }
      >
        {project.name}
        {shown
          ? ` • Terbit ${shown.issuedBy ?? "—"} ${formatEventTime(shown.issuedAt, project.timezone)}`
          : ""}
      </Title>
      <MonthReview d={d} href={href} />
      <Summary
        recap={d.recap}
        target={d.target}
        closedOn={d.closedOn}
        official={shown !== null}
        contract={versionLabel(d.contract)}
        {...labels}
      />
      {shown ? null : <Publish d={d} href={href} />}
      <Items recap={d.recap} {...labels} />
      {shown === (latest ?? null) ? (
        <DocumentPanel code={code} kind="bulanan" period={String(month)} />
      ) : null}
      <Panel title="Sumber" titleId="judul-sumber">
        {d.sources.length ? (
          <ul className="flex flex-wrap gap-x-5 px-4 py-1">
            {d.sources.map((s) => (
              <li key={s.id}>
                <Link
                  href={`${base}/mingguan/${s.week}/rekap?versi=${s.versionNo}`}
                  className={linkClass}
                >
                  Minggu {s.week} versi {s.versionNo}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-5 text-sm text-muted-foreground">
            Belum ada minggu yang disahkan sampai bulan ini.
          </p>
        )}
      </Panel>
      <Versions
        items={entry.issued.toReversed().map((r) => ({
          no: r.versionNo,
          open: r === shown,
          href: r === latest ? href : `${href}?versi=${r.versionNo}`,
          note: `${r === latest ? "Terbit terakhir" : "Sudah diganti"} • ${r.issuedBy ?? "—"} ${formatEventTime(r.issuedAt, project.timezone)}`,
          reason: r.reason,
        }))}
      />
    </div>
  );
}
