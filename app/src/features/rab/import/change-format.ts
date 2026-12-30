/**
 * CC-03 • Tabel perubahan pekerjaan dari Excel: NO, URAIAN PEKERJAAN, SAT,
 * VOLUME (lama), TAMBAH, KURANG, AKHIR, HARGA SATUAN dan HARGA SATUAN BARU.
 * Contoh berkas CCO kantor belum tersedia (K5), jadi kolom dikenali dari header
 * dan setiap angka lama wajib cocok dengan kontrak dasar. Satu kesalahan
 * membatalkan seluruh impor (IM-02).
 */
import type {
  CellValue,
  XlsxSheet,
  XlsxWorkbook,
} from "@/shared/xlsx/read-xlsx";
import { columnIndex, columnName } from "@/shared/xlsx/read-xlsx";
import { codePaths } from "../calc";
import { parseDecimal, PRICE_DP, VOLUME_DP } from "../decimal";
import type { RabRow } from "../types";
import {
  cellText,
  headerLabel,
  numericCell,
  plainToScaled,
  toInputText,
} from "./cells";
import {
  bodyRows,
  buildTree,
  cellsOf,
  dataColumn,
  findHeader,
  HEADER_BLOCK,
  type HeaderInfo,
  lines,
  MAX_LISTED_ISSUES,
  nextLabelled,
  range,
  shown,
} from "./office-format";
import type { ImportIssue } from "./types";

export interface ChangeImport {
  fileName: string;
  sheet: string;
  /** Isian perubahan per pekerjaan kontrak dasar. */
  edits: Record<
    string,
    { add: string; reduce: string; price: string; removed: false }
  >;
  added: RabRow[];
  issues: ImportIssue[];
  errorCount: number;
}

type Field = "volume" | "add" | "reduce" | "final" | "price" | "newPrice";

const FIELD_LABEL: Record<Field, string> = {
  volume: "Volume lama",
  add: "Volume tambah",
  reduce: "Volume kurang",
  final: "Volume akhir",
  price: "Harga satuan",
  newPrice: "Harga satuan baru",
};

/** Kolom dari label header; label paling kiri yang dipakai. */
function changeColumns(
  sheet: XlsxSheet,
  h: HeaderInfo,
): Partial<Record<Field, number>> {
  const out: Partial<Record<Field, number>> = {};
  const labels: { col: number; label: string }[] = [];
  for (let r = h.row; r < h.row + HEADER_BLOCK; r++)
    for (const [col, v] of cellsOf(sheet, r)) {
      const label = headerLabel(v);
      if (label) labels.push({ col: columnIndex(col), label });
    }
  labels.sort((a, b) => a.col - b.col);
  for (const { col, label } of labels) {
    if (label.includes("JUMLAH") || label.includes("NILAI")) continue;
    if (label.includes("HARGA SATUAN")) {
      if (/BARU|AKHIR/.test(label)) out.newPrice ??= col;
      else out.price ??= col;
    } else if (label.includes("TAMBAH")) out.add ??= col;
    else if (label.includes("KURANG")) out.reduce ??= col;
    else if (/AKHIR|MENJADI|VOLUME BARU/.test(label)) out.final ??= col;
    else if (/^VOLUME|^(LAMA|AWAL)$/.test(label)) out.volume ??= col;
  }
  return out;
}

const blank = (v: CellValue | undefined) => /^-?$/.test(cellText(v));

export function analyzeChangeWorkbook(
  book: XlsxWorkbook,
  fileName: string,
  base: readonly RabRow[],
  newId: () => string,
): ChangeImport | null {
  for (const name of book.sheetNames) {
    const sheet = book.sheet(name);
    const h = findHeader(sheet);
    if (!h || h.unit == null) continue;
    const cols = changeColumns(sheet, h);
    if (cols.volume == null || cols.add == null || cols.reduce == null)
      continue;
    return parseChangeSheet(sheet, h, h.unit, cols, fileName, base, newId);
  }
  return null;
}

