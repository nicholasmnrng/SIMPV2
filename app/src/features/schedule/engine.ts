/**
 * Mesin Time Schedule (T01C-2A). Sumber kebenaran tunggal: proporsi
 * pelaksanaan item per minggu, BigInt berskala PROP_DP desimal dalam persen
 * item (100% = FULL). Bobot proyek per minggu selalu diturunkan:
 *   kontribusi = nilai item × proporsi ÷ nilai pekerjaan  (= bobot RAB × proporsi ÷ 100)
 * sehingga pajak, nilai kontrak resmi dan pembulatan tampilan tidak pernah
 * memengaruhi distribusi. Pembagian dilakukan sekali pada tahap akhir agar
 * total dan kumulatif tidak menumpuk galat.
 */
import {
  ancestorIds,
  codePaths,
  computeRab,
  validateRab,
} from "@/features/rab/calc";
import { formatScaled, parseDecimal } from "@/features/rab/decimal";
import type { RabContract, RabRow } from "@/features/rab/types";

/** Desimal proporsi dan persen turunan (persen × 10^10). */
export const PROP_DP = 10;
const ONE = 10n ** BigInt(PROP_DP);
/** 100% proporsi item. */
export const FULL = 100n * ONE;
/** Desimal tampilan sel. Hanya untuk format; perhitungan memakai PROP_DP. */
export const DISPLAY_DP = 4;

export type ScheduleMode = "bobot" | "progres";

export type Cell =
  | { kind: "ok"; p: bigint }
  /** Input tidak sah dipertahankan apa adanya sampai diperbaiki atau dibatalkan. */
  | { kind: "raw"; text: string; reason: string };
/** Minggu (mulai 1) → sel. */
export type ItemCells = ReadonlyMap<number, Cell>;
/** ID stabil item RAB → sel minggu. */
export type Schedule = ReadonlyMap<string, ItemCells>;

export const EMPTY_CELLS: ItemCells = new Map();

/** Dasar jadwal dari RAB tersimpan: nilai item sebelum pajak dan nilai pekerjaan. */
export interface ScheduleBasis {
  rows: readonly RabRow[];
  /** ID item dalam urutan RAB. */
  itemIds: string[];
  value: ReadonlyMap<string, bigint | null>;
  work: bigint;
  /** RAB tanpa kesalahan, seluruh item dapat dihitung dan nilai pekerjaan > 0. */
  valid: boolean;
}

export function scheduleBasis(
  rows: readonly RabRow[],
  contract: RabContract,
): ScheduleBasis {
  // computeRab memakai kontrak hanya untuk pajak/nilai resmi; nilai item dan
  // bobot tidak bergantung padanya.
  const t = computeRab(rows, contract);
  const itemIds = rows.filter((r) => r.kind === "item").map((r) => r.id);
  return {
    rows,
    itemIds,
    value: new Map(itemIds.map((id) => [id, t.value.get(id) ?? null])),
    work: t.work,
    valid: t.complete && t.work > 0n && validateRab(rows).errorCount === 0,
  };
}

/** Bobot RAB item (persen proyek, skala PROP_DP). */
export function itemWeight(basis: ScheduleBasis, id: string): bigint | null {
  const v = basis.value.get(id);
  if (v == null || !basis.valid) return null;
  return (v * FULL) / basis.work;
}

// ---------------------------------------------------------------- input

export type Parsed = { ok: true; v: bigint } | { ok: false; reason: string };

/** Baca persen format Indonesia ("3", "3,25", "3,25%", "1.250,5"). Tidak menjalankan formula. */
export function parsePercent(text: string): Parsed {
  const t = text.trim();
  if (t.startsWith("="))
    return { ok: false, reason: "Formula tidak dijalankan. Tempel nilainya." };
  const raw = t.replace(/\s*%$/, "");
  if (/e/i.test(raw))
    return { ok: false, reason: "Gunakan angka biasa, contoh 2,5." };
  const p = parseDecimal(raw, PROP_DP);
  if (p.ok) return { ok: true, v: p.scaled };
  return {
    ok: false,
    reason:
      p.reason === "negatif"
        ? "Tidak boleh negatif."
        : p.reason === "desimal"
          ? `Maksimal ${PROP_DP} desimal.`
          : p.reason === "kosong"
            ? "Wajib diisi."
            : "Gunakan angka, contoh 2,5 atau 2,5%.",
  };
}

