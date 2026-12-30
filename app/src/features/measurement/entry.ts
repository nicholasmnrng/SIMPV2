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
  /** Sisa volume yang masih boleh diukur, termasuk batas minggu sesudahnya. */
  room: bigint;
  daily: bigint;
  /** Rekap harian per bulan kontrak, sebagai pembanding alokasi. */
  dailyByMonth: Record<string, bigint>;
  /** Volume per versi kontrak minggu ini; tanpa kunci = tidak ada di versi itu. */
  byVersion: Record<string, { contract: bigint; daily: bigint }>;
}

/** Kontrak yang berlaku dalam satu minggu, terlama lebih dulu (CC-08). */
export interface WeekContract {
  id: string;
  label: string;
}

export interface EntryRow {
  /** Teks apa adanya; kosong = belum diukur, "0" = hasil ukur nol. */
  measured: string;
  reason: string;
  /** Bulan kontrak → bagian hasil ukur. */
  allocations: Record<string, string>;
  /** Versi kontrak → bagian hasil ukur pada minggu peralihan (CC-08). */
  parts: Record<string, string>;
}

export interface StoredRow {
  daily: bigint;
  measured: bigint | null;
  reason: string;
  allocations: Record<string, bigint>;
  parts: Record<string, bigint>;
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

const inputTexts = (v: Readonly<Record<string, bigint>>) =>
  Object.fromEntries(Object.entries(v).map(([k, n]) => [k, inputText(n)]));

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
      allocations: inputTexts(stored.allocations),
      parts: inputTexts(stored.parts),
    };
  return {
    measured: daily > 0n ? inputText(daily) : "",
    reason: "",
    allocations: {},
    parts: {},
  };
}

export interface RowCheck {
  measured: bigint | null;
  difference: bigint | null;
  cumulative: bigint | null;
  /** Kesalahan pertama per isian; hanya menahan pengesahan. */
  errors: {
    measured?: string;
    reason?: string;
    allocation?: string;
    part?: string;
  };
  /** Isian bukan angka: draf pun belum dapat disimpan. */
  invalid: boolean;
}

function readVolume(raw: string): bigint | null | "tidak-sah" {
  const p = parseDecimal(raw, VOLUME_DP);
  if (p.ok) return p.scaled;
  return p.reason === "kosong" ? null : "tidak-sah";
}

/** Versi yang perlu diisi: minggu peralihan dan pekerjaan ada di beberapa versi. */
const splitVersions = (
  item: MeasuredItem,
  contracts: readonly WeekContract[],
) => {
  const own = contracts.filter((c) => item.byVersion[c.id]);
  return own.length > 1 ? own : [];
};

/** Semua bagian wajib diisi (0 boleh) dan jumlahnya tepat hasil ukur. */
function checkSplit(
  raw: readonly string[],
  measured: bigint,
  unit: string,
  what: string,
): { parts: (bigint | null)[]; error?: string; invalid: boolean } {
  const read = raw.map(readVolume);
  const parts = read.map((p) => (typeof p === "bigint" ? p : null));
  if (read.includes("tidak-sah"))
    return {
      parts,
      invalid: true,
      error: `Isi ${what} dengan angka tidak negatif.`,
    };
  const total = parts.reduce<bigint>((s, p) => s + (p ?? 0n), 0n);
  return {
    parts,
    invalid: false,
    error:
      parts.includes(null) || total !== measured
        ? `Jumlah pembagian ${volumeText(total)} ${unit}, harus tepat ${volumeText(measured)} ${unit}.`
        : undefined,
  };
}

export function checkRow(
  item: MeasuredItem,
  row: EntryRow,
  months: readonly number[],
  contracts: readonly WeekContract[] = [],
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
    const closing = contracts.at(-1);
    if (measured > 0n && closing && !item.byVersion[closing.id])
      errors.measured = `Pekerjaan ini tidak ada di ${closing.label}. Volumenya perlu dipetakan lewat addendum.`;
    else if (measured > 0n && measured > item.room)
      errors.measured = `Volume melebihi sisa ${volumeText(item.room > 0n ? item.room : 0n)} ${item.unit}. Periksa angka atau siapkan addendum.`;
  }
  if (difference !== null && difference !== 0n && row.reason.trim().length < 3)
    errors.reason = "Tulis alasan selisih.";
  if (measured !== null && measured > 0n) {
    if (months.length > 1) {
      const s = checkSplit(
        months.map((m) => row.allocations[m] ?? ""),
        measured,
        item.unit,
        "pembagian bulan",
      );
      invalid ||= s.invalid;
      if (s.error) errors.allocation = s.error;
    }
    const versions = splitVersions(item, contracts);
    if (versions.length) {
      const s = checkSplit(
        versions.map((v) => row.parts[v.id] ?? ""),
        measured,
        item.unit,
        "pembagian kontrak",
      );
      invalid ||= s.invalid;
      let sum = item.previous;
      // Bagian versi lama tidak boleh melewati volume kontrak lamanya.
      const over = versions.slice(0, -1).find((v, i) => {
        sum += s.parts[i] ?? 0n;
        return (
          (s.parts[i] ?? 0n) > 0n &&
          sum > (item.byVersion[v.id]?.contract ?? 0n)
        );
      });
      if (s.error) errors.part = s.error;
      else if (over) errors.part = `Melebihi volume ${over.label}.`;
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
  parts: { version: string; volume: string }[];
}

/** Baris yang disimpan: ada rekap harian atau sudah diisi. */
export function toPayload(
  items: readonly MeasuredItem[],
  rows: Readonly<Record<string, EntryRow>>,
  months: readonly number[],
  contracts: readonly WeekContract[] = [],
): MeasurementPayloadItem[] {
  return items.flatMap((item) => {
    const row = rows[item.id];
    if (!row) return [];
    const { measured } = checkRow(item, row, months, contracts);
    const split = splitVersions(item, contracts);
    const only = contracts.find((c) => item.byVersion[c.id]);
    if (measured === null && item.daily === 0n) return [];
    // Hasil ukur 0 tidak dibagi; pembagian lama di layar tidak ikut disimpan.
    const divided = measured !== null && measured > 0n;
    return {
      work_item_id: item.id,
      daily: dbText(item.daily),
      measured: measured === null ? null : dbText(measured),
      reason: row.reason.trim(),
      allocations:
        months.length < 2 || !divided
          ? []
          : months.flatMap((month) => {
              const v = readVolume(row.allocations[month] ?? "");
              return typeof v === "bigint"
                ? [{ month, volume: dbText(v) }]
                : [];
            }),
      // Pekerjaan yang hanya ada di satu versi: seluruhnya milik versi itu.
      parts:
        contracts.length < 2 || !divided
          ? []
          : split.length
            ? split.flatMap((c) => {
                const v = readVolume(row.parts[c.id] ?? "");
                return typeof v === "bigint"
                  ? [{ version: c.id, volume: dbText(v) }]
                  : [];
              })
            : only
              ? [{ version: only.id, volume: dbText(measured) }]
              : [],
    };
  });
}
