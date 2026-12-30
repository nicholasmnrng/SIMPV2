/**
 * Format Excel kantor (IM-01): sheet RAB berheader NO, URAIAN PEKERJAAN, SAT,
 * VOLUME, HARGA SATUAN (mis. M1) dan sheet TS berisi bobot per minggu ("Mg n").
 * Kolom dikenali dari header, bukan alamat tetap. Semua temuan menunjuk sel
 * (IM-02); impor ditolak seluruhnya bila ada satu kesalahan.
 */
import type {
  CellValue,
  XlsxSheet,
  XlsxWorkbook,
} from "@/shared/xlsx/read-xlsx";
import { columnIndex, columnName } from "@/shared/xlsx/read-xlsx";
import { codePaths, validateRab } from "../calc";
import { PRICE_DP, VOLUME_DP } from "../decimal";
import type { RabField, RabRow } from "../types";
import {
  cellText,
  classifyCode,
  codeText,
  headerLabel,
  isNumberingRow,
  isTotalLabel,
  numericCell,
  plainNumber,
  toInputText,
} from "./cells";
import type {
  ImportAnalysis,
  ImportIssue,
  RabSheetResult,
  ScheduleCheck,
} from "./types";

/** Batas baris RAB satu impor (sama dengan batas save_rab). */
export const MAX_IMPORT_ROWS = 5000;
/** Temuan yang dikirim ke pratinjau; sisanya dihitung saja. */
export const MAX_LISTED_ISSUES = 200;
const HEADER_SCAN_ROWS = 60;
export const HEADER_BLOCK = 3;

export type Issues = ImportIssue[];

export function cellsOf(sheet: XlsxSheet, row: number): Map<string, CellValue> {
  return sheet.rows.get(row) ?? new Map();
}

function rowNumbers(sheet: XlsxSheet): number[] {
  return [...sheet.rows.keys()].sort((a, b) => a - b);
}

export function shown(v: CellValue | undefined): string {
  const t = cellText(v);
  return t === "" ? "(kosong)" : t;
}

export interface HeaderInfo {
  row: number;
  /** Kolom label header. */
  no: number;
  description: number;
  unit: number | null;
  volume: number | null;
  price: number | null;
  total: number | null;
  /** Kolom "Mg n" (TS) berurutan. */
  weeks: number[];
  /** Semua kolom berlabel dalam blok header (untuk batas kolom data). */
  labelled: number[];
}

/** Cari baris header (NO + URAIAN) dan kolom berlabel di blok header. */
export function findHeader(sheet: XlsxSheet): HeaderInfo | null {
  for (const r of rowNumbers(sheet)) {
    if (r > HEADER_SCAN_ROWS) break;
    const cells = cellsOf(sheet, r);
    let no: number | null = null;
    let description: number | null = null;
    for (const [col, v] of cells) {
      const label = headerLabel(v);
      if (label === "NO" || label === "NOMOR") no = columnIndex(col);
      else if (label.startsWith("URAIAN")) description = columnIndex(col);
    }
    if (no == null || description == null) continue;
    const info: HeaderInfo = {
      row: r,
      no,
      description,
      unit: null,
      volume: null,
      price: null,
      total: null,
      weeks: [],
      labelled: [],
    };
    const totals: number[] = [];
    for (let rr = r; rr < r + HEADER_BLOCK; rr++) {
      for (const [col, v] of cellsOf(sheet, rr)) {
        const c = columnIndex(col);
        const label = headerLabel(v);
        if (!label) continue;
        info.labelled.push(c);
        if (label === "SAT" || label === "SATUAN") info.unit ??= c;
        else if (label.startsWith("VOLUME")) info.volume ??= c;
        else if (label.includes("HARGA SATUAN")) info.price ??= c;
        else if (label.includes("JUMLAH HARGA")) totals.push(c);
        else if (/^(MG|MINGGU)\s*\d+$/.test(label)) info.weeks.push(c);
      }
    }
    info.total =
      info.price == null
        ? null
        : (totals.sort((a, b) => a - b).find((c) => c > (info.price ?? 0)) ??
          null);
    info.weeks.sort((a, b) => a - b);
    return info;
  }
  return null;
}