const ZERO_WEIGHT =
  "Bobot RAB nol atau belum dapat dihitung. Isi melalui mode Progres Item.";

/** Nilai pada mode tertentu → proporsi item. Bobot: p = bobot × nilai pekerjaan ÷ nilai item. */
export function toProp(
  v: bigint,
  mode: ScheduleMode,
  basis: ScheduleBasis,
  id: string,
): Parsed {
  if (mode === "progres") return { ok: true, v };
  const value = basis.value.get(id);
  if (!basis.valid || value == null || value === 0n)
    return { ok: false, reason: ZERO_WEIGHT };
  return { ok: true, v: (v * basis.work) / value };
}

/** Proporsi → nilai tampil pada mode (skala PROP_DP, dibulatkan setengah ke atas). */
export function fromProp(
  p: bigint,
  mode: ScheduleMode,
  basis: ScheduleBasis,
  id: string,
): bigint | null {
  if (mode === "progres") return p;
  const value = basis.value.get(id);
  if (!basis.valid || value == null) return null;
  return divRound(p * value, basis.work);
}

function divRound(num: bigint, den: bigint): bigint {
  if (den === 0n) return 0n;
  const q = num / den;
  return (num % den) * 2n >= den ? q + 1n : q;
}

/** Format tampilan persen (pembulatan hanya di sini). */
export const formatPct = (v: bigint, max = DISPLAY_DP, min = 2) =>
  formatScaled(v, PROP_DP, { min, max });
/** Batas terkecil yang masih tampil pada presisi tampilan (0,00005 → "0,0001"). */
const DISPLAY_HALF = 5n * 10n ** BigInt(PROP_DP - DISPLAY_DP - 1);
/**
 * Seperti formatPct, tetapi nilai positif yang terlalu kecil untuk presisi
 * tampilan ditulis "< 0,0001" agar tidak terbaca sebagai nol sungguhan.
 */
export const formatPctVisible = (v: bigint) =>
  v > 0n && v < DISPLAY_HALF
    ? `< ${formatPct(10n ** BigInt(PROP_DP - DISPLAY_DP), DISPLAY_DP, DISPLAY_DP)}`
    : formatPct(v);
/** Teks presisi penuh untuk salin/tempel ulang tanpa kehilangan presisi. */
export const exactPct = (v: bigint) =>
  formatScaled(v, PROP_DP, { min: 0, max: PROP_DP });

function okSum(cells: ItemCells, exceptWeeks?: ReadonlySet<number>): bigint {
  let s = 0n;
  for (const [w, c] of cells)
    if (c.kind === "ok" && !exceptWeeks?.has(w)) s += c.p;
  return s;
}

/**
 * Tafsirkan teks yang diketik pada satu sel. Kosong → hapus sel. Tidak sah →
 * sel mentah (tidak diubah menjadi nol). Bila nilai yang diketik sama dengan
 * sisa item pada presisi tampilan (4 desimal), dibaca sebagai sisa tepat agar
 * item dapat ditutup 100% tanpa galat pembulatan tampilan.
 */
export function commitText(
  cells: ItemCells,
  week: number,
  text: string,
  mode: ScheduleMode,
  basis: ScheduleBasis,
  id: string,
): Cell | null {
  if (text.trim() === "") return null;
  const parsed = parsePercent(text);
  if (!parsed.ok) return { kind: "raw", text, reason: parsed.reason };
  const prop = toProp(parsed.v, mode, basis, id);
  if (!prop.ok) return { kind: "raw", text, reason: prop.reason };
  const remaining = FULL - okSum(cells, new Set([week]));
  if (remaining >= 0n && prop.v !== remaining) {
    const shown = fromProp(remaining, mode, basis, id);
    if (
      shown != null &&
      formatPct(shown, DISPLAY_DP, 0) === formatPct(parsed.v, DISPLAY_DP, 0)
    )
      return { kind: "ok", p: remaining };
  }
  return { kind: "ok", p: prop.v };
}

