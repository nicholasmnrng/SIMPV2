import { type ParsedDecimal, percentOf } from "@/features/rab/decimal";
import { parseDecimal, PRICE_DP } from "@/features/rab/decimal";
import type { RabRow } from "@/features/rab/types";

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