/** Kolom data dalam rentang [from, to) yang paling banyak terisi sesuai jenisnya. */
export function dataColumn(
  sheet: XlsxSheet,
  from: number,
  to: number,
  rows: readonly number[],
  numeric: boolean,
): number {
  let best = from;
  let bestCount = -1;
  for (let c = from; c < Math.max(to, from + 1); c++) {
    const col = columnName(c);
    let count = 0;
    for (const r of rows) {
      const v = cellsOf(sheet, r).get(col);
      if (!v) continue;
      if (numeric ? v.kind === "number" : v.kind === "text") count++;
    }
    if (count > bestCount) {
      best = c;
      bestCount = count;
    }
  }
  return best;
}

export function nextLabelled(h: HeaderInfo, col: number): number {
  return Math.min(...h.labelled.filter((c) => c > col), col + 8);
}

/** Baris setelah header sampai baris penutup (JUMLAH) atau akhir sheet. */
export function bodyRows(
  sheet: XlsxSheet,
  h: HeaderInfo,
  stopCols: readonly number[],
  isStop: (text: string) => boolean = isTotalLabel,
): { rows: number[]; stop: number | null } {
  const rows: number[] = [];
  for (const r of rowNumbers(sheet)) {
    if (r <= h.row) continue;
    const cells = cellsOf(sheet, r);
    const stop = stopCols.some((c) =>
      isStop(cellText(cells.get(columnName(c)))),
    );
    if (stop && !codeText(cells.get(columnName(h.no))))
      return { rows, stop: r };
    rows.push(r);
  }
  return { rows, stop: null };
}

interface ParsedLine {
  row: number;
  code: string;
  codeCell: CellValue | undefined;
  description: string;
  values: string[];
}

export function lines(
  sheet: XlsxSheet,
  rows: readonly number[],
  codeCol: number,
  descCols: readonly number[],
  allCols: readonly number[],
): ParsedLine[] {
  const out: ParsedLine[] = [];
  for (const r of rows) {
    const cells = cellsOf(sheet, r);
    const values = allCols.map((c) => cellText(cells.get(columnName(c))));
    if (values.every((v) => v === "")) continue;
    const whole = [...cells.entries()]
      .sort(([a], [b]) => columnIndex(a) - columnIndex(b))
      .map(([, v]) => cellText(v));
    if (isNumberingRow(whole)) continue;
    const codeCell = cells.get(columnName(codeCol));
    const description =
      descCols
        .map((c) => cellText(cells.get(columnName(c))))
        .find((t) => t !== "") ?? "";
    out.push({
      row: r,
      code: codeText(codeCell),
      codeCell,
      description,
      values,
    });
  }
  return out;
}

/** Susun hierarki dari kode (Romawi → huruf → angka). */
export function buildTree(
  sheetName: string,
  items: readonly ParsedLine[],
  codeColName: string,
  issues: Issues,
): {
  id: string;
  parentId: string | null;
  kind: RabRow["kind"];
  line: ParsedLine;
}[] {
  const out: {
    id: string;
    parentId: string | null;
    kind: RabRow["kind"];
    line: ParsedLine;
  }[] = [];
  let roman: string | null = null;
  let letter: string | null = null;
  let lastLetter: string | null = null;
  for (const line of items) {
    const id = `x${line.row}`;
    if (!line.code) {
      issues.push({
        level: "error",
        sheet: sheetName,
        cell: `${codeColName}${line.row}`,
        value: "(kosong)",
        problem: "Kode kosong",
        hint: "Isi nomor (angka untuk pekerjaan, huruf/Romawi untuk kelompok).",
      });
      continue;
    }
    if (line.code.includes(".")) {
      issues.push({
        level: "error",
        sheet: sheetName,
        cell: `${codeColName}${line.row}`,
        value: line.code,
        problem: "Kode memuat titik",
        hint: "Gunakan satu segmen per baris, mis. 1 di bawah kelompok A.",
      });
      continue;
    }
    const kind = classifyCode(line.code, {
      inGroup: roman != null,
      lastLetter,
    });
    if (kind === "tidak-dikenal") {
      issues.push({
        level: "error",
        sheet: sheetName,
        cell: `${codeColName}${line.row}`,
        value: line.code,
        problem: "Kode tidak dikenali",
        hint: "Gunakan angka Romawi (I, II), huruf (A, B) atau angka (1, 2).",
      });
      continue;
    }
    if (kind === "kelompok-1") {
      roman = id;
      letter = null;
      lastLetter = null;
      out.push({ id, parentId: null, kind: "kelompok", line });
    } else if (kind === "kelompok-2") {
      letter = id;
      lastLetter = line.code.toUpperCase();
      out.push({ id, parentId: roman, kind: "kelompok", line });
    } else {
      out.push({ id, parentId: letter ?? roman, kind: "item", line });
    }
  }
  return out;
}