// ----------------------------------------------------------- perubahan

export function withCells(
  schedule: Schedule,
  id: string,
  cells: ItemCells,
): Schedule {
  const next = new Map(schedule);
  if (cells.size === 0) next.delete(id);
  else next.set(id, cells);
  return next;
}

export function setCell(
  schedule: Schedule,
  id: string,
  week: number,
  cell: Cell | null,
): Schedule {
  const cells = new Map(schedule.get(id) ?? EMPTY_CELLS);
  if (cell) cells.set(week, cell);
  else cells.delete(week);
  return withCells(schedule, id, cells);
}

export type DistributeResult =
  | {
      ok: true;
      cells: ItemCells;
      /** Proporsi tersedia setelah dikurangi alokasi di luar rentang. */
      available: bigint;
      /** Alokasi di luar rentang yang dipertahankan. */
      outside: bigint;
      /** Alokasi lama di dalam rentang yang dibagi ulang (0 = distribusi baru). */
      refilled: bigint;
      /** Sisa pembagian (unit PROP_DP) yang ditambahkan ke minggu terawal. */
      residue: bigint;
      weekCount: number;
      /** Proporsi dasar per minggu (residu +1 unit pada minggu terawal). */
      per: bigint;
      overwritten: number;
    }
  | { ok: false; reason: string };

/**
 * Distribusi merata sisa item ke minggu terpilih. Alokasi di luar rentang
 * dipertahankan; isi lama di dalam rentang diganti (tidak dikurangi dua kali).
 * Residu pembagian dibagikan 1 unit (10⁻¹⁰ %) ke minggu paling awal secara
 * deterministik sehingga total tepat 100%.
 */
export function distributeEven(
  cells: ItemCells,
  weeks: readonly number[],
): DistributeResult {
  const range = [...new Set(weeks)].sort((a, b) => a - b);
  if (range.length === 0) return { ok: false, reason: "Pilih minggu." };
  const inRange = new Set(range);
  for (const [w, c] of cells)
    if (c.kind === "raw" && !inRange.has(w))
      return {
        ok: false,
        reason: `Perbaiki isian tidak sah di minggu ${w} terlebih dahulu.`,
      };
  const outside = okSum(cells, inRange);
  const available = FULL - outside;
  if (available < 0n)
    return {
      ok: false,
      reason: `Alokasi di luar rentang sudah ${formatPct(outside)}% progres item (melebihi 100%). Kurangi dulu.`,
    };
  if (available === 0n)
    return {
      ok: false,
      reason: "Tidak ada sisa untuk didistribusikan: item sudah 100%.",
    };
  const n = BigInt(range.length);
  const per = available / n;
  const residue = available % n;
  let rem = residue;
  const refilled = okSum(cells) - outside;
  const next = new Map(cells);
  let overwritten = 0;
  for (const w of range) {
    if (next.has(w)) overwritten++;
    const p = per + (rem > 0n ? 1n : 0n);
    if (rem > 0n) rem--;
    if (p === 0n) next.delete(w);
    else next.set(w, { kind: "ok", p });
  }
  return {
    ok: true,
    cells: next,
    available,
    outside,
    refilled,
    residue,
    weekCount: range.length,
    per,
    overwritten,
  };
}

// ------------------------------------------------------------ status

export type ItemState = "kosong" | "sebagian" | "lengkap" | "berlebih";

export interface ItemStatus {
  total: bigint;
  remaining: bigint;
  state: ItemState;
  /** Minggu dengan isian tidak sah. */
  invalid: number[];
  /** Minggu di luar kalender kontrak (kesalahan periode). */
  outside: number[];
  /** Wajib dijadwalkan: nilai item > 0. */
  required: boolean;
  /**
   * Total dan sisa dapat dihitung (tidak ada isian tidak sah). Bila false,
   * total/sisa hanya parsial dan ditampilkan "—" (prinsip sama dengan RAB).
   */
  computable: boolean;
}

