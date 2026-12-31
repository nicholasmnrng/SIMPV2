import { DEFAULT_THRESHOLDS } from "@/config/dashboard-thresholds";
import {
  basisOfRows,
  planNumber,
  type ProjectProgress,
  totalVolumes,
  type VersionBasis,
  versionLabel,
  versionRecap,
} from "@/features/measurement/official";
import type { Volumes } from "@/features/measurement/progress";
import { daysBetween } from "@/features/progress/calc";
import type { QueueEntry } from "@/features/projects/types";
import {
  parseDecimal,
  percentOf,
  VALUE_DP,
  VOLUME_DP,
} from "@/features/rab/decimal";
import { itemPaths } from "@/features/rab/paths";
import type { VersionInfo } from "@/features/rab/versions";
import {
  type ContractCalendar,
  weekOfDate,
} from "@/features/schedule/calendar";
import { deserializeSchedule } from "@/features/schedule/engine";
import type {
  CurvePoint,
  DashboardModel,
  DelayedItem,
  DocView,
} from "./build-dashboard";

/** Dashboard proyek dari database (UX-02, UX-03, PG-01–PG-06). */
export interface ProjectDashboardInput {
  project: { code: string; name: string };
  identity: {
    location: string;
    contractor: string;
    documentNumber: string;
    /** Rupiah; null = belum ditetapkan. */
    officialValue: number | null;
  };
  calendar: ContractCalendar;
  today: string;
  /** Kontrak dan jadwal yang berlaku hari ini. */
  current: VersionBasis;
  /** Kontrak penutup minggu resmi terakhir; sama dengan `current` bila belum ada. */
  official: VersionBasis;
  /** Kontrak awal; null bila belum pernah berubah. */
  initial: VersionBasis | null;
  versions: readonly VersionInfo[];
  /** Hasil projectProgress; angka KPI tidak dihitung ulang di sini. */
  progress: ProjectProgress;
  approved: ReadonlyMap<number, Volumes>;
  /** Versi kontrak pengesahan setiap minggu resmi. */
  weekContracts: ReadonlyMap<number, string | null>;
  /** Tanggal laporan harian disetujui yang terakhir. */
  lastApprovedDay: string | null;
  queue: QueueEntry[];
  docs: DocView[];
}

/** Posisi akhir hari `date` pada sumbu minggu; akhir minggu n tepat di n. */
export function weekPosition(cal: ContractCalendar, date: string): number {
  if (date < cal.start) return 0;
  const n = weekOfDate(cal, date);
  const week = n === null ? undefined : cal.weeks[n - 1];
  if (n === null || !week) return cal.weeks.length;
  return (
    n -
    1 +
    (daysBetween(week.start, date) + 1) /
      (daysBetween(week.start, week.end) + 1)
  );
}

/** Minggu yang sudah berakhir tetapi belum disahkan. */
export const overdueWeeks = (
  cal: ContractCalendar,
  approved: ReadonlyMap<number, Volumes>,
  today: string,
) => cal.weeks.filter((w) => w.end < today && !approved.has(w.n));

/**
 * Pekerjaan terlambat pada tanggal tutup resmi: target dan realisasi memakai
 * kontrak resmi yang sama (PG-02, PG-06).
 */