const FIELD_HINT: Record<RabField, string> = {
  code: "Gunakan nomor urut yang belum dipakai di kelompok ini.",
  description: "Isi uraian pekerjaan.",
  unit: "Isi satuan, mis. m, m3, bh atau ls.",
  volume: "Isi volume kontrak berupa angka tidak negatif.",
  unitPrice: "Isi harga satuan berupa angka tidak negatif.",
};

/** Baca satu sheet RAB. Mengembalikan null bila sheet bukan format RAB. */
export function parseRabSheet(
  sheet: XlsxSheet,
  issues: Issues,
): RabSheetResult | null {
  const h = findHeader(sheet);
  if (!h || h.unit == null || h.volume == null || h.price == null) return null;
  const descTo = Math.min(h.unit, nextLabelled(h, h.description));
  const stopCols = [h.no, ...range(h.description, descTo)];
  const body = bodyRows(sheet, h, stopCols);
  const dataRows = body.rows.filter((r) => r > h.row + 1);

  const col = {
    code: h.no,
    description: dataColumn(sheet, h.description, descTo, dataRows, false),
    unit: dataColumn(sheet, h.unit, nextLabelled(h, h.unit), dataRows, false),
    volume: dataColumn(
      sheet,
      h.volume,
      nextLabelled(h, h.volume),
      dataRows,
      true,
    ),
    unitPrice: dataColumn(
      sheet,
      h.price,
      nextLabelled(h, h.price),
      dataRows,
      true,
    ),
  };
  const columns: Record<RabField, string> = {
    code: columnName(col.code),
    description: columnName(col.description),
    unit: columnName(col.unit),
    volume: columnName(col.volume),
    unitPrice: columnName(col.unitPrice),
  };
  const totalCol =
    h.total == null
      ? null
      : dataColumn(sheet, h.total, nextLabelled(h, h.total), dataRows, true);

  const parsed = lines(
    sheet,
    body.rows,
    col.code,
    range(h.description, descTo),
    [
      col.code,
      ...range(h.description, descTo),
      col.unit,
      col.volume,
      col.unitPrice,
    ],
  );
  const tree = buildTree(sheet.name, parsed, columns.code, issues);
  if (tree.length > MAX_IMPORT_ROWS) {
    issues.push({
      level: "error",
      sheet: sheet.name,
      cell: null,
      value: String(tree.length),
      problem: `RAB lebih dari ${MAX_IMPORT_ROWS} baris`,
      hint: "Pisahkan berkas atau hubungi pengelola aplikasi.",
    });
  }

  const cellIssues = new Map<string, ImportIssue>();
  const addIssue = (i: ImportIssue) => {
    const key = i.cell ?? `${i.problem}:${cellIssues.size}`;
    if (!cellIssues.has(key)) cellIssues.set(key, i);
  };
  const rows: RabRow[] = [];
  const excelRows: number[] = [];
  for (const t of tree) {
    const cells = cellsOf(sheet, t.line.row);
    const at = (c: string) => `${c}${t.line.row}`;
    const unitCell = cells.get(columns.unit);
    const volCell = cells.get(columns.volume);
    const priceCell = cells.get(columns.unitPrice);
    const row: RabRow = {
      id: t.id,
      parentId: t.parentId,
      kind: t.kind,
      code: t.line.code,
      description: t.line.description,
      unit: "",
      volume: "",
      unitPrice: "",
    };
    if (t.kind === "kelompok") {
      for (const [field, v] of [
        ["volume", volCell],
        ["unitPrice", priceCell],
      ] as const) {
        if (v && cellText(v) !== "")
          addIssue({
            level: "error",
            sheet: sheet.name,
            cell: at(columns[field]),
            value: shown(v),
            problem: "Baris kelompok berisi angka",
            hint: "Kelompok hanya menjumlahkan anak. Kosongkan sel ini atau beri nomor pekerjaan.",
          });
      }
    } else {
      row.unit = cellText(unitCell);
      for (const [field, v, dp, label] of [
        ["volume", volCell, VOLUME_DP, "Volume"],
        ["unitPrice", priceCell, PRICE_DP, "Harga satuan"],
      ] as const) {
        const n = numericCell(v, dp, label);
        if (!n.ok) {
          addIssue({
            level: "error",
            sheet: sheet.name,
            cell: at(columns[field]),
            value: shown(v),
            problem: n.problem,
            hint: n.hint,
          });
          row[field] = cellText(v) || "";
          continue;
        }
        row[field] = toInputText(n.plain);
        if (n.roundedFrom)
          addIssue({
            level: "warning",
            sheet: sheet.name,
            cell: at(columns[field]),
            value: toInputText(n.roundedFrom),
            problem: `Dibulatkan ke ${dp} desimal menjadi ${toInputText(n.plain)}`,
            hint: "Periksa bila angka asli memang lebih presisi.",
          });
      }
    }
    rows.push(row);
    excelRows.push(t.line.row);
  }

  // Aturan editor dipakai ulang: kode ganda, uraian/satuan kosong, angka tidak sah.
  const validation = validateRab(rows);
  const paths = codePaths(rows);
  rows.forEach((r, i) => {
    const issuesOf = validation.errors.get(r.id);
    const excelRow = excelRows[i] ?? 0;
    if (issuesOf) {
      for (const [field, message] of Object.entries(issuesOf) as [
        RabField,
        string,
      ][]) {
        let problem = message.replace(/\.$/, "");
        if (field === "code" && message.startsWith("Kode ganda")) {
          const twin = rows.findIndex(
            (o) =>
              o.id !== r.id &&
              o.parentId === r.parentId &&
              o.code.trim().toUpperCase() === r.code.trim().toUpperCase(),
          );
          const parent = r.parentId ? paths.get(r.parentId) : null;
          problem = `Kode ganda “${r.code}”${parent ? ` di ${parent}` : ""}, sama dengan baris ${excelRows[twin] ?? "lain"}`;
        }
        addIssue({
          level: "error",
          sheet: sheet.name,
          cell: `${columns[field]}${excelRow}`,
          value: shown(cellsOf(sheet, excelRow).get(columns[field])),
          problem,
          hint: FIELD_HINT[field],
        });
      }
    }
    const warning = validation.warnings.get(r.id);
    if (warning)
      addIssue({
        level: "warning",
        sheet: sheet.name,
        cell: `${columns.code}${excelRow}`,
        value: r.code,
        problem: warning.replace(/\.$/, ""),
        hint:
          r.kind === "kelompok"
            ? "Tambahkan pekerjaan atau hapus kelompok kosong."
            : "Pastikan volume nol memang disengaja.",
      });
  });
  issues.push(...cellIssues.values());

  let excelTotal: string | null = null;
  let excelTotalCell: string | null = null;
  if (body.stop != null && totalCol != null) {
    const v = cellsOf(sheet, body.stop).get(columnName(totalCol));
    if (v?.kind === "number") {
      excelTotal = plainNumber(Number(v.raw));
      excelTotalCell = `${columnName(totalCol)}${body.stop}`;
    }
  }
  return {
    sheet: sheet.name,
    headerRow: h.row,
    columns,
    rows,
    excelRows,
    excelTotal,
    excelTotalCell,
  };
}