export function itemStatus(
  cells: ItemCells,
  weekCount: number,
  required: boolean,
): ItemStatus {
  const total = okSum(cells);
  const invalid: number[] = [];
  const outside: number[] = [];
  for (const [w, c] of cells) {
    if (w < 1 || w > weekCount) outside.push(w);
    else if (c.kind === "raw") invalid.push(w);
  }
  const state: ItemState =
    total > FULL
      ? "berlebih"
      : total === FULL
        ? "lengkap"
        : total === 0n && cells.size === 0
          ? "kosong"
          : "sebagian";
  return {
    total,
    remaining: FULL - total,
    state,
    invalid: invalid.sort((a, b) => a - b),
    outside: outside.sort((a, b) => a - b),
    required,
    computable: invalid.length === 0,
  };
}

export interface ScheduleSummary {
  items: Map<string, ItemStatus>;
  /** Rencana mingguan proyek (persen skala PROP_DP), indeks 0 = minggu 1. Null bila RAB belum valid. */
  weekly: bigint[] | null;
  cumulative: bigint[] | null;
  /** Total bobot terjadwal (persen proyek). */
  total: bigint | null;
  /** Ada isian tidak sah: total/rekap hanya sementara (parsial). */
  provisional: boolean;
  /** Minggu (indeks 0 = minggu 1) yang memuat isian tidak sah. */
  affectedWeeks: boolean[];
  counts: {
    required: number;
    complete: number;
    partial: number;
    empty: number;
    over: number;
    invalidCells: number;
    outsideCells: number;
  };
  /** Jadwal milik item yang tidak lagi ada di RAB (tidak dibuang diam-diam). */
  orphans: string[];
  /** Kesalahan yang memblokir penyimpanan. */
  errorCount: number;
  ready: boolean;
  reasons: string[];
}

export function summarize(
  basis: ScheduleBasis,
  schedule: Schedule,
  weekCount: number,
  calendarOk = true,
): ScheduleSummary {
  const items = new Map<string, ItemStatus>();
  const counts = {
    required: 0,
    complete: 0,
    partial: 0,
    empty: 0,
    over: 0,
    invalidCells: 0,
    outsideCells: 0,
  };
  const num = Array.from({ length: weekCount }, () => 0n);
  const affectedWeeks = Array.from({ length: weekCount }, () => false);
  let totalNum = 0n;
  for (const id of basis.itemIds) {
    const value = basis.value.get(id);
    const cells = schedule.get(id) ?? EMPTY_CELLS;
    const st = itemStatus(cells, weekCount, value != null && value > 0n);
    items.set(id, st);
    if (st.required) {
      counts.required++;
      if (st.state === "lengkap") counts.complete++;
    }
    if (st.state === "berlebih") counts.over++;
    else if (st.required && st.state === "sebagian") counts.partial++;
    else if (st.required && st.state === "kosong") counts.empty++;
    counts.invalidCells += st.invalid.length;
    for (const w of st.invalid) affectedWeeks[w - 1] = true;
    counts.outsideCells += st.outside.length;
    if (value != null)
      for (const [w, c] of cells)
        if (c.kind === "ok" && w >= 1 && w <= weekCount) {
          num[w - 1]! += value * c.p;
          totalNum += value * c.p;
        }
  }
  const known = new Set(basis.itemIds);
  const orphans = [...schedule.keys()].filter((id) => !known.has(id));

  let weekly: bigint[] | null = null;
  let cumulative: bigint[] | null = null;
  let total: bigint | null = null;
  if (basis.valid) {
    weekly = num.map((n) => n / basis.work);
    let run = 0n;
    cumulative = num.map((n) => {
      run += n;
      return run / basis.work;
    });
    total = totalNum / basis.work;
  }
  const errorCount = counts.invalidCells + counts.over + counts.outsideCells;
  const reasons: string[] = [];
  if (!basis.valid) reasons.push("RAB belum valid atau nilai pekerjaan nol.");
  if (!calendarOk) reasons.push("Kalender kontrak tidak valid.");
  const incomplete = counts.required - counts.complete - counts.over;
  if (incomplete > 0)
    reasons.push(`${incomplete} pekerjaan belum dijadwalkan lengkap.`);
  if (counts.over > 0)
    reasons.push(`${counts.over} pekerjaan melebihi 100% progres item.`);
  if (counts.invalidCells > 0)
    reasons.push(`${counts.invalidCells} isian tidak sah.`);
  if (counts.outsideCells > 0)
    reasons.push(`${counts.outsideCells} isian di luar periode kontrak.`);
  if (orphans.length > 0)
    reasons.push(
      `${orphans.length} jadwal milik pekerjaan yang dihapus dari RAB.`,
    );
  // Total kontribusi tepat 100% pada skala PROP_DP (bukan sekadar mendekati).
  if (basis.valid && total !== FULL && reasons.length === 0)
    reasons.push("Total kontribusi proyek belum tepat 100%.");
  return {
    items,
    weekly,
    cumulative,
    total,
    provisional: counts.invalidCells > 0,
    affectedWeeks,
    counts,
    orphans,
    errorCount,
    ready: reasons.length === 0,
    reasons,
  };
}