export function delayedItems(
  basis: VersionBasis,
  approved: ReadonlyMap<number, Volumes>,
  closedWeek: number,
  threshold: number,
): DelayedItem[] {
  if (closedWeek < 1) return [];
  const { work, value } = basisOfRows(basis.rows);
  const schedule = deserializeSchedule(basis.entries);
  const paths = itemPaths(basis.rows);
  const done = totalVolumes(approved.values());
  const toNumber = (v: bigint) => Number(v) / 10 ** VOLUME_DP;
  return basis.rows
    .flatMap((r): DelayedItem[] => {
      const volume = parseDecimal(r.volume, VOLUME_DP);
      if (r.kind !== "item" || !volume.ok || volume.scaled === 0n) return [];
      let target = 0n;
      for (const [week, c] of schedule.get(r.id) ?? [])
        if (week <= closedWeek && c.kind === "ok") target += c.p;
      const actual = done.get(r.id) ?? 0n;
      const targetPct = planNumber(target);
      const actualPct = percentOf(actual, volume.scaled) ?? 0;
      const itemDeviation = actualPct - targetPct;
      if (target === 0n || itemDeviation > -threshold) return [];
      const contractVolume = toNumber(volume.scaled);
      const targetVolume = (contractVolume * targetPct) / 100;
      const actualVolume = toNumber(actual);
      const weight = percentOf(value.get(r.id) ?? 0n, work) ?? 0;
      return [
        {
          code: paths.get(r.id) ?? r.code,
          description: r.description,
          location: "",
          unit: r.unit,
          decimals: VOLUME_DP,
          contractVolume,
          targetVolume,
          actualVolume,
          gapVolume: actualVolume - targetVolume,
          targetPct,
          actualPct,
          itemDeviation,
          projectImpact: (weight * itemDeviation) / 100,
        },
      ];
    })
    .sort((a, b) => a.projectImpact - b.projectImpact);
}

/** Penjelasan saat angka di satu halaman memakai versi kontrak berbeda (PG-06). */
function basisNotes({
  official,
  current,
  progress,
  weekContracts,
}: ProjectDashboardInput): string[] {
  const notes: string[] = [];
  const label = versionLabel(official.version);
  if (official.version.id !== current.version.id)
    notes.push(
      `Progres resmi, target dan deviasi memakai ${label}. ${progress.basis ? "Progres sementara dan garis" : "Garis"} Rencana memakai ${versionLabel(current.version)}.`,
    );
  const earlier = [...weekContracts]
    .filter(([, id]) => id !== official.version.id)
    .map(([week]) => week)
    .sort((a, b) => a - b);
  if (earlier.length)
    notes.push(
      `Minggu ${earlier.join(", ")} disahkan dengan kontrak sebelumnya dan di Kurva S dihitung ulang dengan ${label}.`,
    );
  return notes;
}

