/**
 * Workbook sintetis berformat Excel kantor (sheet M1 dan TS) untuk tes unit,
 * database dan e2e. Data rekaan; tata letak mengikuti template kantor
 * (header baris 14, uraian di kolom D, harga satuan di kolom J, JUMLAH di K).
 */
import {
  buildXlsx,
  type TestCell,
  type TestSheet,
} from "../../../shared/xlsx/build-xlsx";

export interface FixtureRow {
  code: TestCell | null;
  description: string;
  unit?: TestCell;
  volume?: TestCell;
  price?: TestCell;
}

/** RAB sintetis: 3 kelompok utama, 2 subkelompok, 8 pekerjaan. */
export const SAMPLE_ROWS: readonly FixtureRow[] = [
  { code: "I", description: "PEKERJAAN PERSIAPAN" },
  {
    code: 1,
    description: "Papan nama kegiatan",
    unit: "Bh",
    volume: 1,
    price: 750000,
  },
  {
    code: 2,
    description: "Mobilisasi dan demobilisasi",
    unit: "Ls",
    volume: 1,
    price: 12500000,
  },
  { code: "II", description: "PEKERJAAN JARINGAN PIPA" },
  { code: "A", description: "PEKERJAAN PIPA" },
  {
    code: 1,
    description: "Galian tanah pipa",
    unit: "M3",
    volume: 1250.5,
    price: 82504.02,
  },
  {
    code: 2,
    description: "Pengadaan pipa HDPE 200 mm",
    unit: "M",
    volume: 600,
    price: 425000,
  },
  {
    code: 3,
    description: "Pemasangan pipa HDPE 200 mm",
    unit: "M",
    volume: 600,
    price: 38500.75,
  },
  { code: "B", description: "PEKERJAAN AKSESORIS" },
  {
    code: 1,
    description: "Katup udara 50 mm",
    unit: "Bh",
    volume: 4,
    price: 2750000,
  },
  {
    code: 2,
    description: "Bak kontrol beton",
    unit: "Unit",
    volume: 6,
    price: 1850000.5,
  },
  { code: "III", description: "SISTEM MANAJEMEN KESELAMATAN KONSTRUKSI" },
  {
    code: 1,
    description: "Penerapan SMKK",
    unit: "Ls",
    volume: 1,
    price: 5325000,
  },
];

export const SAMPLE_ITEM_COUNT = 8;
export const SAMPLE_GROUP_COUNT = 5;
/** Nilai pekerjaan sampel (jumlah volume × harga), rupiah. */
export const SAMPLE_WORK_VALUE = "421946730.01";

const FIRST_DATA_ROW = 19;
const WEEKS = 8;
const WEEK_COLS = ["F", "G", "H", "I", "J", "K", "L", "M"];

function num(v: TestCell | undefined): number {
  return typeof v === "number" ? v : 0;
}

function codeOf(r: FixtureRow): string {
  return r.code == null ? "" : typeof r.code === "object" ? "" : String(r.code);
}

/** Kode lengkap tiap baris sampel (I, I.1, II.A.1, …). Sampel memakai Romawi I–V dan huruf A–H. */
export function samplePaths(
  rows: readonly FixtureRow[] = SAMPLE_ROWS,
): string[] {
  let roman = "";
  let letter = "";
  return rows.map((r) => {
    const code = codeOf(r);
    if (/^(I|II|III|IV|V)$/.test(code)) {
      roman = code;
      letter = "";
      return code;
    }
    if (/^[A-H]$/.test(code)) {
      letter = code;
      return `${roman}.${code}`;
    }
    return [roman, letter, code].filter(Boolean).join(".");
  });
}

function rabSheet(rows: readonly FixtureRow[], name: string): TestSheet {
  const cells: Record<string, TestCell> = {
    F2: "PEMERINTAH KABUPATEN CONTOH",
    B9: "LAPORAN MINGGUAN",
    B10: "KEGIATAN PENYEDIAAN AIR MINUM SINTETIS",
    B14: "NO",
    C14: "URAIAN PEKERJAAN",
    G14: "SAT",
    H14: "VOLUME",
    I14: "KONTRAK AWAL",
    L14: "BOBOT (%)",
    M14: "PROGRESS KEMAJUAN MINGGUAN",
    I15: "HARGA SATUAN",
    K15: "JUMLAH HARGA",
    I16: "(Rp)",
    K16: "(Rp)",
    B17: "(1)",
    C17: "(2)",
    G17: "(3)",
    H17: "(4)",
    I17: "(5)",
    K17: "(6)",
    L17: "(7)",
  };
  let total = 0;
  rows.forEach((r, i) => {
    const row = FIRST_DATA_ROW + i;
    if (r.code != null) cells[`B${row}`] = r.code;
    if (r.description) cells[`D${row}`] = r.description;
    if (r.unit !== undefined) cells[`G${row}`] = r.unit;
    if (r.volume !== undefined) cells[`H${row}`] = r.volume;
    if (r.price !== undefined) cells[`J${row}`] = r.price;
    if (r.volume !== undefined && r.price !== undefined) {
      const value = num(r.volume) * num(r.price);
      total += value;
      cells[`K${row}`] = { formula: `H${row}*J${row}`, value };
    }
  });
  const end = FIRST_DATA_ROW + rows.length + 2;
  cells[`C${end}`] = "JUMLAH";
  cells[`K${end}`] = {
    formula: `SUM(K${FIRST_DATA_ROW}:K${end - 1})`,
    value: total,
  };
  cells[`C${end + 1}`] = "PPN 11%";
  cells[`K${end + 1}`] = { formula: `K${end}*0.11`, value: total * 0.11 };
  cells[`E${end + 10}`] = "Disetujui Oleh :";
  return { name, cells };
}

