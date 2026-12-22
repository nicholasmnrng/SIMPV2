/**
 * Perhitungan progres bersama (PRD bagian 08, PG-01 s.d. PG-06).
 * Semua fungsi murni. Presisi penuh dipakai saat menghitung; pembulatan hanya saat menyajikan.
 */

const DAY_MS = 86_400_000;

export interface ContractItem {
  code: string;
  volume: number;
  unitPrice: number;
}

/** PG-01 • Nilai item = volume kontrak × harga satuan. */
export function itemValue(item: ContractItem): number {
  return item.volume * item.unitPrice;
}

/** PG-01 • Bobot (%) = 100 × nilai item ÷ total nilai seluruh item. */
export function itemWeights(items: readonly ContractItem[]): number[] {
  const total = items.reduce((sum, item) => sum + itemValue(item), 0);
  if (total <= 0) return items.map(() => 0);
  return items.map((item) => (100 * itemValue(item)) / total);
}

/** PG-02 • Fisik (%) = 100 × volume kumulatif ÷ volume kontrak. Null bila pembagi nol. */
export function physicalPercent(
  cumulativeVolume: number,
  contractVolume: number,
): number | null {
  if (contractVolume === 0) return null;
  return (100 * cumulativeVolume) / contractVolume;
}

/** PG-03 • Progres proyek = Σ bobot × fisik ÷ 100. Item dengan fisik null dilewati. */
export function projectProgress(
  weights: readonly number[],
  physical: readonly (number | null)[],
): number {
  return weights.reduce((sum, weight, i) => {
    const p = physical[i];
    return p == null ? sum : sum + (weight * p) / 100;
  }, 0);
}

/** PG-06 • Deviasi = realisasi − target (poin persentase). */
export function deviation(actual: number, target: number): number {
  return actual - target;
}

/**
 * Fraksi rencana kumulatif (0–1) untuk item yang dijadwalkan merata
 * dari minggu `startWeek` sampai `endWeek` (inklusif), pada posisi `weekPos`
 * (jumlah minggu sejak mulai kontrak, boleh pecahan).
 */
export function linearScheduleFraction(
  startWeek: number,
  endWeek: number,
  weekPos: number,
): number {
  const span = endWeek - startWeek + 1;
  if (span <= 0) return 0;
  const f = (weekPos - (startWeek - 1)) / span;
  return Math.min(1, Math.max(0, f));
}

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(toIso) - Date.parse(fromIso)) / DAY_MS);
}

export function addDays(iso: string, days: number): string {
  return new Date(Date.parse(iso) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Posisi minggu pada akhir hari `dateIso`. Akhir hari pertama = 1/7. */
export function weekPositionAtEndOf(startIso: string, dateIso: string): number {
  return (daysBetween(startIso, dateIso) + 1) / 7;
}

/** Tanggal awal dan akhir minggu ke-n (mulai 1). */
export function weekRange(
  startIso: string,
  week: number,
): { start: string; end: string } {
  return {
    start: addDays(startIso, (week - 1) * 7),
    end: addDays(startIso, week * 7 - 1),
  };
}

export function roundTo(value: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}