export function buildProjectDashboard(
  input: ProjectDashboardInput,
): DashboardModel {
  const { calendar, today, current, official, initial, approved, progress } =
    input;
  const count = calendar.weeks.length;
  const officialRecap = versionRecap(official, approved, count);
  const currentRecap = versionRecap(current, new Map(), count);
  const initialRecap = initial ? versionRecap(initial, new Map(), count) : null;
  const closedWeek = officialRecap.findLastIndex((w) => w.realCum !== null) + 1;
  const sameBasis = official.version.id === current.version.id;
  const plan = (v: bigint | null | undefined) =>
    v == null ? null : planNumber(v);

  const temporaryDate =
    [progress.closedOn, input.lastApprovedDay]
      .filter((d) => d !== null)
      .sort()
      .at(-1) ?? null;
  const temporary =
    progress.provisional === null || !temporaryDate
      ? null
      : {
          date: temporaryDate,
          weekPos: weekPosition(calendar, temporaryDate),
          progress: progress.provisional,
          // Jadwal hanya memiliki target per akhir minggu; target tengah minggu
          // tidak diperkirakan (PG-06: tanggal dan dasar yang sama).
          target: null,
          deviation: null,
        };

  const curve: CurvePoint[] = [
    {
      x: 0,
      week: null,
      endDate: calendar.start,
      plan: 0,
      initial: initialRecap ? 0 : null,
      planWeekly: null,
      official: closedWeek > 0 ? 0 : null,
      officialWeekly: null,
      temporary: temporary && closedWeek === 0 ? 0 : null,
    },
    ...calendar.weeks.map((w, i): CurvePoint => {
      const real = officialRecap[i];
      return {
        x: w.n,
        week: w.n,
        endDate: w.end,
        plan: plan(currentRecap[i]?.planCum),
        initial: plan(initialRecap?.[i]?.planCum),
        officialTarget:
          sameBasis || real?.realCum == null ? null : plan(real.planCum),
        planWeekly: plan(currentRecap[i]?.plan),
        official: real?.realCum ?? null,
        officialWeekly: real?.real ?? null,
        temporary:
          temporary && w.n === closedWeek ? (real?.realCum ?? null) : null,
      };
    }),
  ];
  if (temporary && temporary.weekPos > closedWeek) {
    const at = curve.find((p) => p.x === temporary.weekPos);
    if (at) at.temporary = temporary.progress;
    else
      curve.push({
        x: temporary.weekPos,
        week: null,
        endDate: temporary.date,
        plan: null,
        planWeekly: null,
        official: null,
        officialWeekly: null,
        temporary: temporary.progress,
      });
    curve.sort((a, b) => a.x - b.x);
  }

  const totalDays = daysBetween(calendar.start, calendar.end) + 1;
  const elapsedDays = Math.min(
    totalDays,
    Math.max(0, daysBetween(calendar.start, today) + 1),
  );
  const late = overdueWeeks(calendar, approved, today);
  const last = calendar.weeks[closedWeek - 1];
  const thresholds = DEFAULT_THRESHOLDS;
  return {
    slug: input.project.code,
    code: input.project.code,
    name: input.project.name,
    location: input.identity.location,
    contractor: input.identity.contractor,
    startDate: calendar.start,
    endDate: calendar.end,
    durationWeeks: count,
    contractValue: Number(basisOfRows(current.rows).work) / 10 ** VALUE_DP,
    contractNumber: input.identity.documentNumber,
    officialValue: input.identity.officialValue,
    referenceDate: today,
    official:
      progress.official === null || !last
        ? null
        : {
            week: last.n,
            date: last.end,
            weekPos: last.n,
            progress: progress.official,
            target: progress.target,
            deviation: progress.deviation,
          },
    temporary,
    basisNotes: basisNotes(input),
    remaining: {
      days: Math.max(0, daysBetween(today, calendar.end)),
      totalDays,
      elapsedDays,
      elapsedPct: (100 * elapsedDays) / totalDays,
      currentWeek:
        today < calendar.start ? 0 : (weekOfDate(calendar, today) ?? count),
    },
    curve,
    todayX:
      today < calendar.start || today > calendar.end
        ? null
        : weekPosition(calendar, today),
    contractChanges: input.versions
      .filter((v) => v.versionNo > 1 && v.effectiveDate <= today)
      .map((v) => ({
        // Awal hari berlakunya = akhir hari sebelumnya.
        x: weekPosition(calendar, previousDay(v.effectiveDate)),
        label: `Kontrak v${v.versionNo}`,
      })),
    closedX: closedWeek || null,
    delayed: delayedItems(
      official,
      approved,
      closedWeek,
      thresholds.itemDelayPoints,
    ),
    delayedBasis: "resmi",
    delayedBasisDate: last?.end ?? today,
    officialLag: late.length
      ? {
          weeksBehind: late.length,
          pending: late.map((w) => `M-${String(w.n).padStart(2, "0")}`),
        }
      : null,
    thresholds,
    queue: input.queue,
    docs: input.docs,
  };
}

const previousDay = (iso: string) =>
  new Date(Date.parse(iso) - 86_400_000).toISOString().slice(0, 10);

export interface ReportedIssue {
  date: string;
  problem: string;
  location: string;
  impact: string;
  status: string | null;
}

/**
 * LH-08 • Masalah terbuka dari laporan yang disetujui. Masalah yang dicatat lagi
 * dengan uraian dan lokasi sama mengikuti status pada tanggal terakhir.
 */
export function openIssues(issues: readonly ReportedIssue[]): ReportedIssue[] {
  const key = (i: ReportedIssue) =>
    `${i.problem}\n${i.location}`
      .trim()
      .toLowerCase()
      .replace(/[ \t]+/g, " ");
  const latest = new Map<string, ReportedIssue>();
  for (const i of [...issues].sort((a, b) => a.date.localeCompare(b.date)))
    latest.set(key(i), i);
  return [...latest.values()]
    .filter((i) => i.status === "terbuka")
    .sort((a, b) => b.date.localeCompare(a.date));
}
