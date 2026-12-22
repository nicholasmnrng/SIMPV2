import {
  parseDecimal,
  percentOf,
  PRICE_DP,
  rescale,
  VALUE_DP,
  VOLUME_DP,
} from "./decimal";
import type { RabContract, RabField, RabRow } from "./types";

/** Tarif pajak dibaca hingga 4 desimal persen. */
export const RATE_DP = 4;
/**
 * Skala pajak, hasil hitung, nilai resmi dan selisih: nilai (8) + tarif (4) +
 * persen (2). Pajak = nilai × tarif / 100 tepat pada skala ini, tanpa pembulatan.
 */
export const TOTAL_DP = VALUE_DP + RATE_DP + 2;

export interface RabTotals {
  /**
   * Nilai per baris pada skala VALUE_DP (item = volume × harga; kelompok =
   * jumlah anak). Null bila belum dapat dihitung: input item tidak sah atau
   * kelompok memuat item tidak sah. Nol hanya untuk hasil hitung sah.
   */
  value: Map<string, bigint | null>;
  /** Bobot % presisi penuh; null bila nilai pekerjaan nol atau belum valid. */
  weight: Map<string, number | null>;
  /** Jumlah nilai item sah (skala VALUE_DP). Sementara bila `complete` false. */
  work: bigint;
  /** True bila seluruh item dapat dihitung; ringkasan bersifat final. */
  complete: boolean;
  /** Jumlah item yang belum dapat dihitung (volume/harga tidak sah). */
  invalidItems: number;
  /** Pajak = nilai pekerjaan × tarif (skala TOTAL_DP). Null bila tarif tidak sah. */
  tax: bigint | null;
  /** Hasil hitung = nilai pekerjaan + pajak (skala TOTAL_DP). */
  total: bigint | null;
  /** Nilai kontrak resmi sesuai dokumen (skala TOTAL_DP); null = belum ditetapkan. */
  official: bigint | null;
  /** Selisih rekonsiliasi = resmi − hasil hitung (informasi saja). */
  difference: bigint | null;
  itemCount: number;
  groupCount: number;
  /** Jumlah bobot seluruh item. Null bila nilai pekerjaan nol atau belum valid. */
  weightSum: number | null;
}

/** Nilai kontrak resmi dari data kontrak (skala TOTAL_DP); null bila belum ditetapkan atau tidak sah. */
export function officialValue(contract: RabContract): bigint | null {
  if (contract.officialValue == null) return null;
  const p = parseDecimal(contract.officialValue, PRICE_DP);
  return p.ok ? rescale(p.scaled, PRICE_DP, TOTAL_DP) : null;
}

export function childrenMap(
  rows: readonly RabRow[],
): Map<string | null, RabRow[]> {
  const m = new Map<string | null, RabRow[]>();
  for (const r of rows) {
    const list = m.get(r.parentId) ?? [];
    list.push(r);
    m.set(r.parentId, list);
  }
  return m;
}

/** Nilai item = volume × harga satuan (presisi penuh). Null bila input tidak sah. */
export function itemValue(row: RabRow): bigint | null {
  const v = parseDecimal(row.volume, VOLUME_DP);
  const p = parseDecimal(row.unitPrice, PRICE_DP);
  if (!v.ok || !p.ok) return null;
  return v.scaled * p.scaled;
}

export function computeRab(
  rows: readonly RabRow[],
  contract: RabContract,
): RabTotals {
  const value = new Map<string, bigint | null>();
  const byId = new Map(rows.map((r) => [r.id, r]));
  let work = 0n;
  let itemCount = 0;
  let groupCount = 0;
  let invalidItems = 0;
  for (const r of rows) {
    if (r.kind === "kelompok") {
      groupCount++;
      if (!value.has(r.id)) value.set(r.id, 0n);
      continue;
    }
    itemCount++;
    const v = itemValue(r);
    value.set(r.id, v);
    if (v == null) invalidItems++;
    else work += v;
    // Agregasi ke seluruh leluhur: kelompok hanya menjumlah anak, tidak ditambahkan ke total.
    // Satu anak belum dapat dihitung membuat seluruh leluhurnya belum dapat dihitung.
    let p = r.parentId ? byId.get(r.parentId) : undefined;
    const seen = new Set<string>();
    while (p && !seen.has(p.id)) {
      seen.add(p.id);
      const cur = value.has(p.id) ? value.get(p.id)! : 0n;
      value.set(p.id, cur == null || v == null ? null : cur + v);
      p = p.parentId ? byId.get(p.parentId) : undefined;
    }
  }
  const complete = invalidItems === 0;
  // Bobot = nilai item / nilai pekerjaan (sebelum pajak). Tidak ada normalisasi:
  // jumlahnya apa adanya. Belum valid atau nilai nol → null, bukan 0 atau NaN.
  const weight = new Map<string, number | null>();
  const weighable = complete && work !== 0n;
  let weightSum: number | null = weighable ? 0 : null;
  for (const r of rows) {
    const v = value.get(r.id);
    const w = weighable && v != null ? percentOf(v, work) : null;
    weight.set(r.id, w);
    if (r.kind === "item" && weightSum != null && w != null) weightSum += w;
  }
  const rate = parseDecimal(contract.taxRatePct, RATE_DP);
  const tax = rate.ok ? work * rate.scaled : null;
  const total = tax == null ? null : rescale(work, VALUE_DP, TOTAL_DP) + tax;
  const official = officialValue(contract);
  return {
    value,
    weight,
    work,
    complete,
    invalidItems,
    tax,
    total,
    official,
    difference:
      complete && official != null && total != null ? official - total : null,
    itemCount,
    groupCount,
    weightSum,
  };
}