// ------------------------------------------------- agregasi kelompok

export interface GroupAggregate {
  /** Jumlah nilai item turunan; null bila ada yang belum dapat dihitung. */
  value: bigint | null;
  /** Σ nilai × proporsi per minggu (indeks 0 = minggu 1). */
  weekNum: bigint[];
  totalNum: bigint;
  /** Minggu (mulai 1) dengan isian tidak sah pada item turunan. */
  invalidWeeks: Set<number>;
}

/** Agregasi kelompok dari item turunan saja (tanpa menghitung kelompok dua kali). */
export function groupAggregates(
  basis: ScheduleBasis,
  schedule: Schedule,
  weekCount: number,
): Map<string, GroupAggregate> {
  const out = new Map<string, GroupAggregate>();
  for (const r of basis.rows)
    if (r.kind === "kelompok")
      out.set(r.id, {
        value: 0n,
        weekNum: Array.from({ length: weekCount }, () => 0n),
        totalNum: 0n,
        invalidWeeks: new Set(),
      });
  for (const id of basis.itemIds) {
    const value = basis.value.get(id) ?? null;
    const cells = schedule.get(id) ?? EMPTY_CELLS;
    for (const g of ancestorIds(basis.rows, id)) {
      const agg = out.get(g);
      if (!agg) continue;
      agg.value = agg.value == null || value == null ? null : agg.value + value;
      for (const [w, c] of cells)
        if (c.kind === "raw" && w >= 1 && w <= weekCount)
          agg.invalidWeeks.add(w);
      if (value == null) continue;
      for (const [w, c] of cells)
        if (c.kind === "ok" && w >= 1 && w <= weekCount) {
          agg.weekNum[w - 1]! += value * c.p;
          agg.totalNum += value * c.p;
        }
    }
  }
  return out;
}

/**
 * Nilai tampil agregat: mode Bobot = kontribusi terhadap proyek; mode Progres
 * = progres kelompok tertimbang nilai (Σ nilai × proporsi ÷ Σ nilai). Null bila
 * tidak ada dasar perhitungan.
 */
export function aggregateValue(
  num: bigint,
  agg: GroupAggregate,
  mode: ScheduleMode,
  basis: ScheduleBasis,
): bigint | null {
  if (!basis.valid || agg.value == null) return null;
  if (mode === "bobot") return divRound(num, basis.work);
  return agg.value === 0n ? null : divRound(num, agg.value);
}

// ------------------------------------------------- sinkronisasi RAB

export interface SnapshotItem {
  /** Nilai item sebelum pajak (skala TOTAL_DP RAB), null = belum dapat dihitung. */
  value: string | null;
  code: string;
  desc: string;
  /** Item sudah dihapus dari RAB, jadwal lamanya disimpan untuk ditinjau. */
  removed?: true;
}

