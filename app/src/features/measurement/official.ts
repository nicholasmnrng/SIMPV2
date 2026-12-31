import type { VersionInfo } from "@/features/rab/versions";
import type { RabRow } from "@/features/rab/types";
import {
  deserializeSchedule,
  recapWeeks,
  type RecapWeek,
  type ScheduleBasis,
  scheduleBasis,
  type ScheduleEntries,
  summarize,
} from "@/features/schedule/engine";
import {
  addVolumes,
  officialByWeek,
  projectPercent,
  type Volumes,
} from "./progress";

/** Dasar hitung satu versi kontrak: RAB dan jadwalnya. */
export interface VersionBasis {
  version: Pick<VersionInfo, "id" | "label" | "versionNo">;
  rows: readonly RabRow[];
  entries: ScheduleEntries;
}

export interface ProjectProgress {
  /** null = belum ada progres resmi (PG-04). */
  official: number | null;
  /** Tanggal tutup resmi terakhir. */
  closedOn: string | null;
  provisional: number | null;
  target: number | null;
  deviation: number | null;
  /** Dasar kontrak saat resmi dan sementara memakai versi berbeda (PG-06). */
  basis: { official: string; provisional: string } | null;
}

/** Label dan nomor versi; label dapat sama antarrevisi. */
export const versionLabel = (v: { label: string; versionNo: number }) =>
  `${v.label} (versi ${v.versionNo})`;

/** Persen berskala PROP_DP menjadi angka tampilan. */
export const planNumber = (v: bigint) => Number(v) / 1e10;

/**
 * Dasar jadwal dari RAB satu versi. Pajak dan nilai dokumen tidak memengaruhi
 * nilai pekerjaan maupun bobot (PG-01), sehingga dikosongkan.
 */
export const basisOfRows = (rows: readonly RabRow[]): ScheduleBasis =>
  scheduleBasis(rows, {
    status: "aktif",
    version: "",
    number: "",
    taxLabel: "",
    taxRatePct: "",
    officialValue: null,
  });

/** Rekap mingguan satu versi: rencana, realisasi resmi dan deviasi. */
export function versionRecap(
  basis: Pick<VersionBasis, "rows" | "entries">,
  approved: ReadonlyMap<number, Volumes>,
  weekCount: number,
): RecapWeek[] {
  const b = basisOfRows(basis.rows);
  return recapWeeks(
    summarize(b, deserializeSchedule(basis.entries), weekCount),
    officialByWeek(basis.rows, b.work, approved, weekCount),
    weekCount,
  );
}

export const totalVolumes = (weeks: Iterable<Volumes>): Volumes =>
  [...weeks].reduce<Volumes>(addVolumes, new Map());

/**
 * CC-06, PG-04–PG-06 • Progres resmi, target dan deviasi memakai kontrak penutup
 * minggu resmi terakhir (`official`); progres sementara memakai kontrak hari ini
 * (`current`). `dailyAfter` null = pembaca tidak berhak atas angka sementara.
 */
export function projectProgress(input: {
  official: VersionBasis;
  current: Pick<VersionBasis, "version" | "rows">;
  weekEnds: readonly string[];
  approved: ReadonlyMap<number, Volumes>;
  dailyAfter: Volumes | null;
}): { recap: RecapWeek[]; closedWeek: number; progress: ProjectProgress } {
  const { official, current, approved, dailyAfter, weekEnds } = input;
  const recap = versionRecap(official, approved, weekEnds.length);
  const last = recap.findLastIndex((w) => w.realCum !== null);
  const closed = recap[last];
  const provisional =
    dailyAfter && (closed || dailyAfter.size)
      ? projectPercent(
          current.rows,
          basisOfRows(current.rows).work,
          addVolumes(totalVolumes(approved.values()), dailyAfter),
        )
      : null;
  return {
    recap,
    closedWeek: last + 1,
    progress: {
      official: closed?.realCum ?? null,
      closedOn: weekEnds[last] ?? null,
      provisional,
      target: closed?.planCum == null ? null : planNumber(closed.planCum),
      deviation: closed?.dev ?? null,
      basis:
        !dailyAfter || official.version.id === current.version.id
          ? null
          : {
              official: versionLabel(official.version),
              provisional: versionLabel(current.version),
            },
    },
  };
}