/**
 * Sheet TS: bobot item (kolom E) dibagi rata ke dua minggu. targets mengubah
 * persentase progres item tertentu (kode lengkap → %), mis. { "II.A.2": 95 }.
 */
function scheduleSheet(
  rows: readonly FixtureRow[],
  targets: Readonly<Record<string, number>>,
): TestSheet {
  const cells: Record<string, TestCell> = {
    B1: "TIME SCHEDULE",
    B9: "NO",
    C9: "URAIAN PEKERJAAN",
    F9: "BULAN I",
    J9: "BULAN II",
  };
  WEEK_COLS.forEach((c, i) => {
    cells[`${c}10`] = `Mg ${i + 1}`;
    cells[`${c}12`] = "s/d";
  });
  ["B", "C", "E", ...WEEK_COLS].forEach((c, i) => {
    cells[`${c}14`] = i + 1;
  });
  const paths = samplePaths(rows);
  const total = rows.reduce((s, r) => s + num(r.volume) * num(r.price), 0);
  const weekly = WEEK_COLS.map(() => 0);
  let itemNo = 0;
  rows.forEach((r, i) => {
    const row = 16 + i;
    if (r.code != null) cells[`B${row}`] = r.code;
    cells[`D${row}`] = r.description;
    if (r.volume === undefined) return;
    const weight = total ? ((num(r.volume) * num(r.price)) / total) * 100 : 0;
    cells[`E${row}`] = weight;
    const pct = targets[paths[i] ?? ""] ?? 100;
    const share = (weight * pct) / 100 / 2;
    const start = itemNo % (WEEKS - 1);
    cells[`${WEEK_COLS[start]}${row}`] = share;
    cells[`${WEEK_COLS[start + 1]}${row}`] = share;
    weekly[start] = (weekly[start] ?? 0) + share;
    weekly[start + 1] = (weekly[start + 1] ?? 0) + share;
    itemNo++;
  });
  const end = 16 + rows.length + 1;
  cells[`E${end}`] = 100;
  cells[`D${end + 1}`] = "RENCANA PROGRESS";
  cells[`D${end + 2}`] = "KOMULATIF RENCANA PROGRESS";
  // Baris ringkasan berisi rumus SUM dengan nilai tersimpan (pembanding PR-03).
  let run = 0;
  WEEK_COLS.forEach((c, i) => {
    const v = weekly[i] ?? 0;
    run += v;
    cells[`${c}${end + 1}`] = {
      formula: `SUM(${c}16:${c}${end - 1})`,
      value: v,
    };
    cells[`${c}${end + 2}`] = {
      formula: `SUM($F${end + 1}:${c}${end + 1})`,
      value: run,
    };
  });
  return { name: "TS", cells };
}

export function officeWorkbook(
  opts: {
    rows?: readonly FixtureRow[];
    /** false = tanpa sheet TS; objek = persentase target per kode lengkap. */
    schedule?: false | Readonly<Record<string, number>>;
    /** false = hanya sheet TS (tanpa volume dan harga). */
    rab?: boolean;
  } = {},
): Buffer {
  const rows = opts.rows ?? SAMPLE_ROWS;
  const sheets: TestSheet[] = [];
  if (opts.schedule !== false)
    sheets.push(scheduleSheet(rows, opts.schedule ?? {}));
  if (opts.rab !== false)
    sheets.push(rabSheet(rows, "M1"), rabSheet(rows, "M2"));
  return buildXlsx(sheets);
}

/** Salin sampel lalu ubah baris ke-i (indeks SAMPLE_ROWS). */
export function withRow(i: number, patch: Partial<FixtureRow>): FixtureRow[] {
  return SAMPLE_ROWS.map((r, j) => (j === i ? { ...r, ...patch } : r));
}