/**
 * Referensi RAB saat jadwal terakhir disimpan. Hanya nilai pekerjaan sebelum
 * pajak dan identitas item: pajak, nilai kontrak resmi dan selisih
 * rekonsiliasi tidak disimpan sehingga tidak pernah memicu sinkronisasi.
 */
export interface BasisSnapshot {
  v: 2;
  /** Nilai pekerjaan (penyebut bobot); null bila RAB belum valid. */
  work: string | null;
  items: Record<string, SnapshotItem>;
}

export function basisSnapshot(
  basis: ScheduleBasis,
  carry?: { previous: BasisSnapshot | null; schedule: Schedule },
): BasisSnapshot {
  const paths = codePaths(basis.rows);
  const items: Record<string, SnapshotItem> = {};
  for (const r of basis.rows) {
    if (r.kind !== "item") continue;
    const v = basis.value.get(r.id);
    items[r.id] = {
      value: v == null ? null : v.toString(),
      code: paths.get(r.id) ?? r.code,
      desc: r.description,
    };
  }
  // Jadwal milik item terhapus tetap disimpan; identitas lamanya ikut dibawa
  // agar daftar perubahan tetap dapat ditinjau sampai pengguna membuangnya.
  if (carry)
    for (const id of carry.schedule.keys()) {
      const prev = carry.previous?.items[id];
      if (!items[id] && prev) items[id] = { ...prev, removed: true };
    }
  return { v: 2, work: basis.valid ? basis.work.toString() : null, items };
}

/** Baca snapshot tersimpan (input luar). Format lama {id: nilai} tetap dibaca. */
export function readSnapshot(data: unknown): BasisSnapshot | null {
  if (!data || typeof data !== "object") return null;
  const o = data as Record<string, unknown>;
  const num = (x: unknown) =>
    typeof x === "string" && /^-?\d+$/.test(x) ? x : null;
  if (o.v === 2 && o.items && typeof o.items === "object") {
    const items: Record<string, SnapshotItem> = {};
    for (const [id, raw] of Object.entries(
      o.items as Record<string, unknown>,
    )) {
      if (!raw || typeof raw !== "object") continue;
      const it = raw as Record<string, unknown>;
      items[id] = {
        value: num(it.value),
        code: typeof it.code === "string" ? it.code : "",
        desc: typeof it.desc === "string" ? it.desc : "",
        ...(it.removed === true ? { removed: true as const } : {}),
      };
    }
    return { v: 2, work: num(o.work), items };
  }
  // Format T01C-2AB: hanya nilai per item, tanpa penyebut.
  const items: Record<string, SnapshotItem> = {};
  for (const [id, v] of Object.entries(o))
    items[id] = { value: num(v), code: "", desc: "" };
  return { v: 2, work: null, items };
}

/**
 * A nilai: nilai dasar item berubah. B bobot: nilai sama, bobot berubah karena
 * nilai pekerjaan (penyebut) berubah. C baru. D dihapus. E lain: kode/uraian
 * berubah tanpa memengaruhi bobot.
 */
export type SyncKind = "nilai" | "bobot" | "baru" | "dihapus" | "lain";

export interface SyncChange {
  id: string;
  kind: SyncKind;
  code: string;
  desc: string;
  before: { value: bigint | null; weight: bigint | null } | null;
  after: { value: bigint | null; weight: bigint | null } | null;
  /** Item memiliki isian jadwal. */
  scheduled: boolean;
}

export interface SyncReport {
  /** Item RAB baru sejak jadwal terakhir disimpan. */
  added: string[];
  /** Jadwal yang itemnya sudah tidak ada di RAB (masih tersimpan, belum dibuang). */
  removed: string[];
  /** Item yang nilai dasarnya berubah. */
  changed: string[];
  /** Item yang hanya bobotnya berubah karena penyebut RAB berubah. */
  reweighted: string[];
  changes: SyncChange[];
  /** RAB berbeda dari referensi tersimpan: hasil sinkronisasi perlu disimpan. */
  pending: boolean;
}

const ORDER: Record<SyncKind, number> = {
  nilai: 0,
  bobot: 1,
  baru: 2,
  dihapus: 3,
  lain: 4,
};