export function range(from: number, to: number): number[] {
  const out: number[] = [];
  for (let c = from; c < to; c++) out.push(c);
  return out;
}

/** Sheet jadwal (TS): kolom "Mg n" tanpa harga satuan. */
export function isScheduleSheet(sheet: XlsxSheet): boolean {
  const h = findHeader(sheet);
  return Boolean(h && h.weeks.length > 0 && h.price == null);
}

/** Baris ringkasan di bawah tabel TS (rencana, kumulatif, realisasi, deviasi). */
function isScheduleFooter(text: string): boolean {
  return (
    isTotalLabel(text) ||
    /^(RENCANA|KOMULATIF|KUMULATIF|REALISASI|DEVIASI)\b/i.test(text.trim())
  );
}

/** Toleransi relatif jumlah bobot mingguan terhadap bobot item (galat double Excel). */
const TARGET_TOLERANCE = 1e-9;

/** Satu pekerjaan pada sheet TS (kode lengkap dan sel bobot per minggu). */
export interface TsLine {
  path: string;
  row: number;
  weight: CellValue | undefined;
  /** Sel minggu ke-1..n (urutan kolom "Mg n"). */
  weeks: (CellValue | undefined)[];
}

/** Baris ringkasan TS (rencana atau kumulatif rencana) per minggu. */
export interface TsFooter {
  row: number;
  weeks: (CellValue | undefined)[];
}

