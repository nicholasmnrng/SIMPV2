import {
  addDays,
  daysBetween,
  deviation,
  itemValue,
  itemWeights,
  linearScheduleFraction,
  physicalPercent,
  projectProgress,
  roundTo,
  weekPositionAtEndOf,
  weekRange,
} from "@/features/progress/calc";
import {
  DEFAULT_THRESHOLDS,
  type DashboardThresholds,
} from "@/config/dashboard-thresholds";
import type {
  DocEntry,
  QueueEntry,
  SimItem,
  SimProject,
} from "@/features/projects/types";

export interface ProgressSnapshot {
  date: string;
  weekPos: number;
  progress: number;
  target: number;
  deviation: number;
}

/** Angka pada satu tanggal; target null = belum ada target pada tanggal itu. */
export interface DashboardSnapshot extends Omit<
  ProgressSnapshot,
  "target" | "deviation"
> {
  target: number | null;
  deviation: number | null;
}

export interface CurvePoint {
  /** Posisi minggu (0 = awal kontrak). */
  x: number;
  week: number | null;
  endDate: string;
  /** null = titik di tengah minggu tanpa target jadwal. */
  plan: number | null;
  /** Jadwal awal, hanya bila jadwal sudah direvisi. */
  initial?: number | null;
  /** Target pada dasar kontrak resmi bila berbeda dari jadwal aktif (PG-06). */
  officialTarget?: number | null;
  planWeekly: number | null;
  official: number | null;
  officialWeekly: number | null;
  temporary: number | null;
}

export interface DelayedItem {
  code: string;
  description: string;
  location: string;
  unit: string;
  decimals: number;
  contractVolume: number;
  targetVolume: number;
  actualVolume: number;
  gapVolume: number;
  targetPct: number;
  actualPct: number;
  itemDeviation: number;
  projectImpact: number;
}

export interface DocView extends DocEntry {
  /** Foto asli; kosong pada data simulasi. */
  url?: string;
  itemDescription: string;
}

export interface DashboardModel {
  slug: string;
  code: string;
  name: string;
  location: string;
  contractor: string;
  startDate: string;
  endDate: string;
  durationWeeks: number;
  contractValue: number;
  contractNumber?: string;
  /** Nilai kontrak dokumen; null = belum ditetapkan, undefined = data simulasi. */
  officialValue?: number | null;
  referenceDate: string;
  official: (DashboardSnapshot & { week: number }) | null;
  /** null = belum ada laporan harian yang disetujui. */
  temporary: DashboardSnapshot | null;
  /** Penjelasan bila angka memakai versi kontrak yang berbeda. */
  basisNotes?: string[];
  remaining: {
    days: number;
    totalDays: number;
    elapsedDays: number;
    elapsedPct: number;
    currentWeek: number;
  };
  curve: CurvePoint[];
  /** null = hari ini di luar periode kontrak, penanda tidak digambar. */
  todayX: number | null;
  /** Awal berlakunya versi kontrak baru pada sumbu minggu. */
  contractChanges?: { x: number; label: string }[];
  closedX: number | null;
  delayed: DelayedItem[];
  delayedBasis: "resmi" | "sementara";
  delayedBasisDate: string;
  /** Progres resmi tertinggal karena validasi mingguan belum disahkan. */
  officialLag: { weeksBehind: number; pending: string[] } | null;
  thresholds: DashboardThresholds;
  queue: QueueEntry[];
  docs: DocView[];
}

/** Data simulasi selalu memiliki target dan progres sementara. */
export interface SimDashboardModel extends DashboardModel {
  official: (ProgressSnapshot & { week: number }) | null;
  temporary: ProgressSnapshot;
}

function simFraction(item: SimItem, weekPos: number): number {
  return linearScheduleFraction(
    item.startWeek,
    item.endWeek,
    weekPos - item.simLagWeeks,
  );
}

function planFraction(item: SimItem, weekPos: number): number {
  return linearScheduleFraction(item.startWeek, item.endWeek, weekPos);
}

/** Volume ukur kumulatif simulasi, dibulatkan ke desimal sah satuannya. */
export function simulatedVolume(item: SimItem, weekPos: number): number {
  return roundTo(item.volume * simFraction(item, weekPos), item.decimals);
}

