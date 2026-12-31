/**
 * Konversi jadwal engine (proporsi BigInt skala PROP_DP, persen item) ↔
 * plan_targets numeric(14,10). Eksak: tidak ada float di jalur simpan/muat.
 */
import { plainToScaled } from "@/features/rab/import/cells";
import type { CalendarInput } from "./calendar";
import { PROP_DP, type Schedule, type ScheduleEntries } from "./engine";

/** Teks desimal jadwal yang diterima save_schedule (≤ 100, ≤ 10 desimal). */
export const PROPORTION_TEXT = /^\d{1,3}(\.\d{1,10})?$/;

/** Proporsi skala PROP_DP → teks desimal bertitik tanpa nol di belakang. */
export function propToDecimal(p: bigint): string {
  const s = p.toString().padStart(PROP_DP + 1, "0");
  const int = s.slice(0, s.length - PROP_DP);
  const frac = s.slice(s.length - PROP_DP).replace(/0+$/, "");
  return frac ? `${int}.${frac}` : int;
}

/** Teks numeric database → proporsi skala PROP_DP; null bila tidak sah. */
export function decimalToProp(text: string): bigint | null {
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  const [, frac = ""] = text.split(".");
  if (frac.replace(/0+$/, "").length > PROP_DP) return null;
  return plainToScaled(text, PROP_DP);
}

export type DbTargets = Record<string, Record<string, string>>;

/**
 * Jadwal engine → isian save_schedule. Sel 0 tidak disimpan (sama dengan
 * kosong). Isian mentah (tidak sah) tidak pernah dikirim: pemanggil memblokir.
 */
export function scheduleToTargets(schedule: Schedule): DbTargets {
  const out: DbTargets = {};
  for (const [id, cells] of schedule) {
    const row: Record<string, string> = {};
    for (const [w, c] of cells) {
      if (c.kind !== "ok")
        throw new Error(
          "Jadwal berisi isian tidak sah dan tidak dapat disimpan.",
        );
      if (c.p > 0n) row[String(w)] = propToDecimal(c.p);
    }
    if (Object.keys(row).length) out[id] = row;
  }
  return out;
}

/** Hasil get_plan_targets {pekerjaan: {minggu: proporsi}} → baris target. */
export function planTargetRows(
  data: unknown,
): { work_item_id: string; week: number; proportion: string }[] {
  const entries = (v: unknown): [string, unknown][] =>
    typeof v === "object" && v !== null ? Object.entries(v) : [];
  return entries(data).flatMap(([work_item_id, weeks]) =>
    entries(weeks).flatMap(([week, proportion]) =>
      typeof proportion === "string"
        ? [{ work_item_id, week: Number(week), proportion }]
        : [],
    ),
  );
}

/** Baris plan_targets → isian tersimpan format engine (deserializeSchedule). */
export function targetsToEntries(
  rows: readonly { work_item_id: string; week: number; proportion: string }[],
): ScheduleEntries {
  const out: ScheduleEntries = {};
  for (const r of rows) {
    const p = decimalToProp(r.proportion);
    if (p == null) continue;
    (out[r.work_item_id] ??= {})[String(r.week)] = p.toString();
  }
  return out;
}

/** Kalender jadwal dari periode versi kontrak; null bila belum lengkap. */
export function contractCalendarInput(
  start: string | null | undefined,
  end: string | null | undefined,
): CalendarInput | null {
  if (!start || !end) return null;
  // Kelompok bulan hanya untuk header tabel (sama dengan sheet TS kantor:
  // empat-minggu). Tidak disimpan dan tidak dipakai untuk target, Kurva S
  // atau periode bulanan resmi; itu mengikuti PG-07 (K2 masih usulan).
  return { start, end, monthGrouping: "empat-minggu" };
}
