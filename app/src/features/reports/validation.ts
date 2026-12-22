import { WORKFORCE_ROLES } from "@/config/workforce";
import { formatQuantity } from "@/lib/format";
import { decimalPlaces, parseIdNumber } from "@/lib/parse-number";
import type { DailyReport, ItemContext, WeatherPeriod } from "./types";

export type SectionId =
  | "identitas"
  | "kondisi"
  | "kegiatan"
  | "tenaga"
  | "cuaca"
  | "material"
  | "masalah"
  | "catatan";

export const SECTION_ORDER: readonly SectionId[] = [
  "identitas",
  "kondisi",
  "kegiatan",
  "tenaga",
  "cuaca",
  "material",
  "masalah",
  "catatan",
];

export interface FieldError {
  section: SectionId;
  /** Id elemen input yang difokuskan saat kesalahan dipilih. */
  fieldId: string;
  message: string;
}

export type SectionState = "lengkap" | "belum" | "tidak-perlu" | "opsional";

export interface ValidationResult {
  errors: FieldError[];
  sections: Record<SectionId, SectionState>;
  /** Jumlah bagian wajib yang lengkap dan totalnya. */
  complete: number;
  required: number;
}

const REQUIRED_WEATHER: readonly WeatherPeriod[] = ["pagi", "siang", "sore"];
export const WEATHER_LABEL: Record<WeatherPeriod, string> = {
  pagi: "Pagi",
  siang: "Siang",
  sore: "Sore",
  malam: "Malam",
};

/** Volume aktivitas sebagai angka; null bila kosong, NaN bila tidak sah. */
export function activityVolume(raw: string): number | null {
  return parseIdNumber(raw);
}

/** Buang galat floating point tanpa membulatkan angka desimal yang sah. */
function clean(x: number): number {
  return Math.round(x * 1e9) / 1e9;
}

/** Volume positif sah dari input; selain itu 0. */
function positive(raw: string): number {
  const v = parseIdNumber(raw);
  return v != null && !Number.isNaN(v) && v > 0 ? v : 0;
}

/** Jumlah seluruh input hari ini per kode item (presisi penuh). */
export function todayTotals(
  activities: readonly { itemCode: string; volume: string }[],
): Map<string, number> {
  const totals = new Map<string, number>();
  for (const a of activities) {
    totals.set(
      a.itemCode,
      clean((totals.get(a.itemCode) ?? 0) + positive(a.volume)),
    );
  }
  return totals;
}

/** Sisa setelah hari ini = kontrak − realisasi sebelumnya − volume hari ini. */
export function remainingAfterToday(
  item: ItemContext,
  todayTotal: number,
): number {
  return clean(item.contractVolume - item.previousVolume - todayTotal);
}

/**
 * Pesan kesalahan volume yang dapat ditampilkan langsung saat mengetik.
 * `otherSameItem` = jumlah volume aktivitas lain pada item yang sama.
 */
export function volumeError(
  raw: string,
  item: ItemContext | undefined,
  otherSameItem = 0,
): string | null {
  const v = parseIdNumber(raw);
  if (v == null) return null;
  if (Number.isNaN(v))
    return "Masukkan angka, gunakan koma untuk desimal. Contoh 12,5.";
  if (v < 0) return "Volume tidak boleh negatif.";
  if (!item) return null;
  if (decimalPlaces(v) > item.decimals) {
    return item.decimals === 0
      ? `Satuan ${item.unit} harus bilangan bulat.`
      : `Gunakan paling banyak ${item.decimals} angka desimal.`;
  }
  const remaining = clean(
    item.contractVolume - item.previousVolume - otherSameItem,
  );
  if (v > remaining + 1e-9) {
    return `Volume melebihi sisa ${formatQuantity(Math.max(0, remaining), item.unit)}. Periksa angka atau pilih pekerjaan lain.`;
  }
  return null;
}

function timeOrderError(start: string, end: string): boolean {
  return Boolean(start && end && end <= start);
}