/** Kode lengkap baris, mis. "IV.A.1". */
export function codePath(rows: readonly RabRow[], id: string): string {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const parts: string[] = [];
  let r = byId.get(id);
  const seen = new Set<string>();
  while (r && !seen.has(r.id)) {
    seen.add(r.id);
    parts.unshift(r.code.trim() || "?");
    r = r.parentId ? byId.get(r.parentId) : undefined;
  }
  return parts.join(".");
}

export function codePaths(rows: readonly RabRow[]): Map<string, string> {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const out = new Map<string, string>();
  for (const r of rows) {
    const parent = r.parentId ? out.get(r.parentId) : undefined;
    const own = r.code.trim() || "?";
    out.set(
      r.id,
      parent
        ? `${parent}.${own}`
        : r.parentId && byId.has(r.parentId)
          ? codePath(rows, r.id)
          : own,
    );
  }
  return out;
}

export type RowIssues = Partial<Record<RabField, string>>;

export interface RabValidation {
  errors: Map<string, RowIssues>;
  warnings: Map<string, string>;
  errorCount: number;
}

const DECIMAL_MESSAGE = {
  kosong: "Wajib diisi.",
  format: "Gunakan angka, contoh 1.250,5.",
  negatif: "Tidak boleh negatif.",
} as const;

/** Validasi langsung per sel (IM-02: kode ganda, satuan kosong, angka negatif). */
export function validateRab(rows: readonly RabRow[]): RabValidation {
  const errors = new Map<string, RowIssues>();
  const warnings = new Map<string, string>();
  const set = (id: string, f: RabField, msg: string) =>
    errors.set(id, { ...errors.get(id), [f]: msg });
  const kids = childrenMap(rows);
  const ids = new Set(rows.map((r) => r.id));

  for (const [, siblings] of kids) {
    const seen = new Map<string, number>();
    for (const r of siblings) {
      const c = r.code.trim().toUpperCase();
      if (c) seen.set(c, (seen.get(c) ?? 0) + 1);
    }
    for (const r of siblings) {
      const c = r.code.trim().toUpperCase();
      if (c && (seen.get(c) ?? 0) > 1)
        set(
          r.id,
          "code",
          `Kode ganda "${r.code.trim()}" pada kelompok yang sama.`,
        );
    }
  }

  for (const r of rows) {
    if (!r.code.trim()) set(r.id, "code", "Isi kode.");
    if (!r.description.trim())
      set(r.id, "description", "Isi uraian pekerjaan.");
    if (r.parentId && !ids.has(r.parentId))
      set(r.id, "code", "Induk tidak ditemukan.");
    if (r.kind === "kelompok") {
      if (!kids.get(r.id)?.length)
        warnings.set(r.id, "Kelompok belum berisi pekerjaan.");
      continue;
    }
    if (!r.unit.trim()) set(r.id, "unit", "Isi satuan.");
    const v = parseDecimal(r.volume, VOLUME_DP);
    if (!v.ok)
      set(
        r.id,
        "volume",
        v.reason === "desimal"
          ? `Maksimal ${VOLUME_DP} desimal.`
          : DECIMAL_MESSAGE[v.reason],
      );
    else if (v.scaled === 0n)
      warnings.set(r.id, "Volume nol: nilai dan bobot 0.");
    const p = parseDecimal(r.unitPrice, PRICE_DP);
    if (!p.ok)
      set(
        r.id,
        "unitPrice",
        p.reason === "desimal"
          ? `Maksimal ${PRICE_DP} desimal.`
          : DECIMAL_MESSAGE[p.reason],
      );
  }
  let errorCount = 0;
  for (const e of errors.values()) errorCount += Object.keys(e).length;
  return { errors, warnings, errorCount };
}

const FIELD_ORDER: readonly RabField[] = [
  "code",
  "description",
  "unit",
  "volume",
  "unitPrice",
];