export function syncReport(
  basis: ScheduleBasis,
  saved: BasisSnapshot | null,
  schedule: Schedule,
): SyncReport {
  const known = new Set(basis.itemIds);
  const removed = [...schedule.keys()].filter((id) => !known.has(id));
  const empty: SyncReport = {
    added: [],
    removed,
    changed: [],
    reweighted: [],
    changes: [],
    pending: false,
  };
  if (!saved) return empty;
  const paths = codePaths(basis.rows);
  const prevWork = saved.work == null ? null : BigInt(saved.work);
  const weightOf = (v: bigint | null, work: bigint | null) =>
    v == null || work == null || work <= 0n ? null : (v * FULL) / work;
  const changes: SyncChange[] = [];
  let pending = false;
  for (const r of basis.rows) {
    if (r.kind !== "item") continue;
    const v = basis.value.get(r.id) ?? null;
    const after = { value: v, weight: itemWeight(basis, r.id) };
    const scheduled = !!schedule.get(r.id)?.size;
    const code = paths.get(r.id) ?? r.code;
    const prev = saved.items[r.id];
    if (!prev || prev.removed) {
      changes.push({
        id: r.id,
        kind: "baru",
        code,
        desc: r.description,
        before: null,
        after,
        scheduled,
      });
      pending = true;
      continue;
    }
    const pv = prev.value == null ? null : BigInt(prev.value);
    const before = { value: pv, weight: weightOf(pv, prevWork) };
    const kind: SyncKind | null =
      pv !== v
        ? "nilai"
        : prevWork != null && before.weight !== after.weight
          ? "bobot"
          : (prev.code && prev.code !== code) ||
              (prev.desc && prev.desc !== r.description)
            ? "lain"
            : null;
    if (!kind) continue;
    pending = true;
    changes.push({
      id: r.id,
      kind,
      code,
      desc: r.description,
      before,
      after,
      scheduled,
    });
  }
  for (const [id, prev] of Object.entries(saved.items)) {
    if (known.has(id)) continue;
    if (!prev.removed) pending = true;
    const pv = prev.value == null ? null : BigInt(prev.value);
    const scheduled = !!schedule.get(id)?.size;
    if (!scheduled && prev.removed) continue;
    changes.push({
      id,
      kind: "dihapus",
      code: prev.code,
      desc: prev.desc,
      before: { value: pv, weight: weightOf(pv, prevWork) },
      after: null,
      scheduled,
    });
  }
  for (const id of removed)
    if (!saved.items[id])
      changes.push({
        id,
        kind: "dihapus",
        code: "",
        desc: "",
        before: null,
        after: null,
        scheduled: true,
      });
  changes.sort((x, y) => ORDER[x.kind] - ORDER[y.kind]);
  return {
    added: changes.filter((c) => c.kind === "baru").map((c) => c.id),
    removed,
    changed: changes.filter((c) => c.kind === "nilai").map((c) => c.id),
    reweighted: changes.filter((c) => c.kind === "bobot").map((c) => c.id),
    changes,
    pending,
  };
}

// --------------------------------------------------------------- rekap

export interface RecapWeek {
  /** Rencana mingguan dan kumulatif (persen proyek, skala PROP_DP). */
  plan: bigint | null;
  planCum: bigint | null;
  /** Realisasi resmi mingguan dan kumulatif (persen proyek); null = belum disahkan. */
  real: number | null;
  realCum: number | null;
  /** Kumulatif realisasi resmi − kumulatif rencana (poin); null bila tidak dapat dibandingkan. */
  dev: number | null;
  /** Rencana minggu ini parsial karena ada isian tidak sah. */
  planAffected: boolean;
  /** Kumulatif terdampak isian tidak sah pada minggu ini atau sebelumnya. */
  cumAffected: boolean;
}

/**
 * Lima baris rekap proyek. Selalu dalam kontribusi terhadap proyek (tidak
 * bergantung mode input, pencarian, buka/tutup kelompok, atau baris terlihat).
 * Deviasi tidak ditampilkan untuk minggu yang kumulatif rencananya parsial.
 */
