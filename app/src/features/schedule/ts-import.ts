/**
 * Impor jadwal dari sheet TS Excel kantor ke RAB tersimpan (PR-03, IM-01/02).
 * Kolom "Mg n" dipetakan ke minggu kalender kontrak (Senin–Minggu). Sel TS
 * berisi bobot proyek per minggu; jadwal disimpan sebagai proporsi progres
 * item = bobot minggu ÷ bobot pekerjaan × 100, dihitung eksak dengan BigInt
 * dari desimal terpendek double Excel. Residu pembulatan ke minggu awal
 * sehingga setiap pekerjaan tepat 100%. Satu kesalahan = tidak ada yang disimpan.
 */
import { codePaths } from "@/features/rab/calc";
import { plainNumber } from "@/features/rab/import/cells";
import {
  checkTsLine,
  isScheduleSheet,
  readTsSheet,
  type TsSheet,
} from "@/features/rab/import/office-format";
import type { ImportIssue } from "@/features/rab/import/types";
import type { RabRow } from "@/features/rab/types";
import type { XlsxWorkbook } from "@/shared/xlsx/read-xlsx";
import type { ContractCalendar } from "./calendar";
import {
  type Cell,
  FULL,
  itemWeight,
  PROP_DP,
  type Schedule,
  type ScheduleBasis,
  type ScheduleEntries,
  serializeSchedule,
  summarize,
} from "./engine";

/** Temuan yang dikirim ke pratinjau; sisanya dihitung saja. */
const MAX_LISTED = 200;
/** Selisih bobot Excel vs RAB tersimpan yang perlu ditunjukkan (relatif). */
const WEIGHT_TOLERANCE = 1e-6;
/** Selisih rencana mingguan/kumulatif dengan Excel yang diberi peringatan (poin). */
const PLAN_TOLERANCE = 0.0001;

export interface WeekMapping {
  week: number;
  column: string;
  start: string;
  end: string;
  partial: boolean;
}

export interface PlanComparison {
  week: number;
  /** Rencana hasil hitung (persen proyek, skala PROP_DP, teks BigInt). */
  plan: string;
  cumulative: string;
  /** Angka baris RENCANA dan KUMULATIF RENCANA di Excel; null bila kosong. */
  excelPlan: number | null;
  excelCumulative: number | null;
}

export interface ScheduleImportAnalysis {
  fileName: string;
  sha256: string;
  scheduleSheets: string[];
  sheet: string | null;
  tsWeeks: number | null;
  calendarWeeks: number;
  mapping: WeekMapping[];
  /** Pekerjaan RAB yang terjadwal dari TS. */
  items: number;
  comparison: PlanComparison[] | null;
  /** Selisih terbesar rencana hasil hitung − Excel (poin), null bila tidak ada pembanding. */
  maxDifference: number | null;
  /** Setelah disimpan, seluruh pekerjaan wajib tepat 100% (siap aktivasi). */
  ready: boolean;
  issues: ImportIssue[];
  errorCount: number;
  warningCount: number;
}

const pow10 = (n: number) => 10n ** BigInt(n);

function scaled(plain: string): { v: bigint; dp: number } {
  const [int = "0", frac = ""] = plain.split(".");
  return { v: BigInt(int + frac), dp: frac.length };
}

/** floor(bagian ÷ bobot × 100) pada skala PROP_DP, eksak. */
export function shareToProp(part: number, weight: number): bigint | null {
  const a = plainNumber(part);
  const b = plainNumber(weight);
  if (a == null || b == null) return null;
  const x = scaled(a);
  const y = scaled(b);
  if (y.v === 0n) return null;
  return (x.v * pow10(y.dp) * 100n * pow10(PROP_DP)) / (y.v * pow10(x.dp));
}

/** Proporsi per minggu satu pekerjaan; residu presisi ke minggu awal agar tepat 100%. */
export function itemProportions(
  weeks: readonly (number | null)[],
  weight: number,
): Map<number, bigint> | null {
  const out = new Map<number, bigint>();
  let sum = 0n;
  for (let i = 0; i < weeks.length; i++) {
    const n = weeks[i];
    if (n == null || n === 0) continue;
    const p = shareToProp(n, weight);
    if (p == null) return null;
    out.set(i + 1, p);
    sum += p;
  }
  const first = [...out.keys()][0];
  if (first == null) return out;
  const fixed = (out.get(first) ?? 0n) + (FULL - sum);
  if (fixed <= 0n) return null;
  out.set(first, fixed);
  return out;
}