export function buildDashboard(
  project: SimProject,
  referenceDate: string,
  thresholds: DashboardThresholds = DEFAULT_THRESHOLDS,
): SimDashboardModel {
  const { items, startDate, durationWeeks, closedWeek } = project;
  const weights = itemWeights(items);
  const endDate = addDays(startDate, durationWeeks * 7 - 1);

  const targetAt = (pos: number) =>
    projectProgress(
      weights,
      items.map((it) => 100 * planFraction(it, pos)),
    );

  const officialVolumes = (week: number) =>
    items.map((it) => simulatedVolume(it, week));

  const progressOf = (volumes: number[]) =>
    projectProgress(
      weights,
      items.map((it, i) => physicalPercent(volumes[i] ?? 0, it.volume)),
    );

  // Progres resmi (PG-04): hanya minggu yang sudah disahkan.
  let official: SimDashboardModel["official"] = null;
  const officialCum =
    closedWeek > 0 ? officialVolumes(closedWeek) : items.map(() => 0);
  if (closedWeek > 0) {
    const date = weekRange(startDate, closedWeek).end;
    const progress = progressOf(officialCum);
    const target = targetAt(closedWeek);
    official = {
      week: closedWeek,
      date,
      weekPos: closedWeek,
      progress,
      target,
      deviation: deviation(progress, target),
    };
  }

  // Progres sementara (PG-05): resmi + volume harian disetujui setelah tutup minggu.
  const tempPos = weekPositionAtEndOf(startDate, project.approvedThrough);
  const tempCum = items.map((it, i) => {
    const off = officialCum[i] ?? 0;
    const dailyAfter = Math.max(0, simulatedVolume(it, tempPos) - off);
    return roundTo(off + dailyAfter, it.decimals);
  });
  const tempProgress = progressOf(tempCum);
  const tempTarget = targetAt(tempPos);
  const temporary: ProgressSnapshot = {
    date: project.approvedThrough,
    weekPos: tempPos,
    progress: tempProgress,
    target: tempTarget,
    deviation: deviation(tempProgress, tempTarget),
  };

  // Kurva S.
  const curve: CurvePoint[] = [];
  let prevPlan = 0;
  let prevOfficial = 0;
  for (let w = 0; w <= durationWeeks; w++) {
    const plan = targetAt(w);
    const isOfficial = w <= closedWeek && closedWeek > 0;
    const off = isOfficial
      ? w === 0
        ? 0
        : progressOf(officialVolumes(w))
      : null;
    curve.push({
      x: w,
      week: w === 0 ? null : w,
      endDate: w === 0 ? addDays(startDate, -1) : weekRange(startDate, w).end,
      plan,
      planWeekly: w === 0 ? null : plan - prevPlan,
      official: off,
      officialWeekly: off != null && w > 0 ? off - prevOfficial : null,
      temporary: w === closedWeek ? (off ?? 0) : null,
    });
    prevPlan = plan;
    if (off != null) prevOfficial = off;
  }
  if (tempPos > closedWeek) {
    const existing = curve.find((p) => p.x === tempPos);
    if (existing) {
      existing.temporary = tempProgress;
    } else {
      curve.push({
        x: tempPos,
        week: null,
        endDate: project.approvedThrough,
        plan: tempTarget,
        planWeekly: null,
        official: null,
        officialWeekly: null,
        temporary: tempProgress,
      });
      curve.sort((a, b) => a.x - b.x);
    }
  }

  // Pekerjaan terlambat: dasar resmi bila tersedia, selain itu sementara.
  const basisPos = official ? closedWeek : tempPos;
  const basisCum = official ? officialCum : tempCum;
  const delayed: DelayedItem[] = items
    .map((it, i) => {
      const targetVolume = roundTo(
        it.volume * planFraction(it, basisPos),
        it.decimals,
      );
      const actualVolume = basisCum[i] ?? 0;
      const targetPct = 100 * planFraction(it, basisPos);
      const actualPct = physicalPercent(actualVolume, it.volume) ?? 0;
      const itemDeviation = actualPct - targetPct;
      return {
        code: it.code,
        description: it.description,
        location: it.location,
        unit: it.unit,
        decimals: it.decimals,
        contractVolume: it.volume,
        targetVolume,
        actualVolume,
        gapVolume: roundTo(actualVolume - targetVolume, it.decimals),
        targetPct,
        actualPct,
        itemDeviation,
        projectImpact: ((weights[i] ?? 0) * itemDeviation) / 100,
      };
    })
    .filter(
      (d) => d.targetPct > 0 && d.itemDeviation <= -thresholds.itemDelayPoints,
    )
    .sort((a, b) => a.projectImpact - b.projectImpact);

  const totalDays = durationWeeks * 7;
  const elapsedDays = Math.min(
    totalDays,
    Math.max(0, daysBetween(startDate, referenceDate) + 1),
  );

  const itemByCode = new Map(items.map((it) => [it.code, it]));

  return {
    slug: project.slug,
    code: project.code,
    name: project.name,
    location: project.location,
    contractor: project.contractor,
    startDate,
    endDate,
    durationWeeks,
    contractValue: items.reduce((s, it) => s + itemValue(it), 0),
    referenceDate,
    official,
    temporary,
    remaining: {
      days: Math.max(0, daysBetween(referenceDate, endDate)),
      totalDays,
      elapsedDays,
      elapsedPct: (100 * elapsedDays) / totalDays,
      currentWeek: Math.min(durationWeeks, Math.ceil(elapsedDays / 7)),
    },
    curve,
    todayX:
      referenceDate < startDate || referenceDate > endDate
        ? null
        : weekPositionAtEndOf(startDate, referenceDate),
    closedX: official ? closedWeek : null,
    delayed,
    delayedBasis: official ? "resmi" : "sementara",
    delayedBasisDate: official ? official.date : temporary.date,
    officialLag: (() => {
      const completedWeeks = Math.min(
        durationWeeks,
        Math.floor((elapsedDays - 1) / 7),
      );
      const weeksBehind = completedWeeks - closedWeek;
      if (weeksBehind <= 0) return null;
      const pending = project.queue
        .filter((q) => q.kind === "mingguan")
        .map((q) => q.number)
        .sort();
      return { weeksBehind, pending };
    })(),
    thresholds,
    queue: [...project.queue].sort((a, b) =>
      a.submittedAt.localeCompare(b.submittedAt),
    ),
    docs: project.docs.map((d) => ({
      ...d,
      itemDescription: itemByCode.get(d.itemCode)?.description ?? d.itemCode,
    })),
  };
}