export interface TsSheet {
  sheet: string;
  noCol: string;
  weightCol: string;
  /** Kolom Excel minggu ke-1..n, mis. ["F", "G", …]. */
  weekCols: string[];
  items: TsLine[];
  plan: TsFooter | null;
  cumulative: TsFooter | null;
}

/** Nomor minggu dari label header "Mg n" / "Minggu n". */
function weekLabelNumber(sheet: XlsxSheet, h: HeaderInfo, col: number) {
  const name = columnName(col);
  for (let rr = h.row; rr < h.row + HEADER_BLOCK; rr++) {
    const m = /^(?:MG|MINGGU)\s*(\d+)$/.exec(
      headerLabel(cellsOf(sheet, rr).get(name)),
    );
    if (m) return Number(m[1]);
  }
  return null;
}

/**
 * Baca sheet TS: hierarki dari kode, bobot pekerjaan dan sel minggu, serta
 * baris RENCANA dan KUMULATIF RENCANA bila ada (pembanding Excel, PR-03).
 * Kesalahan struktur (kode, urutan minggu) masuk ke issues.
 */
export function readTsSheet(sheet: XlsxSheet, issues: Issues): TsSheet | null {
  const h = findHeader(sheet);
  if (!h || h.weeks.length === 0) return null;
  const firstWeek = h.weeks[0] ?? 0;
  const weightCol = firstWeek - 1;
  const descCols = range(h.description, weightCol);
  h.weeks.forEach((c, i) => {
    const n = weekLabelNumber(sheet, h, c);
    if (n !== i + 1)
      issues.push({
        level: "error",
        sheet: sheet.name,
        cell: `${columnName(c)}${h.row}`,
        value: n == null ? null : `Mg ${n}`,
        problem: "Kolom minggu TS tidak berurutan",
        hint: `Urutkan kolom minggu mulai Mg 1; kolom ke-${i + 1} seharusnya Mg ${i + 1}.`,
      });
  });
  const body = bodyRows(sheet, h, [h.no, ...descCols], isScheduleFooter);
  const dataRows = body.rows.filter((r) => r > h.row + 1);
  const descCol = dataColumn(sheet, h.description, weightCol, dataRows, false);
  const parsed = lines(
    sheet,
    body.rows,
    h.no,
    [descCol],
    [h.no, descCol, weightCol, ...h.weeks],
  ).filter(
    // Baris tanggal/label di bawah header tidak berkode dan tidak beruraian.
    (l) => l.code !== "" || l.description !== "",
  );
  const localIssues: Issues = [];
  const tree = buildTree(sheet.name, parsed, columnName(h.no), localIssues);
  issues.push(...localIssues);

  const tsRows: RabRow[] = tree.map((t) => ({
    id: t.id,
    parentId: t.parentId,
    kind: t.kind,
    code: t.line.code,
    description: t.line.description,
    unit: "",
    volume: "",
    unitPrice: "",
  }));
  const tsPaths = codePaths(tsRows);
  const weekCols = h.weeks.map((c) => columnName(c));
  const weightName = columnName(weightCol);
  const items: TsLine[] = tree
    .filter((t) => t.kind === "item")
    .map((t) => {
      const cells = cellsOf(sheet, t.line.row);
      return {
        path: tsPaths.get(t.id) ?? t.line.code,
        row: t.line.row,
        weight: cells.get(weightName),
        weeks: weekCols.map((c) => cells.get(c)),
      };
    });

  let plan: TsFooter | null = null;
  let cumulative: TsFooter | null = null;
  for (const r of rowNumbers(sheet)) {
    if (r <= (body.stop ?? body.rows.at(-1) ?? h.row) - 1) continue;
    const cells = cellsOf(sheet, r);
    const label = descCols
      .map((c) => headerLabel(cells.get(columnName(c))))
      .find((t) => t !== "");
    if (!label) continue;
    const footer = { row: r, weeks: weekCols.map((c) => cells.get(c)) };
    if (/^(KOMULATIF|KUMULATIF)\s+RENCANA/.test(label)) cumulative ??= footer;
    else if (/^RENCANA/.test(label)) plan ??= footer;
  }
  return {
    sheet: sheet.name,
    noCol: columnName(h.no),
    weightCol: weightName,
    weekCols,
    items,
    plan,
    cumulative,
  };
}

