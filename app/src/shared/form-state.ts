/**
 * Hasil Server Action untuk formulir. Isian dikembalikan saat gagal agar input
 * tidak hilang (DATABASE.md: tolak penulisan usang tanpa menghilangkan input).
 */
export interface FormState {
  status?: "ok" | "error";
  message?: string;
  errors?: Record<string, string>;
  values?: Record<string, string>;
}

export type Parsed<T> =
  { ok: true; value: T } | { ok: false; errors: Record<string, string> };

/** Nilai teks dari FormData; selain string dianggap kosong. */
export function formValues(
  data: FormData,
  names: readonly string[],
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of names) {
    const v = data.get(name);
    out[name] = typeof v === "string" ? v : "";
  }
  return out;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Tanggal kalender YYYY-MM-DD yang benar-benar ada (bukan 2026-02-30). */
export function isIsoDate(v: unknown): v is string {
  if (typeof v !== "string" || !ISO_DATE.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

export function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID.test(v);
}

export function text(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}
