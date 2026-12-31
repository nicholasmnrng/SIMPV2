import { formatScaled, rescale } from "@/features/rab/decimal";
import { cellLine, wrapText } from "./metrics";

/*
 * Model lembar tunggal untuk Excel dan PDF (EX-01–EX-02). Templat menulis sel
 * dengan alamat yang sama seperti master; penulis Excel dan PDF membaca model
 * ini sehingga kop, garis, halaman dan angka keduanya selalu sama.
 */

export type Edge = "hair" | "thin" | "medium" | "double";

export interface Style {
  /** "tick" = tanda centang (Wingdings di Excel, digambar di PDF). */
  font?: "narrow" | "arial" | "tick";
  size?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  h?: "left" | "center" | "right";
  v?: "top" | "center" | "bottom";
  wrap?: boolean;
  /** Kecilkan huruf bila isi lebih lebar dari sel, agar tidak terpotong. */
  shrink?: boolean;
  indent?: number;
  fill?: string;
  color?: string;
  top?: Edge;
  right?: Edge;
  bottom?: Edge;
  left?: Edge;
  format?: NumberFormat;
}

/** dash: nol "-"; blank: nol kosong; zero: nol "0,00"; percent: pecahan ditampilkan persen. */
export type NumberFormat =
  | { kind: "integer" }
  | { kind: "dash" | "blank" | "zero" | "percent"; dp: number };

export type CellValue =
  | { text: string; formula?: string }
  /** Angka eksak n ÷ 10^dp; rumus menyertai hasil hitung aplikasi. */
  | { n: bigint; dp: number; formula?: string };

export interface Cell {
  value: CellValue | null;
  style: Style;
}

export interface Range {
  r1: number;
  c1: number;
  r2: number;
  c2: number;
}

export interface Picture {
  data: Uint8Array;
  type: "png" | "jpeg";
  width: number;
  height: number;
}

export interface Series {
  name: string;
  color: string;
  /** Baris nilai pada kolom `Range` grafik; null = belum ada. */
  row: number;
  values: (number | null)[];
}

export interface Sheet {
  name: string;
  /** Lebar kolom satuan Excel; indeks 0 = kolom A. */
  cols: number[];
  /** Tinggi baris poin; indeks 0 = baris 1. */
  rows: number[];
  cells: Map<number, Map<number, Cell>>;
  merges: Range[];
  pictures: { picture: Picture; at: Range }[];
  /** Kurva S 0–100% di atas sel, sejajar kolom minggu; skala di kolom sesudahnya. */
  chart: { at: Range; scaleCol: number; series: Series[] } | null;
  print: {
    area: Range;
    landscape: boolean;
    /** Persen. */
    scale: number;
    /** Inci: kiri, kanan, atas, bawah. */
    margins: [number, number, number, number];
    centered: boolean;
    /** Baris yang diulang di setiap halaman. */
    titles: [number, number] | null;
    /** Halaman baru dimulai sesudah baris ini. */
    breaks: number[];
    footer: string;
  };
}

export interface OfficeDocument {
  title: string;
  sheets: Sheet[];
  /** Lembar yang dicetak dan aktif saat Excel dibuka. */
  printed: string[];
}

export function columnIndex(letters: string): number {
  let n = 0;
  for (const ch of letters) n = n * 26 + ch.charCodeAt(0) - 64;
  return n;
}