export function validateReport(
  report: DailyReport,
  items: readonly ItemContext[],
): ValidationResult {
  const errors: FieldError[] = [];
  const add = (section: SectionId, fieldId: string, message: string) =>
    errors.push({ section, fieldId, message });
  const byCode = new Map(items.map((i) => [i.code, i]));
  const working = report.condition === "ada-kegiatan";

  // Kondisi kegiatan (LH-09).
  if (!report.condition) {
    add("kondisi", "kondisi-ada-kegiatan", "Pilih kondisi kegiatan hari ini.");
  } else if (!working && !report.conditionReason.trim()) {
    add("kondisi", "kondisi-alasan", "Tulis alasan hari tanpa kegiatan.");
  }

  // Kegiatan dan volume (LH-03, LH-04).
  if (working) {
    if (report.activities.length === 0) {
      add("kegiatan", "kegiatan-tambah", "Tambahkan minimal satu pekerjaan.");
    }
    // Sama dengan perhitungan live: total seluruh input hari ini per item.
    const totals = todayTotals(report.activities);
    for (const a of report.activities) {
      const item = byCode.get(a.itemCode);
      const v = activityVolume(a.volume);
      const other = clean((totals.get(a.itemCode) ?? 0) - positive(a.volume));
      const vErr = volumeError(a.volume, item, other);
      if (vErr) add("kegiatan", `act-${a.id}-volume`, `${a.itemCode}: ${vErr}`);
      if (!a.location.trim()) {
        add(
          "kegiatan",
          `act-${a.id}-lokasi`,
          `${a.itemCode}: isi lokasi atau STA.`,
        );
      }
      if ((v == null || v === 0) && !a.description.trim()) {
        add(
          "kegiatan",
          `act-${a.id}-uraian`,
          `${a.itemCode}: isi volume atau uraian kegiatan.`,
        );
      }
      if (v != null && !Number.isNaN(v) && v > 0) {
        const ok = a.photos.filter((p) => p.status === "terunggah").length;
        if (ok === 0) {
          add(
            "kegiatan",
            `act-${a.id}-foto`,
            `${a.itemCode}: tambahkan minimal satu foto.`,
          );
        }
      }
      if (a.photos.some((p) => p.status !== "terunggah")) {
        add(
          "kegiatan",
          `act-${a.id}-foto`,
          `${a.itemCode}: tunggu unggahan foto selesai atau coba lagi.`,
        );
      }
    }
  }

  // Tenaga kerja (LH-05).
  if (working) {
    const total = WORKFORCE_ROLES.reduce(
      (s, r) => s + (report.workforce[r.id] ?? 0),
      0,
    );
    if (total <= 0) {
      add("tenaga", `tk-${WORKFORCE_ROLES[0]!.id}`, "Isi jumlah tenaga kerja.");
    }
    if (!report.workStart) add("tenaga", "jam-mulai", "Isi jam mulai kerja.");
    if (!report.workEnd) add("tenaga", "jam-selesai", "Isi jam selesai kerja.");
    if (timeOrderError(report.workStart, report.workEnd)) {
      add("tenaga", "jam-selesai", "Jam selesai harus sesudah jam mulai.");
    }
  }

  // Cuaca (LH-06).
  for (const p of REQUIRED_WEATHER) {
    if (!report.weather[p].condition) {
      add(
        "cuaca",
        `cuaca-${p}-baik`,
        `Pilih cuaca ${WEATHER_LABEL[p].toLowerCase()}.`,
      );
    }
  }
  for (const p of Object.keys(report.weather) as WeatherPeriod[]) {
    const w = report.weather[p];
    if (timeOrderError(w.start, w.end)) {
      add(
        "cuaca",
        `cuaca-${p}-selesai`,
        `${WEATHER_LABEL[p]}: jam selesai harus sesudah jam mulai.`,
      );
    }
  }

  // Material dan alat (LH-07).
  if (report.hasMaterial == null) {
    add(
      "material",
      "material-tidak",
      "Jawab apakah ada material atau alat datang.",
    );
  } else if (report.hasMaterial) {
    if (report.materials.length === 0) {
      add(
        "material",
        "material-tambah",
        "Tambahkan material atau alat yang datang.",
      );
    }
    for (const m of report.materials) {
      if (!m.name.trim())
        add("material", `mat-${m.id}-nama`, "Isi nama material atau alat.");
      const q = parseIdNumber(m.quantity);
      if (q == null || Number.isNaN(q) || q <= 0) {
        add("material", `mat-${m.id}-jumlah`, "Isi jumlah lebih dari nol.");
      }
      if (!m.unit.trim()) add("material", `mat-${m.id}-satuan`, "Isi satuan.");
      if (!m.status)
        add("material", `mat-${m.id}-diterima`, "Pilih diterima atau ditolak.");
      if (m.status === "ditolak" && !m.reason.trim()) {
        add("material", `mat-${m.id}-alasan`, "Tulis alasan penolakan.");
      }
    }
  }

  // Masalah lapangan (LH-08).
  if (report.hasIssue == null) {
    add("masalah", "masalah-tidak", "Jawab apakah ada masalah di lapangan.");
  } else if (report.hasIssue) {
    if (report.issues.length === 0) {
      add("masalah", "masalah-tambah", "Tambahkan masalah yang terjadi.");
    }
    for (const i of report.issues) {
      if (!i.problem.trim())
        add("masalah", `iss-${i.id}-masalah`, "Tulis masalahnya.");
      if (!i.location.trim())
        add("masalah", `iss-${i.id}-lokasi`, "Isi lokasi masalah.");
      if (!i.status)
        add("masalah", `iss-${i.id}-terbuka`, "Pilih status masalah.");
    }
  }

  const has = (s: SectionId) => errors.some((e) => e.section === s);
  const sections: Record<SectionId, SectionState> = {
    identitas: "lengkap",
    kondisi: has("kondisi") ? "belum" : "lengkap",
    kegiatan:
      !working && report.condition
        ? "tidak-perlu"
        : has("kegiatan") || !report.condition
          ? "belum"
          : "lengkap",
    tenaga:
      !working && report.condition
        ? "tidak-perlu"
        : has("tenaga") || !report.condition
          ? "belum"
          : "lengkap",
    cuaca: has("cuaca") ? "belum" : "lengkap",
    material: has("material") ? "belum" : "lengkap",
    masalah: has("masalah") ? "belum" : "lengkap",
    catatan: "opsional",
  };
  const requiredIds = SECTION_ORDER.filter(
    (s) => sections[s] !== "tidak-perlu" && sections[s] !== "opsional",
  );
  return {
    errors,
    sections,
    complete: requiredIds.filter((s) => sections[s] === "lengkap").length,
    required: requiredIds.length,
  };
}