function parseChangeSheet(
  sheet: XlsxSheet,
  h: HeaderInfo,
  unitCol: number,
  cols: Partial<Record<Field, number>>,
  fileName: string,
  base: readonly RabRow[],
  newId: () => string,
): ChangeImport {
  const issues: ImportIssue[] = [];
  const descCols = range(
    h.description,
    Math.min(unitCol, nextLabelled(h, h.description)),
  );
  const body = bodyRows(sheet, h, [h.no, ...descCols]);
  const dataRows = body.rows.filter((r) => r > h.row + 1);
  const at = (c: number, numeric: boolean) =>
    columnName(dataColumn(sheet, c, nextLabelled(h, c), dataRows, numeric));
  const unitName = at(unitCol, false);
  const names: Partial<Record<Field, string>> = {};
  for (const [f, c] of Object.entries(cols) as [Field, number][])
    names[f] = at(c, true);

  const parsed = lines(sheet, body.rows, h.no, descCols, [
    h.no,
    ...descCols,
    ...Object.values(names).map(columnIndex),
  ]);
  const tree = buildTree(sheet.name, parsed, columnName(h.no), issues);
  const treePaths = codePaths(
    tree.map((t) => ({
      id: t.id,
      parentId: t.parentId,
      kind: t.kind,
      code: t.line.code,
      description: t.line.description,
      unit: "",
      volume: "",
      unitPrice: "",
    })),
  );
  const key = (path: string | undefined) => (path ?? "").toUpperCase();
  const basePaths = codePaths(base);
  const byPath = new Map(base.map((r) => [key(basePaths.get(r.id)), r]));

  const edits: ChangeImport["edits"] = {};
  const added: RabRow[] = [];
  const seen = new Set<string>();
  for (const t of tree) {
    if (t.kind !== "item") continue;
    const row = t.line.row;
    const cells = cellsOf(sheet, row);
    const path = key(treePaths.get(t.id));
    const issue = (
      col: string | undefined,
      problem: string,
      hint: string,
      level: ImportIssue["level"] = "error",
    ) =>
      issues.push({
        level,
        sheet: sheet.name,
        cell: col ? `${col}${row}` : null,
        value: col ? shown(cells.get(col)) : null,
        problem,
        hint,
      });
    const codeCol = columnName(h.no);
    if (seen.has(path)) {
      issue(codeCol, `Kode ganda ${path}`, "Satu pekerjaan hanya satu baris.");
      continue;
    }
    seen.add(path);

    /** Skala dp; null = kosong; undefined = salah dan sudah dicatat. */
    const read = (f: Field, dp: number): bigint | null | undefined => {
      const col = names[f];
      const cell = col ? cells.get(col) : undefined;
      if (!col || blank(cell)) return null;
      const n = numericCell(cell, dp, FIELD_LABEL[f]);
      if (!n.ok) {
        issue(col, n.problem, n.hint);
        return undefined;
      }
      if (n.roundedFrom)
        issue(
          col,
          `Dibulatkan ke ${dp} desimal menjadi ${toInputText(n.plain)}`,
          "Periksa bila angka asli memang lebih presisi.",
          "warning",
        );
      return plainToScaled(n.plain, dp) ?? undefined;
    };
    const old = read("volume", VOLUME_DP);
    const add = read("add", VOLUME_DP);
    const reduce = read("reduce", VOLUME_DP);
    const final = read("final", VOLUME_DP);
    const price = read("price", PRICE_DP);
    const newPrice = read("newPrice", PRICE_DP);
    if (
      old === undefined ||
      add === undefined ||
      reduce === undefined ||
      final === undefined ||
      price === undefined ||
      newPrice === undefined
    )
      continue;
    const total = (old ?? 0n) + (add ?? 0n) - (reduce ?? 0n);
    if (total < 0n) {
      issue(
        names.reduce,
        "Pengurangan melebihi volume",
        "Periksa volume lama, tambah dan kurang.",
      );
      continue;
    }
    if (final !== null && final !== total) {
      issue(
        names.final,
        "Volume akhir tidak sama dengan lama + tambah − kurang",
        "Periksa angka pada baris ini.",
      );
      continue;
    }
    const unit = cellText(cells.get(unitName));
    const own = byPath.get(path);
    if (own?.kind === "item") {
      const baseVolume = parseDecimal(own.volume, VOLUME_DP);
      const basePrice = parseDecimal(own.unitPrice, PRICE_DP);
      if (old === null || !baseVolume.ok || old !== baseVolume.scaled) {
        issue(
          names.volume,
          `Volume lama berbeda dengan kontrak dasar (${own.volume} ${own.unit})`,
          "Gunakan volume kontrak yang menjadi dasar draf ini.",
        );
        continue;
      }
      if (price !== null && basePrice.ok && price !== basePrice.scaled) {
        issue(
          names.price,
          `Harga satuan berbeda dengan kontrak dasar (${own.unitPrice})`,
          "Tulis harga lama di kolom ini dan harga baru di kolom HARGA SATUAN BARU.",
        );
        continue;
      }
      if (unit && unit.toUpperCase() !== own.unit.toUpperCase()) {
        issue(
          unitName,
          `Satuan berbeda dengan kontrak dasar (${own.unit})`,
          "Pekerjaan dengan satuan lain dicatat sebagai pekerjaan baru berkode baru.",
        );
        continue;
      }
      if (
        t.line.description &&
        t.line.description.toUpperCase() !== own.description.toUpperCase()
      )
        issue(
          undefined,
          `Uraian ${path} berbeda dengan kontrak dasar`,
          `Uraian kontrak “${own.description}” dipertahankan.`,
          "warning",
        );
      const priceChanged =
        newPrice !== null && basePrice.ok && newPrice !== basePrice.scaled;
      if (add || reduce || priceChanged)
        edits[own.id] = {
          add: add ? inputText(add, VOLUME_DP) : "",
          reduce: reduce ? inputText(reduce, VOLUME_DP) : "",
          price: priceChanged ? inputText(newPrice, PRICE_DP) : "",
          removed: false,
        };
      continue;
    }
    // Pekerjaan baru di bawah kelompok yang sudah ada.
    const parent = t.parentId
      ? byPath.get(key(treePaths.get(t.parentId)))
      : undefined;
    const unitPrice = newPrice ?? price;
    if (own || (t.parentId && parent?.kind !== "kelompok")) {
      issue(
        codeCol,
        "Kelompok pekerjaan tidak ada di kontrak dasar",
        "Tempatkan pekerjaan baru di kelompok yang sudah ada.",
      );
      continue;
    }
    if (old) {
      issue(
        names.volume,
        "Pekerjaan tidak ada di kontrak dasar tetapi volume lamanya terisi",
        "Periksa kode, atau kosongkan volume lama untuk pekerjaan baru.",
      );
      continue;
    }
    if (!t.line.description || !unit || total === 0n || unitPrice === null) {
      issue(
        codeCol,
        "Pekerjaan baru belum lengkap",
        "Isi uraian, satuan, volume tambah dan harga satuan.",
      );
      continue;
    }
    added.push({
      id: newId(),
      parentId: parent?.id ?? null,
      kind: "item",
      code: t.line.code,
      description: t.line.description,
      unit,
      volume: inputText(total, VOLUME_DP),
      unitPrice: inputText(unitPrice, PRICE_DP),
    });
  }
  const errorCount = issues.filter((i) => i.level === "error").length;
  if (!errorCount && !Object.keys(edits).length && !added.length)
    issues.push({
      level: "warning",
      sheet: sheet.name,
      cell: null,
      value: null,
      problem: "Tidak ada perubahan volume atau harga",
      hint: "Isi kolom TAMBAH, KURANG atau HARGA SATUAN BARU.",
    });
  return {
    fileName,
    sheet: sheet.name,
    edits,
    added,
    issues: issues
      .toSorted((a, b) => (a.level < b.level ? -1 : a.level > b.level ? 1 : 0))
      .slice(0, MAX_LISTED_ISSUES),
    errorCount,
  };
}

/** Angka berskala menjadi teks isian ("1250,5"). */
function inputText(v: bigint, dp: number): string {
  const s = v.toString().padStart(dp + 1, "0");
  const frac = s.slice(-dp).replace(/0+$/, "");
  return frac ? `${s.slice(0, -dp)},${frac}` : s.slice(0, -dp);
}