export function recapWeeks(
  summary: Pick<ScheduleSummary, "weekly" | "cumulative" | "affectedWeeks">,
  realization: readonly (number | null)[] | null,
  weekCount: number,
): RecapWeek[] {
  const out: RecapWeek[] = [];
  let affected = false;
  for (let i = 0; i < weekCount; i++) {
    const planAffected = summary.affectedWeeks[i] ?? false;
    affected ||= planAffected;
    const realCum = realization?.[i] ?? null;
    const prevCum = i === 0 ? 0 : (realization?.[i - 1] ?? null);
    const planCum = summary.cumulative?.[i] ?? null;
    out.push({
      plan: summary.weekly?.[i] ?? null,
      planCum,
      real: realCum == null || prevCum == null ? null : realCum - prevCum,
      realCum,
      dev:
        realCum == null || planCum == null || affected
          ? null
          : roundPoints(realCum - Number(planCum) / Number(ONE)),
      planAffected,
      cumAffected: affected,
    });
  }
  return out;
}

/** Hindari −0,0000 akibat galat float pada deviasi yang sebenarnya nol. */
function roundPoints(v: number): number {
  const r = Math.round(v * 1e6) / 1e6;
  return Object.is(r, -0) ? 0 : r;
}

// ------------------------------------------------------ serialisasi

export type ScheduleEntries = Record<string, Record<string, string>>;

/** Hanya sel sah yang dapat disimpan; pemanggil wajib menolak sel mentah lebih dulu. */
export function serializeSchedule(schedule: Schedule): ScheduleEntries {
  const out: ScheduleEntries = {};
  for (const [id, cells] of schedule) {
    const row: Record<string, string> = {};
    for (const [w, c] of cells) {
      if (c.kind !== "ok")
        throw new Error(
          "Jadwal berisi isian tidak sah dan tidak dapat disimpan.",
        );
      row[String(w)] = c.p.toString();
    }
    if (Object.keys(row).length) out[id] = row;
  }
  return out;
}

/** Baca data tersimpan (input luar: unknown). Entri rusak diabaikan. */
export function deserializeSchedule(data: unknown): Schedule {
  const out = new Map<string, ItemCells>();
  if (!data || typeof data !== "object") return out;
  for (const [id, row] of Object.entries(data as Record<string, unknown>)) {
    if (!row || typeof row !== "object") continue;
    const cells = new Map<number, Cell>();
    for (const [w, p] of Object.entries(row as Record<string, unknown>)) {
      const week = Number(w);
      if (!Number.isInteger(week) || typeof p !== "string" || !/^\d+$/.test(p))
        continue;
      cells.set(week, { kind: "ok", p: BigInt(p) });
    }
    if (cells.size) out.set(id, cells);
  }
  return out;
}

export function scheduleKey(schedule: Schedule): string {
  const ids = [...schedule.keys()].sort();
  return ids
    .map((id) => {
      const cells = schedule.get(id)!;
      const ws = [...cells.keys()].sort((a, b) => a - b);
      return `${id}:${ws
        .map((w) => {
          const c = cells.get(w)!;
          return `${w}=${c.kind === "ok" ? c.p : `!${c.text}`}`;
        })
        .join(",")}`;
    })
    .join("|");
}

/** Bagi rata 100% ke minggu from..to (data simulasi), residu deterministik. */
export function evenCells(from: number, to: number): ItemCells {
  const weeks: number[] = [];
  for (let w = from; w <= to; w++) weeks.push(w);
  const r = distributeEven(EMPTY_CELLS, weeks);
  return r.ok ? r.cells : EMPTY_CELLS;
}

/** Sel dari persen item eksplisit per minggu (data simulasi). */
export function cellsFromPercents(
  entries: readonly [week: number, percent: string][],
): ItemCells {
  const m = new Map<number, Cell>();
  for (const [w, pct] of entries) {
    const p = parsePercent(pct);
    if (p.ok) m.set(w, { kind: "ok", p: p.v });
  }
  return m;
}