export function columnName(index: number): string {
  let s = "";
  for (let n = index; n > 0; n = Math.floor((n - 1) / 26))
    s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** "B2:F4" atau "B2" → rentang. */
export function parseRange(ref: string): Range {
  const m = /^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/.exec(ref);
  if (!m) throw new RangeError(`Alamat tidak sah: ${ref}`);
  const [, c1 = "", r1 = "", c2 = c1, r2 = r1] = m;
  return {
    r1: Number(r1),
    c1: columnIndex(c1),
    r2: Number(r2),
    c2: columnIndex(c2),
  };
}

/**
 * Lebar kolom saat Excel mencetak: satuan kolom × lebar angka Calibri 11 (5,576
 * poin). Di layar Excel membulatkan ke 7 piksel, sehingga sedikit lebih sempit.
 */
export const colPoints = (width: number) => width * 5.576;
export const screenColPoints = (width: number) => width * 7 * 0.75;

const PAD = 3;
/** Cadangan 4%: hasil cetak Excel sedikit lebih lebar dari hitungan huruf. */
const SAFE = 0.96;

export const text = (value: string): CellValue => ({ text: value });
export const num = (n: bigint, dp: number, formula?: string): CellValue => ({
  n,
  dp,
  formula,
});

export class SheetBuilder {
  readonly sheet: Sheet;

  constructor(
    name: string,
    cols: readonly number[],
    print: Omit<Sheet["print"], "area" | "breaks" | "titles">,
  ) {
    this.sheet = {
      name,
      cols: [...cols],
      rows: [],
      cells: new Map(),
      merges: [],
      pictures: [],
      chart: null,
      print: {
        ...print,
        area: { r1: 1, c1: 1, r2: 1, c2: cols.length },
        titles: null,
        breaks: [],
      },
    };
  }

  /** Nomor baris terakhir. */
  get last(): number {
    return this.sheet.rows.length;
  }

  /** Tambah baris setinggi `height` poin dan kembalikan nomornya. */
  row(height: number): number {
    this.sheet.rows.push(Math.min(409, Math.round(height * 100) / 100));
    return this.last;
  }

  width(c1: number, c2: number): number {
    return this.sheet.cols
      .slice(c1 - 1, c2)
      .reduce((sum, w) => sum + colPoints(w), 0);
  }

  /** Baris teks yang muat pada rentang kolom dengan gaya ini. */
  lines(value: string, c1: string, c2: string, style: Style): string[] {
    const indent = (style.indent ?? 0) * 7;
    return wrapText(
      value,
      (this.width(columnIndex(c1), columnIndex(c2)) - PAD * 2 - indent) * SAFE,
      {
        size: style.size ?? 11,
        bold: style.bold,
        narrow: style.font !== "arial",
      },
    );
  }

  /** Tinggi yang diperlukan teks ini bila dibungkus pada rentang kolom. */
  heightOf(value: string, c1: string, c2: string, style: Style): number {
    return (
      this.lines(value, c1, c2, style).length * cellLine(style.size ?? 11) + 3
    );
  }

  private at(r: number, c: number): Cell {
    let row = this.sheet.cells.get(r);
    if (!row) this.sheet.cells.set(r, (row = new Map()));
    let cell = row.get(c);
    if (!cell) row.set(c, (cell = { value: null, style: {} }));
    return cell;
  }

  /**
   * Isi satu sel atau gabungan ("B2:F4"). Garis tepi gaya berlaku pada tepi luar
   * gabungan; isi dan perataan berada di sel kiri atas.
   */
  put(ref: string, value: CellValue | string | null, style: Style = {}): this {
    const range = parseRange(ref);
    const { r1, c1, r2, c2 } = range;
    const { top, right, bottom, left, ...rest } = style;
    for (let r = r1; r <= r2; r++)
      for (let c = c1; c <= c2; c++) {
        const cell = this.at(r, c);
        cell.style = {
          ...cell.style,
          ...rest,
          ...(r === r1 && top ? { top } : {}),
          ...(c === c2 && right ? { right } : {}),
          ...(r === r2 && bottom ? { bottom } : {}),
          ...(c === c1 && left ? { left } : {}),
        };
      }
    this.at(r1, c1).value = typeof value === "string" ? text(value) : value;
    const { merges } = this.sheet;
    // Templat boleh mengisi ulang gabungan yang sama; Excel menolak duplikat.
    const same = merges.some(
      (m) => m.r1 === r1 && m.c1 === c1 && m.r2 === r2 && m.c2 === c2,
    );
    if (!same && (r1 !== r2 || c1 !== c2)) merges.push(range);
    return this;
  }

  /** Garis tepi luar satu blok tanpa mengubah isinya. */
  frame(ref: string, edge: Edge): this {
    const { r1, c1, r2, c2 } = parseRange(ref);
    for (let r = r1; r <= r2; r++) {
      this.at(r, c1).style.left = edge;
      this.at(r, c2).style.right = edge;
    }
    for (let c = c1; c <= c2; c++) {
      this.at(r1, c).style.top = edge;
      this.at(r2, c).style.bottom = edge;
    }
    return this;
  }

  picture(ref: string, picture: Picture | null): this {
    if (picture) this.sheet.pictures.push({ picture, at: parseRange(ref) });
    return this;
  }

  /** Tetapkan area cetak dan baris berulang, lalu bagi halaman. */
  finish(
    area: string,
    titles: [number, number] | null,
    keep: readonly [number, number][] = [],
  ): Sheet {
    const { print } = this.sheet;
    print.area = parseRange(area);
    print.titles = titles;
    if (!print.breaks.length) print.breaks = paginate(this.sheet, keep);
    return this.sheet;
  }
}

/** A4 dalam poin. */
export const paperSize = (landscape: boolean): [number, number] =>
  landscape ? [841.89, 595.28] : [595.28, 841.89];

/** Tinggi isi satu halaman pada ukuran lembar (sebelum skala). */
export function pageHeight(p: Sheet["print"]): number {
  return (
    (paperSize(p.landscape)[1] - (p.margins[2] + p.margins[3]) * 72) /
    (p.scale / 100)
  );
}

/** Pembagian halaman; blok `keep` (mis. tanda tangan) tidak terpotong. */
function paginate(sheet: Sheet, keep: readonly [number, number][]): number[] {
  const { area, titles } = sheet.print;
  // Cadangan 1% agar pembulatan tinggi baris Excel tidak menambah halaman.
  const page = pageHeight(sheet.print) * 0.99;
  const height = (a: number, b: number) =>
    sheet.rows.slice(a - 1, b).reduce((s, h) => s + h, 0);
  const repeated = titles ? height(titles[0], titles[1]) : 0;
  const breaks: number[] = [];
  let used = 0;
  for (let r = area.r1; r <= area.r2;) {
    const end = keep.find(([a, b]) => a <= r && r <= b)?.[1] ?? r;
    const need = height(r, end);
    const first = r === (breaks.at(-1) ?? area.r1 - 1) + 1;
    if (used + need > page && !first) {
      breaks.push(r - 1);
      used = titles && r > titles[1] ? repeated : 0;
    }
    used += need;
    r = end + 1;
  }
  return breaks;
}

/** Baris per halaman cetak: awal dan akhir. */
export function pagesOf(sheet: Sheet): [number, number][] {
  const { area, breaks } = sheet.print;
  const ends = [...breaks, area.r2];
  return ends.map((end, i) => [i ? (ends[i - 1] ?? 0) + 1 : area.r1, end]);
}

/** Tampilan angka id-ID sesuai format sel (PDF); Excel memakai kode format. */
export function displayNumber(
  v: { n: bigint; dp: number },
  format: NumberFormat | undefined,
): string {
  const fixed = (n: bigint, dp: number, digits: number) =>
    dp >= digits
      ? formatScaled(n, dp, { min: digits, max: digits })
      : formatScaled(rescale(n, dp, digits), digits, {
          min: digits,
          max: digits,
        });
  if (!format) return formatScaled(v.n, v.dp);
  if (format.kind === "integer") return fixed(v.n, v.dp, 0);
  if (format.kind === "percent")
    return `${fixed(v.n * 100n, v.dp, format.dp)}%`;
  if (v.n === 0n && format.kind !== "zero")
    return format.kind === "dash" ? "-" : "";
  const shown = fixed(v.n < 0n ? -v.n : v.n, v.dp, format.dp);
  return v.n < 0n ? `(${shown})` : shown;
}

/** Angka eksak → teks desimal bertitik untuk XML Excel. */
export function plainNumber(n: bigint, dp: number): string {
  const s = (n < 0n ? -n : n).toString().padStart(dp + 1, "0");
  const frac = s.slice(s.length - dp).replace(/0+$/, "");
  const int = s.slice(0, s.length - dp);
  return `${n < 0n ? "-" : ""}${int}${dp && frac ? `.${frac}` : ""}`;
}