function numberOrNull(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function footerNumbers(
  ts: TsSheet,
  which: "plan" | "cumulative",
): (number | null)[] | null {
  const f = ts[which];
  if (!f) return null;
  const vals = f.weeks.map((c) =>
    c?.kind === "number" ? numberOrNull(Number(c.raw)) : null,
  );
  return vals.some((v) => v != null) ? vals : null;
}

export function analyzeScheduleWorkbook(
  book: XlsxWorkbook,
  meta: { fileName: string; sha256: string; sheet?: string | null },
  rows: readonly RabRow[],
  basis: ScheduleBasis,
  calendar: ContractCalendar,
): { analysis: ScheduleImportAnalysis; entries: ScheduleEntries | null } {
  const issues: ImportIssue[] = [];
  const scheduleSheets = book.sheetNames.filter((n) =>
    isScheduleSheet(book.sheet(n)),
  );
  const W = calendar.weeks.length;
  const base = {
    fileName: meta.fileName,
    sha256: meta.sha256,
    scheduleSheets,
    calendarWeeks: W,
  };
  const done = (
    rest: Omit<
      ScheduleImportAnalysis,
      keyof typeof base | "issues" | "errorCount" | "warningCount"
    >,
    entries: ScheduleEntries | null,
  ) => {
    const errors = issues.filter((i) => i.level === "error");
    const warnings = issues.filter((i) => i.level === "warning");
    return {
      analysis: {
        ...base,
        ...rest,
        issues: [...errors, ...warnings].slice(0, MAX_LISTED),
        errorCount: errors.length,
        warningCount: warnings.length,
      },
      entries: errors.length ? null : entries,
    };
  };
  const empty = {
    sheet: null,
    tsWeeks: null,
    mapping: [],
    items: 0,
    comparison: null,
    maxDifference: null,
    ready: false,
  };

  if (!basis.valid) {
    issues.push({
      level: "error",
      sheet: "-",
      cell: null,
      value: null,
      problem: "RAB tersimpan belum valid atau nilai pekerjaan nol",
      hint: "Lengkapi dan simpan RAB terlebih dahulu, lalu impor jadwal.",
    });
    return done(empty, null);
  }
  const chosen =
    meta.sheet && scheduleSheets.includes(meta.sheet)
      ? meta.sheet
      : scheduleSheets[0];
  if (!chosen) {
    issues.push({
      level: "error",
      sheet: book.sheetNames[0] ?? "-",
      cell: null,
      value: null,
      problem: "Sheet TS tidak ditemukan",
      hint: "Gunakan sheet jadwal dengan header NO, URAIAN PEKERJAAN dan kolom Mg 1, Mg 2, …",
    });
    return done(empty, null);
  }
  const ts = readTsSheet(book.sheet(chosen), issues);
  if (!ts) return done({ ...empty, sheet: chosen }, null);

  const tsWeeks = ts.weekCols.length;
  const mapping: WeekMapping[] =
    tsWeeks === W
      ? calendar.weeks.map((w, i) => ({
          week: w.n,
          column: ts.weekCols[i] ?? "",
          start: w.start,
          end: w.end,
          partial: w.partial,
        }))
      : [];
  if (tsWeeks !== W)
    issues.push({
      level: "error",
      sheet: chosen,
      cell: null,
      value: `${tsWeeks} minggu`,
      problem: `Jumlah minggu TS (${tsWeeks}) berbeda dengan kalender kontrak (${W} minggu, ${calendar.start} s/d ${calendar.end})`,
      hint: "Samakan tanggal mulai dan selesai kontrak dengan TS, atau sesuaikan kolom minggu TS.",
    });

  const paths = codePaths(rows);
  const byPath = new Map<string, RabRow>();
  for (const r of rows)
    if (r.kind === "item")
      byPath.set((paths.get(r.id) ?? r.code).toUpperCase(), r);

  const schedule = new Map<string, ReadonlyMap<number, Cell>>();
  const seen = new Set<string>();
  let items = 0;
  for (const line of ts.items) {
    const key = line.path.toUpperCase();
    const row = byPath.get(key);
    if (!row) {
      issues.push({
        level: "error",
        sheet: chosen,
        cell: `${ts.noCol}${line.row}`,
        value: line.path,
        problem: `Pekerjaan ${line.path} tidak ada di RAB tersimpan`,
        hint: "Samakan nomor pekerjaan TS dengan RAB proyek ini.",
      });
      continue;
    }
    if (seen.has(key)) {
      issues.push({
        level: "error",
        sheet: chosen,
        cell: `${ts.noCol}${line.row}`,
        value: line.path,
        problem: `Pekerjaan ${line.path} muncul lebih dari sekali di TS`,
        hint: "Hapus baris ganda pada sheet TS.",
      });
      continue;
    }
    seen.add(key);
    const checked = checkTsLine(ts, line, issues);
    if (!checked) continue;
    const dbWeight = itemWeight(basis, row.id);
    const required = (basis.value.get(row.id) ?? 0n) > 0n;
    if (dbWeight != null && checked.weight > 0) {
      const db = Number(dbWeight) / 10 ** PROP_DP;
      if (
        Math.abs(db - checked.weight) >
        WEIGHT_TOLERANCE * Math.max(db, 1e-12)
      )
        issues.push({
          level: "warning",
          sheet: chosen,
          cell: `${ts.weightCol}${line.row}`,
          value: `${checked.weight}`,
          problem: `Bobot Excel ${line.path} berbeda dengan bobot RAB tersimpan (${db.toFixed(6)}%)`,
          hint: "Jadwal disimpan sebagai proporsi progres item; bobot proyek dihitung dari RAB tersimpan.",
        });
    }
    if (checked.weight === 0) {
      if (required)
        issues.push({
          level: "error",
          sheet: chosen,
          cell: `${ts.weightCol}${line.row}`,
          value: "0",
          problem: `Pekerjaan ${line.path} bernilai di RAB tetapi berbobot nol di TS`,
          hint: "Periksa bobot pekerjaan pada sheet TS.",
        });
      continue;
    }
    if (tsWeeks !== W) continue;
    const props = itemProportions(checked.weeks, checked.weight);
    if (!props) {
      issues.push({
        level: "error",
        sheet: chosen,
        cell: `${ts.weightCol}${line.row}`,
        value: `${checked.weight}`,
        problem: `Target ${line.path} tidak dapat dikonversi ke progres item`,
        hint: "Periksa bobot dan target minggunya.",
      });
      continue;
    }
    schedule.set(
      row.id,
      new Map([...props].map(([w, p]) => [w, { kind: "ok", p } as Cell])),
    );
    items++;
  }
  for (const [key, r] of byPath) {
    if (seen.has(key)) continue;
    issues.push({
      level: "error",
      sheet: chosen,
      cell: null,
      value: paths.get(r.id) ?? r.code,
      problem: `Target tidak lengkap: pekerjaan ${paths.get(r.id) ?? r.code} belum ada di TS`,
      hint: "Tambahkan baris pekerjaan beserta bobot mingguannya pada sheet TS.",
    });
  }

  const s: Schedule = schedule;
  const summary = summarize(basis, s, W);
  const excelPlan = footerNumbers(ts, "plan");
  const excelCum = footerNumbers(ts, "cumulative");
  let comparison: PlanComparison[] | null = null;
  let maxDifference: number | null = null;
  if (tsWeeks === W && summary.weekly && summary.cumulative) {
    comparison = calendar.weeks.map((w, i) => ({
      week: w.n,
      plan: (summary.weekly?.[i] ?? 0n).toString(),
      cumulative: (summary.cumulative?.[i] ?? 0n).toString(),
      excelPlan: excelPlan?.[i] ?? null,
      excelCumulative: excelCum?.[i] ?? null,
    }));
    for (const c of comparison)
      for (const [mine, excel] of [
        [c.plan, c.excelPlan],
        [c.cumulative, c.excelCumulative],
      ] as const)
        if (excel != null) {
          const d = Math.abs(Number(mine) / 10 ** PROP_DP - excel);
          maxDifference = Math.max(maxDifference ?? 0, d);
        }
    if (maxDifference != null && maxDifference > PLAN_TOLERANCE)
      issues.push({
        level: "warning",
        sheet: chosen,
        cell: null,
        value: null,
        problem: `Rencana hasil hitung berbeda dengan angka Excel hingga ${maxDifference.toFixed(4)} poin`,
        hint: "Periksa tabel pembanding; angka SIMP dihitung dari RAB tersimpan dengan presisi penuh.",
      });
  }

  return done(
    {
      sheet: chosen,
      tsWeeks,
      mapping,
      items,
      comparison,
      maxDifference,
      ready: summary.ready,
    },
    serializeSchedule(s),
  );
}