/** Angka sel TS; null = kosong; NaN = bukan angka. */
export function tsNumber(v: CellValue | undefined): number | null {
  if (!v || cellText(v) === "") return null;
  return v.kind === "number" ? Number(v.raw) : NaN;
}

/**
 * Periksa target TS: setiap pekerjaan RAB punya baris TS dan jumlah bobot
 * mingguannya tepat sama dengan bobot item (100% progres item). Penyimpanan
 * jadwal dan pemetaan tanggal dilakukan dari halaman Jadwal (T05).
 */
export function checkScheduleSheet(
  sheet: XlsxSheet,
  rab: RabSheetResult,
  issues: Issues,
): ScheduleCheck | null {
  const ts = readTsSheet(sheet, issues);
  if (!ts) return null;
  const rabPaths = codePaths(rab.rows);
  const rabItems = new Map<string, RabRow>();
  for (const r of rab.rows)
    if (r.kind === "item")
      rabItems.set((rabPaths.get(r.id) ?? "").toUpperCase(), r);

  const seen = new Set<string>();
  let checked = 0;
  for (const line of ts.items) {
    const key = line.path.toUpperCase();
    if (!rabItems.has(key)) {
      issues.push({
        level: "error",
        sheet: sheet.name,
        cell: `${ts.noCol}${line.row}`,
        value: line.path,
        problem: `Pekerjaan ${line.path} tidak ada di RAB`,
        hint: "Samakan nomor pekerjaan TS dengan sheet RAB.",
      });
      continue;
    }
    seen.add(key);
    checked++;
    checkTsLine(ts, line, issues);
  }
  for (const [key, r] of rabItems) {
    if (seen.has(key)) continue;
    issues.push({
      level: "error",
      sheet: sheet.name,
      cell: null,
      value: rabPaths.get(r.id) ?? r.code,
      problem: `Target tidak lengkap: pekerjaan ${rabPaths.get(r.id) ?? r.code} belum ada di TS`,
      hint: "Tambahkan baris pekerjaan beserta bobot mingguannya pada sheet TS.",
    });
  }
  return { sheet: sheet.name, weeks: ts.weekCols.length, items: checked };
}

/**
 * Periksa satu baris TS (U01): bobot sah, sel minggu angka tidak negatif dan
 * jumlahnya tepat bobot pekerjaan (100% progres item, toleransi galat double).
 * Mengembalikan bobot dan nilai minggu bila sah, selain itu null.
 */
