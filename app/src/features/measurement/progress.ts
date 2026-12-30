import { type ParsedDecimal, percentOf } from "@/features/rab/decimal";
import { parseDecimal, PRICE_DP } from "@/features/rab/decimal";
import type { RabRow } from "@/features/rab/types";
import { formatPercent } from "@/lib/format";

/** Volume per pekerjaan, berskala VOLUME_DP. */
export type Volumes = ReadonlyMap<string, bigint>;

export function addVolumes(a: Volumes, b: Volumes): Map<string, bigint> {
  const out = new Map(a);
  for (const [id, v] of b) out.set(id, (out.get(id) ?? 0n) + v);
  return out;
}

const scaled = (p: ParsedDecimal) => (p.ok ? p.scaled : null);

/**
 * PG-03 • Progres proyek dari volume kumulatif. Bobot × fisik =
 * (volume kontrak × harga ÷ total) × (kumulatif ÷ volume kontrak)
 * = kumulatif × harga ÷ total, sehingga tidak ada pembulatan antara.
 * null bila nilai pekerjaan nol.
 */
export function projectPercent(
  rows: readonly RabRow[],
  work: bigint,
  cumulative: Volumes,
): number | null {
  let done = 0n;
  for (const r of rows) {
    if (r.kind !== "item") continue;
    done +=
      (cumulative.get(r.id) ?? 0n) *
      (scaled(parseDecimal(r.unitPrice, PRICE_DP)) ?? 0n);
  }
  return percentOf(done, work);
}

/**
 * PG-04 • Realisasi resmi kumulatif per minggu untuk rekap jadwal; null untuk
 * minggu sesudah pengesahan terakhir.
 */
export function officialByWeek(
  rows: readonly RabRow[],
  work: bigint,
  approved: ReadonlyMap<number, Volumes>,
  weekCount: number,
): (number | null)[] {
  let cumulative: Volumes = new Map();
  let open = false;
  return Array.from({ length: weekCount }, (_, i) => {
    const week = approved.get(i + 1);
    open ||= !week;
    if (open || !week) return null;
    cumulative = addVolumes(cumulative, week);
    return projectPercent(rows, work, cumulative);
  });
}

/** Dasar progres mingguan resmi: kontrak penutup minggu resmi terakhir. */
export interface OfficialBasis {
  label: string;
  percent: number | null;
  /** Label versi kontrak pengesahan per minggu resmi. */
  weeks: ReadonlyMap<number, string>;
}

export const BASIS_UNAVAILABLE =
  "Dasar kontrak progres mingguan resmi belum dapat dimuat. Muat ulang halaman sebelum membandingkan realisasi.";

/**
 * U08, PG-06 • Penjelasan dasar realisasi pada jadwal satu versi kontrak; null
 * bila seluruh minggu resmi disahkan dengan versi yang sama. `shown` adalah
 * label versi jadwal, `realization` kumulatif per minggu pada dasar itu.
 */
export function basisNote(
  shown: string,
  realization: readonly (number | null)[] | null,
  official: OfficialBasis | null,
): string | null {
  const percent = realization?.findLast((p) => p !== null);
  if (percent == null || !official) return null;
  if (official.label !== shown) {
    const other =
      official.percent === null ? "" : `: ${formatPercent(official.percent)}`;
    return `Realisasi dan deviasi di jadwal ini dihitung dengan ${shown}: ${formatPercent(percent)}. Progres mingguan resmi memakai ${official.label}${other}.`;
  }
  const earlier = [...official.weeks]
    .filter(([, label]) => label !== shown)
    .map(([week]) => week)
    .sort((a, b) => a - b);
  if (!earlier.length) return null;
  return `Realisasi resmi sama dengan progres mingguan: ${formatPercent(percent)} dengan ${shown}. Minggu ${earlier.join(", ")} disahkan dengan kontrak sebelumnya dan di jadwal ini dihitung ulang dengan ${shown}.`;
}
