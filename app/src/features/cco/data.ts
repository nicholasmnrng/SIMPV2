/**
 * Sumber data simulasi CCO & Addendum: realisasi resmi per item dan versi dasar
 * dari kontrak aktif. Realisasi dibangkitkan dari data yang sama dengan
 * dashboard (hasil ukur mingguan yang sudah disahkan), tidak ditulis manual.
 */
import type { OfficialBasis } from "@/features/measurement/progress";
import { simulatedVolume } from "@/features/dashboard/build-dashboard";
import { weekRange } from "@/features/progress/calc";
import { findContractProject } from "@/features/projects/contract-fixtures";
import { parseDecimal, VOLUME_DP } from "@/features/rab/decimal";
import type { RabProject } from "@/features/rab/types";
import { calendarInput, initialSchedule } from "@/features/schedule/data";
import {
  serializeSchedule,
  type ScheduleEntries,
} from "@/features/schedule/engine";
import type { VersionBase } from "./types";

export interface OfficialRealization {
  /** Minggu terakhir yang sudah disahkan (0 = belum ada). */
  closedWeek: number;
  /** Akhir minggu terakhir yang disahkan; null bila belum ada. */
  closedThrough: string | null;
  /** Volume resmi kumulatif per ID item (skala VOLUME_DP). */
  volumes: Map<string, bigint>;
  /** Volume tercatat termasuk harian sesudah minggu resmi terakhir. */
  recorded?: Map<string, bigint>;
  /** Volume resmi per minggu yang sudah disahkan. */
  weeks?: Map<number, ReadonlyMap<string, bigint>>;
  /** Dasar progres mingguan resmi; null = belum ada, undefined = gagal dimuat. */
  basis?: OfficialBasis | null;
}

const NONE: OfficialRealization = {
  closedWeek: 0,
  closedThrough: null,
  volumes: new Map(),
};

const realizationCache = new Map<string, OfficialRealization>();

export function officialRealization(slug: string): OfficialRealization {
  const hit = realizationCache.get(slug);
  if (hit) return hit;
  const p = findContractProject(slug);
  if (!p || p.closedWeek <= 0) return NONE;
  const volumes = new Map<string, bigint>();
  for (const it of p.items) {
    const v = simulatedVolume(it, p.closedWeek).toFixed(it.decimals);
    const parsed = parseDecimal(v.replace(".", ","), VOLUME_DP);
    volumes.set(`${p.slug}:i:${it.code}`, parsed.ok ? parsed.scaled : 0n);
  }
  const out: OfficialRealization = {
    closedWeek: p.closedWeek,
    closedThrough: weekRange(p.startDate, p.closedWeek).end,
    volumes,
  };
  realizationCache.set(slug, out);
  return out;
}

/** Versi dasar dari kontrak aktif proyek (data RAB dan jadwal aktif). */
export function baseFromProject(
  project: RabProject,
  effectiveDate: string,
  schedule?: ScheduleEntries,
): VersionBase | null {
  const cal = calendarInput(project.slug);
  if (!cal || cal.durationDays == null) return null;
  const ids = project.rows.map((r) => r.id);
  const { number, taxLabel, taxRatePct, officialValue } = project.contract;
  return {
    label: project.contract.version,
    effectiveDate,
    rows: project.rows,
    contract: { number, taxLabel, taxRatePct, officialValue },
    start: cal.start,
    durationDays: cal.durationDays,
    schedule: schedule ?? serializeSchedule(initialSchedule(project.slug, ids)),
  };
}
