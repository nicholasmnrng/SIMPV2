/** Isian hasil ukur satu minggu: nilai awal, pemeriksaan baris dan data simpan. */
import {
  formatScaled,
  parseDecimal,
  percentOf,
  VOLUME_DP,
} from "@/features/rab/decimal";

export interface MeasuredItem {
  id: string;
  code: string;
  description: string;
  unit: string;
  /** Skala VOLUME_DP. */
  contract: bigint;
  /** Hasil ukur resmi minggu-minggu lain. */
  previous: bigint;
  others: bigint;
  daily: bigint;
  /** Rekap harian per bulan kontrak, sebagai pembanding alokasi. */
  dailyByMonth: Record<number, bigint>;
}

export interface EntryRow {
  /** Teks apa adanya; kosong = belum diukur, "0" = hasil ukur nol. */
  measured: string;
  reason: string;
  /** Bulan kontrak → bagian hasil ukur. */
  allocations: Record<number, string>;
}

export interface StoredRow {
  daily: bigint;
  measured: bigint | null;
  reason: string;
  allocations: Record<number, bigint>;
}

export const volumeText = (v: bigint) => formatScaled(v, VOLUME_DP);
/** Teks isian tanpa pemisah ribuan agar mudah disunting. */
const inputText = (v: bigint) => volumeText(v).replaceAll(".", "");

export function signedVolume(v: bigint): string {
  return v > 0n ? `+${volumeText(v)}` : volumeText(v);
}

/** PG-02 • Fisik item; null bila volume kontrak nol. */
export const physical = (cumulative: bigint, contract: bigint) =>
  percentOf(cumulative, contract);

/**
 * MG-02 • Hasil ukur diawali jumlah harian. Isian tersimpan dipertahankan selama
 * rekap hariannya sama; bila harian dikoreksi, hanya angka yang memang berbeda
 * dari rekap lama (hasil pengukuran) yang dipertahankan pada draf.
 */
export function initialRow(
  daily: bigint,
  stored: StoredRow | undefined,
  isDraft: boolean,
): EntryRow {
  const sameDaily = stored?.daily === daily;
  const typed = stored !== undefined && stored.measured !== stored.daily;
  if (stored && (sameDaily || (isDraft && typed)))
    return {
      measured: stored.measured === null ? "" : inputText(stored.measured),
      reason: stored.reason,
      allocations: Object.fromEntries(
        Object.entries(stored.allocations).map(([m, v]) => [m, inputText(v)]),
      ),
    };
  return {
    measured: daily > 0n ? inputText(daily) : "",
    reason: "",
    allocations: {},
  };
}

export interface RowCheck {
  measured: bigint | null;
  difference: bigint | null;
  cumulative: bigint | null;
  /** Kesalahan pertama per isian; hanya menahan pengesahan. */
  errors: { measured?: string; reason?: string; allocation?: string };
  /** Isian bukan angka: draf pun belum dapat disimpan. */
  invalid: boolean;
}

function readVolume(raw: string): bigint | null | "tidak-sah" {
  const p = parseDecimal(raw, VOLUME_DP);
  if (p.ok) return p.scaled;
  return p.reason === "kosong" ? null : "tidak-sah";
}

export function checkRow(
  item: MeasuredItem,
  row: EntryRow,
  months: readonly number[],
): RowCheck {
  const errors: RowCheck["errors"] = {};
  const raw = readVolume(row.measured);
  const measured = raw === "tidak-sah" ? null : raw;
  const difference = measured === null ? null : measured - item.daily;
  const cumulative = measured === null ? null : item.previous + measured;
  let invalid = raw === "tidak-sah";
  if (invalid)
    errors.measured =
      "Isi angka tidak negatif, maksimal 6 angka di belakang koma.";
  else if (measured === null) {
    if (item.daily > 0n) errors.measured = "Belum diukur.";
  } else {
    const over = item.others + measured - item.contract;
    if (measured > 0n && over > 0n) {
      const left = item.contract - item.others;
      errors.measured = `Volume melebihi sisa ${volumeText(left > 0n ? left : 0n)} ${item.unit}. Periksa angka atau siapkan addendum.`;
    }
  }
  if (difference !== null && difference !== 0n && row.reason.trim().length < 3)
    errors.reason = "Tulis alasan selisih.";
  if (months.length > 1 && measured !== null && measured > 0n) {
    const parts = months.map((m) => readVolume(row.allocations[m] ?? ""));
    if (parts.includes("tidak-sah")) {
      invalid = true;
      errors.allocation = "Isi pembagian bulan dengan angka tidak negatif.";
    } else {
      const total = parts.reduce<bigint>(
        (s, p) => s + (typeof p === "bigint" ? p : 0n),
        0n,
      );
      if (parts.includes(null) || total !== measured)
        errors.allocation = `Jumlah pembagian ${volumeText(total)} ${item.unit}, harus tepat ${volumeText(measured)} ${item.unit}.`;
    }
  }
  return { measured, difference, cumulative, errors, invalid };
}

const dbText = (v: bigint) => {
  const s = v.toString().padStart(VOLUME_DP + 1, "0");
  return `${s.slice(0, -VOLUME_DP)}.${s.slice(-VOLUME_DP)}`;
};

export interface MeasurementPayloadItem {
  work_item_id: string;
  daily: string;
  measured: string | null;
  reason: string;
  allocations: { month: number; volume: string }[];
}

/** Baris yang disimpan: ada rekap harian atau sudah diisi. */
export function toPayload(
  items: readonly MeasuredItem[],
  rows: Readonly<Record<string, EntryRow>>,
  months: readonly number[],
): MeasurementPayloadItem[] {
  return items.flatMap((item) => {
    const row = rows[item.id];
    if (!row) return [];
    const { measured } = checkRow(item, row, months);
    if (measured === null && item.daily === 0n) return [];
    return {
      work_item_id: item.id,
      daily: dbText(item.daily),
      measured: measured === null ? null : dbText(measured),
      reason: row.reason.trim(),
      allocations:
        months.length < 2 || measured === null
          ? []
          : months.flatMap((month) => {
              const v = readVolume(row.allocations[month] ?? "");
              return typeof v === "bigint"
                ? [{ month, volume: dbText(v) }]
                : [];
            }),
    };
  });
}