export function checkTsLine(
  ts: TsSheet,
  line: TsLine,
  issues: Issues,
): { weight: number; weeks: (number | null)[] } | null {
  const weight = tsNumber(line.weight) ?? NaN;
  if (!Number.isFinite(weight) || weight < 0) {
    issues.push({
      level: "error",
      sheet: ts.sheet,
      cell: `${ts.weightCol}${line.row}`,
      value: shown(line.weight),
      problem: "Bobot pekerjaan kosong atau tidak sah",
      hint: "Isi bobot (%) pekerjaan pada sheet TS.",
    });
    return null;
  }
  let sum = 0;
  let bad = false;
  const weeks = line.weeks.map((v, i) => {
    const n = tsNumber(v);
    if (n == null) return null;
    if (!Number.isFinite(n) || n < 0) {
      bad = true;
      issues.push({
        level: "error",
        sheet: ts.sheet,
        cell: `${ts.weekCols[i]}${line.row}`,
        value: shown(v),
        problem: Number.isFinite(n)
          ? "Target minggu negatif"
          : "Target minggu bukan angka",
        hint: "Isi bobot minggu berupa angka tidak negatif atau kosongkan.",
      });
      return null;
    }
    sum += n;
    return n;
  });
  if (bad) return null;
  if (weight === 0) {
    if (sum > 0) {
      issues.push({
        level: "error",
        sheet: ts.sheet,
        cell: `${ts.weightCol}${line.row}`,
        value: "0",
        problem: `Pekerjaan ${line.path} berbobot nol tetapi dijadwalkan`,
        hint: "Periksa bobot atau kosongkan target minggunya.",
      });
      return null;
    }
    return { weight, weeks };
  }
  if (Math.abs(sum - weight) > TARGET_TOLERANCE * weight) {
    const pct = (sum / weight) * 100;
    const label = new Intl.NumberFormat("id-ID", {
      maximumFractionDigits: 2,
    }).format(pct);
    const first = ts.weekCols[0] ?? "";
    const last = ts.weekCols.at(-1) ?? first;
    issues.push({
      level: "error",
      sheet: ts.sheet,
      cell: `${ts.weightCol}${line.row}`,
      value: `${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 6 }).format(weight)}%`,
      problem:
        pct < 100
          ? `Target pekerjaan ${line.path} baru ${label}% (harus 100%)`
          : `Target pekerjaan ${line.path} melebihi 100% (${label}%)`,
      hint: `Sesuaikan bobot minggu ${first}${line.row}:${last}${line.row} agar jumlahnya sama dengan bobot pekerjaan.`,
    });
    return null;
  }
  return { weight, weeks };
}

/**
 * Analisis workbook: pilih sheet RAB (diminta atau pertama), baca RAB, lalu
 * periksa sheet TS bila ada. Berkas hanya TS ditolak dengan petunjuk (IM-01).
 */
export function analyzeWorkbook(
  book: XlsxWorkbook,
  meta: { fileName: string; sha256: string; sheet?: string | null },
): ImportAnalysis {
  const issues: Issues = [];
  const rabSheets: string[] = [];
  const scheduleSheets: string[] = [];
  for (const name of book.sheetNames) {
    const sheet = book.sheet(name);
    const h = findHeader(sheet);
    if (!h) continue;
    if (h.unit != null && h.volume != null && h.price != null)
      rabSheets.push(name);
    else if (isScheduleSheet(sheet)) scheduleSheets.push(name);
  }

  let rab: RabSheetResult | null = null;
  let schedule: ScheduleCheck | null = null;
  const chosen =
    meta.sheet && rabSheets.includes(meta.sheet) ? meta.sheet : rabSheets[0];
  if (!chosen) {
    issues.push(
      scheduleSheets.length
        ? {
            level: "error",
            sheet: scheduleSheets[0] ?? "TS",
            cell: null,
            value: null,
            problem: "Berkas hanya memuat jadwal (TS) tanpa volume dan harga",
            hint: "Unggah file RAB pendamping (sheet berisi SAT, VOLUME dan HARGA SATUAN) atau isi RAB secara manual.",
          }
        : {
            level: "error",
            sheet: book.sheetNames[0] ?? "-",
            cell: null,
            value: null,
            problem: "Format RAB kantor tidak ditemukan",
            hint: "Gunakan sheet dengan header NO, URAIAN PEKERJAAN, SAT, VOLUME dan HARGA SATUAN.",
          },
    );
  } else {
    rab = parseRabSheet(book.sheet(chosen), issues);
    if (rab && rab.rows.length === 0)
      issues.push({
        level: "error",
        sheet: chosen,
        cell: null,
        value: null,
        problem: "Sheet RAB tidak berisi pekerjaan",
        hint: "Periksa baris di bawah header NO, URAIAN PEKERJAAN.",
      });
    const ts = scheduleSheets[0];
    if (rab && ts) schedule = checkScheduleSheet(book.sheet(ts), rab, issues);
  }

  const errors = issues.filter((i) => i.level === "error");
  const warnings = issues.filter((i) => i.level === "warning");
  return {
    fileName: meta.fileName,
    sha256: meta.sha256,
    rabSheets,
    scheduleSheets,
    rab,
    schedule,
    issues: [...errors, ...warnings].slice(0, MAX_LISTED_ISSUES),
    errorCount: errors.length,
    warningCount: warnings.length,
  };
}