/** Sel bermasalah dalam urutan tampil (baris pre-order, lalu kolom). */
export function errorCells(
  rows: readonly RabRow[],
  validation: RabValidation,
): { id: string; field: RabField }[] {
  const out: { id: string; field: RabField }[] = [];
  for (const r of rows) {
    const issues = validation.errors.get(r.id);
    if (!issues) continue;
    for (const f of FIELD_ORDER)
      if (issues[f]) out.push({ id: r.id, field: f });
  }
  return out;
}

/** Id leluhur sebuah baris (induk sampai akar). */
export function ancestorIds(rows: readonly RabRow[], id: string): string[] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const out: string[] = [];
  const seen = new Set<string>();
  let p = byId.get(id)?.parentId;
  while (p && !seen.has(p)) {
    seen.add(p);
    out.push(p);
    p = byId.get(p)?.parentId ?? null;
  }
  return out;
}

/** Baris tampil dengan kedalaman, menghormati kelompok tertutup dan pencarian. */
export interface VisibleRow {
  row: RabRow;
  depth: number;
  hasChildren: boolean;
}

export function visibleRows(
  rows: readonly RabRow[],
  collapsed: ReadonlySet<string>,
  query: string,
  paths: Map<string, string>,
): VisibleRow[] {
  const kids = childrenMap(rows);
  const q = query.trim().toLowerCase();
  let include: Set<string> | null = null;
  if (q) {
    include = new Set();
    const byId = new Map(rows.map((r) => [r.id, r]));
    for (const r of rows) {
      const hit =
        (paths.get(r.id) ?? "").toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q);
      if (!hit) continue;
      let p: RabRow | undefined = r;
      while (p && !include.has(p.id)) {
        include.add(p.id);
        p = p.parentId ? byId.get(p.parentId) : undefined;
      }
    }
  }
  const out: VisibleRow[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const r of kids.get(parent) ?? []) {
      if (include && !include.has(r.id)) continue;
      const hasChildren = Boolean(kids.get(r.id)?.length);
      out.push({ row: r, depth, hasChildren });
      if (hasChildren && (include || !collapsed.has(r.id)))
        walk(r.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

/** Id baris beserta seluruh keturunannya. */
export function subtreeIds(rows: readonly RabRow[], id: string): Set<string> {
  const kids = childrenMap(rows);
  const out = new Set<string>();
  const stack = [id];
  while (stack.length) {
    const cur = stack.pop()!;
    out.add(cur);
    for (const c of kids.get(cur) ?? []) stack.push(c.id);
  }
  return out;
}

const ROMAN: [number, string][] = [
  [1000, "M"],
  [900, "CM"],
  [500, "D"],
  [400, "CD"],
  [100, "C"],
  [90, "XC"],
  [50, "L"],
  [40, "XL"],
  [10, "X"],
  [9, "IX"],
  [5, "V"],
  [4, "IV"],
  [1, "I"],
];
export function toRoman(n: number): string {
  let s = "";
  for (const [v, r] of ROMAN)
    while (n >= v) {
      s += r;
      n -= v;
    }
  return s;
}
function letter(n: number): string {
  let s = "";
  while (n > 0) {
    n--;
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26);
  }
  return s;
}

/** Usulan kode berikutnya: kelompok utama romawi, subkelompok huruf, item angka. */
export function nextCode(
  rows: readonly RabRow[],
  parentId: string | null,
  kind: "kelompok" | "item",
): string {
  const siblings = rows.filter(
    (r) => r.parentId === parentId && r.kind === kind,
  );
  const n = siblings.length + 1;
  if (kind === "item") {
    const nums = siblings.map((s) => Number(s.code)).filter(Number.isFinite);
    return String(Math.max(0, ...nums) + 1);
  }
  return parentId == null ? toRoman(n) : letter(n);
}

/** Sisipkan baris setelah keturunan terakhir `parentId` (atau di akhir). */
export function insertChild(rows: readonly RabRow[], row: RabRow): RabRow[] {
  if (row.parentId == null) return [...rows, row];
  const sub = subtreeIds(rows, row.parentId);
  let last = -1;
  rows.forEach((r, i) => {
    if (sub.has(r.id)) last = i;
  });
  if (last === -1) return [...rows, row];
  return [...rows.slice(0, last + 1), row, ...rows.slice(last + 1)];
}

export function removeSubtree(rows: readonly RabRow[], id: string): RabRow[] {
  const sub = subtreeIds(rows, id);
  return rows.filter((r) => !sub.has(r.id));
}

/** Parse teks clipboard Excel (TSV) menjadi matriks sel. */
export function parseClipboard(text: string): string[][] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  if (lines.length > 1 && lines.at(-1) === "") lines.pop();
  return lines.map((l) => l.split("\t"));
}
