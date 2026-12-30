/**
 * Mesin hitung CCO & Addendum (fungsi murni). Memakai presisi dan dasar nilai
 * modul RAB: nilai item = volume × harga (skala VALUE_DP), bobot = nilai item /
 * nilai pekerjaan sebelum pajak; kelompok hanya agregasi anak.
 */
import {
  codePaths,
  computeRab,
  insertChild,
  RATE_DP,
  TOTAL_DP,
} from "@/features/rab/calc";
import {
  formatScaled,
  parseDecimal,
  percentOf,
  PRICE_DP,
  rescale,
  VALUE_DP,
  VOLUME_DP,
} from "@/features/rab/decimal";
import type { RabContract, RabRow } from "@/features/rab/types";
import { addDaysIso } from "@/features/schedule/calendar";
import type {
  ChangeKind,
  ChangePhase,
  ContractChange,
  ItemEdit,
} from "./types";

export const EMPTY_EDIT: ItemEdit = {
  add: "",
  reduce: "",
  price: "",
  removed: false,
};

export const KIND_LABEL: Record<ChangeKind, string> = {
  cco: "Usulan CCO",
  addendum: "Addendum",
  jadwal: "Revisi jadwal",
};

export const KIND_HINT: Record<ChangeKind, string> = {
  cco: "Usulan perubahan pekerjaan: volume, harga, pekerjaan baru atau dihapus. Belum mengubah kontrak.",
  addendum:
    "Pencatatan addendum yang sudah disahkan. Dapat diaktivasi setelah lolos pemeriksaan.",
  jadwal:
    "Revisi target jadwal saja. Harga dan volume tetap sama dengan kontrak dasar.",
};

export type ParsedInput =
  { ok: true; v: bigint } | { ok: false; message: string };

const REASON: Record<string, string> = {
  format: "Format angka tidak dikenali",
  negatif: "Tidak boleh negatif",
  desimal: "Desimal melebihi batas",
};

/** Input kosong = 0 (atau `fallback`); koma desimal Indonesia diterima. */
export function parseInput(
  text: string,
  dp: number,
  fallback: bigint = 0n,
): ParsedInput {
  if (text.trim() === "") return { ok: true, v: fallback };
  const p = parseDecimal(text, dp);
  if (p.ok) return { ok: true, v: p.scaled };
  return { ok: false, message: REASON[p.reason] ?? "Angka tidak sah" };
}

export const formatVolume = (v: bigint) =>
  formatScaled(v, VOLUME_DP, { min: 0, max: 6 });
export const formatPrice = (v: bigint) =>
  formatScaled(v, PRICE_DP, { min: 0, max: 2 });

export type LineField = "add" | "reduce" | "price" | "new";

export interface LineIssue {
  field: LineField;
  message: string;
}

export interface ChangeLine {
  id: string;
  /** Baris tampil (item baru atau item lama dengan nilai akhir). */
  row: RabRow;
  isNew: boolean;
  removed: boolean;
  changed: boolean;
  volBase: bigint | null;
  add: bigint | null;
  reduce: bigint | null;
  volFinal: bigint | null;
  priceBase: bigint | null;
  priceNew: bigint | null;
  /** Nilai pada skala VALUE_DP. */
  valueBase: bigint | null;
  valueNew: bigint | null;
  delta: bigint | null;
  weightBase: number | null;
  weightNew: number | null;
  /** Selisih bobot dalam poin persentase. */
  weightDelta: number | null;
  /** Realisasi resmi kumulatif (skala VOLUME_DP); item baru 0. */
  realized: bigint;
  /** Progres fisik item pada dasar lama / baru (%); null bila pembagi nol. */
  progressBase: number | null;
  progressNew: number | null;
  issues: LineIssue[];
  /** Kelebihan realisasi terhadap volume akhir (skala VOLUME_DP). */
  conflict: { excess: bigint; message: string } | null;
}

export interface ChangeEvaluation {
  /** Urutan tampil: baris dasar + item baru, termasuk item yang dihapus. */
  displayRows: RabRow[];
  /** Baris versi baru (item dihapus dibuang, nilai akhir diterapkan). */
  finalRows: RabRow[];
  paths: Map<string, string>;
  lines: Map<string, ChangeLine>;
  /** Nilai kelompok (agregasi anak) dasar dan baru. */
  groupBase: Map<string, bigint | null>;
  groupNew: Map<string, bigint | null>;
  workBase: bigint;
  workNew: bigint | null;
  deltaWork: bigint | null;
  /** Hasil hitung termasuk pajak kontrak (skala TOTAL_DP). */
  totalBase: bigint | null;
  totalNew: bigint | null;
  deltaTotal: bigint | null;
  /** Selisih nilai kontrak terhadap nilai lama (%); null bila nilai lama nol. */
  deltaPct: number | null;
  durationBase: number;
  durationNew: number | null;
  affected: number;
  errorCount: number;
  conflicts: ChangeLine[];
  /** Progres fisik proyek resmi (%) pada dasar lama dan dasar baru. */
  progressBase: number | null;
  progressNew: number | null;
  complete: boolean;
}

function lineIssuesForNew(row: RabRow): LineIssue[] {
  const out: LineIssue[] = [];
  if (!row.code.trim()) out.push({ field: "new", message: "Kode wajib diisi" });
  if (!row.description.trim())
    out.push({ field: "new", message: "Uraian wajib diisi" });
  if (!row.unit.trim())
    out.push({ field: "new", message: "Satuan wajib diisi" });
  const v = parseDecimal(row.volume, VOLUME_DP);
  if (!v.ok) out.push({ field: "new", message: "Volume tidak sah" });
  const p = parseDecimal(row.unitPrice, PRICE_DP);
  if (!p.ok) out.push({ field: "new", message: "Harga satuan tidak sah" });
  return out;
}

export interface EvaluateInput {
  kind: ChangeKind;
  baseRows: readonly RabRow[];
  contract: RabContract;
  edits: Readonly<Record<string, ItemEdit>>;
  added: readonly RabRow[];
  realized: ReadonlyMap<string, bigint>;
  /** Volume tercatat (resmi dan harian); menahan penghapusan pekerjaan. */
  recorded?: ReadonlyMap<string, bigint>;
  durationBase: number;
  durationText: string;
}

/** Evaluasi draf perubahan terhadap versi dasar. Tidak mengubah input. */
export function evaluateChange(input: EvaluateInput): ChangeEvaluation {
  const { baseRows, contract, edits, added, realized } = input;
  const base = computeRab(baseRows, contract);
  const lines = new Map<string, ChangeLine>();
  let errorCount = 0;

  // Baris tampil: baris dasar lalu item baru disisipkan di bawah kelompoknya.
  let displayRows: RabRow[] = [...baseRows];
  for (const row of added) displayRows = insertChild(displayRows, row);

  const finalRows: RabRow[] = [];
  for (const r of displayRows) {
    if (r.kind === "kelompok") {
      finalRows.push(r);
      continue;
    }
    const isNew = !base.value.has(r.id);
    if (isNew) {
      const issues = lineIssuesForNew(r);
      errorCount += issues.length ? 1 : 0;
      const v = parseDecimal(r.volume, VOLUME_DP);
      const p = parseDecimal(r.unitPrice, PRICE_DP);
      lines.set(r.id, {
        id: r.id,
        row: r,
        isNew: true,
        removed: false,
        changed: true,
        volBase: null,
        add: v.ok ? v.scaled : null,
        reduce: 0n,
        volFinal: v.ok ? v.scaled : null,
        priceBase: null,
        priceNew: p.ok ? p.scaled : null,
        valueBase: null,
        valueNew: v.ok && p.ok ? v.scaled * p.scaled : null,
        delta: v.ok && p.ok ? v.scaled * p.scaled : null,
        weightBase: null,
        weightNew: null,
        weightDelta: null,
        realized: 0n,
        progressBase: null,
        progressNew: v.ok && v.scaled > 0n ? 0 : null,
        issues,
        conflict: null,
      });
      finalRows.push(r);
      continue;
    }
    const e = edits[r.id] ?? EMPTY_EDIT;
    const vb = parseDecimal(r.volume, VOLUME_DP);
    const pb = parseDecimal(r.unitPrice, PRICE_DP);
    const volBase = vb.ok ? vb.scaled : null;
    const priceBase = pb.ok ? pb.scaled : null;
    const issues: LineIssue[] = [];
    const add = parseInput(e.add, VOLUME_DP);
    const reduce = parseInput(e.reduce, VOLUME_DP);
    const price = parseInput(e.price, PRICE_DP, priceBase ?? 0n);
    if (!add.ok) issues.push({ field: "add", message: add.message });
    if (!reduce.ok) issues.push({ field: "reduce", message: reduce.message });
    if (!price.ok) issues.push({ field: "price", message: price.message });
    if (input.kind === "jadwal" && (e.add || e.reduce || e.price || e.removed))
      issues.push({
        field: "add",
        message: "Revisi jadwal tidak mengubah volume atau harga",
      });
    const removed = e.removed;
    let volFinal: bigint | null = null;
    if (removed) volFinal = 0n;
    else if (volBase != null && add.ok && reduce.ok) {
      volFinal = volBase + add.v - reduce.v;
      if (volFinal < 0n) {
        issues.push({
          field: "reduce",
          message: `Pengurangan melebihi volume (${formatVolume(volBase + add.v)} ${r.unit})`,
        });
        volFinal = null;
      }
    }
    const priceNew = price.ok ? price.v : null;
    const rz = realized.get(r.id) ?? 0n;
    let conflict: ChangeLine["conflict"] = null;
    const done = input.recorded?.get(r.id) ?? rz;
    if (removed && done > 0n)
      conflict = {
        excess: done,
        message: `Sudah terealisasi ${formatVolume(done)} ${r.unit}; pekerjaan tidak dapat dihapus`,
      };
    else if (volFinal != null && volFinal < rz)
      conflict = {
        excess: rz - volFinal,
        message: `Volume akhir ${formatVolume(volFinal)} ${r.unit} di bawah realisasi resmi ${formatVolume(rz)} ${r.unit}: kelebihan realisasi ${formatVolume(rz - volFinal)} ${r.unit}`,
      };
    if (issues.length) errorCount++;
    const valueBase = base.value.get(r.id) ?? null;
    const valueNew = removed
      ? 0n
      : volFinal != null && priceNew != null
        ? volFinal * priceNew
        : null;
    const changed =
      removed ||
      (add.ok && add.v !== 0n) ||
      (reduce.ok && reduce.v !== 0n) ||
      (price.ok && priceBase != null && price.v !== priceBase) ||
      issues.length > 0;
    const row: RabRow =
      volFinal != null && priceNew != null && !removed
        ? {
            ...r,
            volume: formatVolume(volFinal),
            unitPrice: formatPrice(priceNew),
          }
        : r;
    lines.set(r.id, {
      id: r.id,
      row,
      isNew: false,
      removed,
      changed,
      volBase,
      add: add.ok ? add.v : null,
      reduce: reduce.ok ? reduce.v : null,
      volFinal,
      priceBase,
      priceNew,
      valueBase,
      valueNew,
      delta:
        valueBase != null && valueNew != null ? valueNew - valueBase : null,
      weightBase: base.weight.get(r.id) ?? null,
      weightNew: null,
      weightDelta: null,
      realized: rz,
      progressBase:
        volBase != null && volBase > 0n ? percentOf(rz, volBase) : null,
      progressNew:
        removed || volFinal == null || volFinal === 0n
          ? null
          : percentOf(rz, volFinal),
      issues,
      conflict,
    });
    if (!removed) finalRows.push(row);
  }

  // Nilai baru per item (termasuk yang belum dapat dihitung) → nilai pekerjaan baru.
  let workNew: bigint | null = 0n;
  for (const l of lines.values()) {
    if (l.removed) continue;
    if (l.valueNew == null) workNew = null;
    else if (workNew != null) workNew += l.valueNew;
  }
  // Bobot baru = nilai item baru / nilai pekerjaan baru (sebelum pajak); nol → null.
  for (const l of lines.values()) {
    const wNew =
      workNew != null && workNew > 0n && l.valueNew != null
        ? percentOf(l.valueNew, workNew)
        : null;
    l.weightNew = l.removed && workNew != null && workNew > 0n ? 0 : wNew;
    l.weightDelta =
      l.weightNew == null
        ? null
        : l.weightNew - (l.weightBase ?? (l.isNew ? 0 : Number.NaN));
    if (l.weightDelta != null && Number.isNaN(l.weightDelta))
      l.weightDelta = null;
  }

  // Agregasi kelompok: dasar dari computeRab, baru dari nilai item baru.
  const byId = new Map(displayRows.map((r) => [r.id, r]));
  const groupNew = new Map<string, bigint | null>();
  for (const r of displayRows)
    if (r.kind === "kelompok") groupNew.set(r.id, 0n);
  for (const l of lines.values()) {
    let p = l.row.parentId ? byId.get(l.row.parentId) : undefined;
    const seen = new Set<string>();
    while (p && !seen.has(p.id)) {
      seen.add(p.id);
      const cur = groupNew.get(p.id) ?? 0n;
      const add = l.removed ? 0n : l.valueNew;
      groupNew.set(p.id, cur == null || add == null ? null : cur + add);
      p = p.parentId ? byId.get(p.parentId) : undefined;
    }
  }
  const groupBase = new Map<string, bigint | null>();
  for (const r of displayRows)
    if (r.kind === "kelompok") groupBase.set(r.id, base.value.get(r.id) ?? 0n);

  const rate = parseDecimal(contract.taxRatePct, RATE_DP);
  const withTax = (work: bigint | null) =>
    work == null || !rate.ok
      ? null
      : rescale(work, VALUE_DP, TOTAL_DP) + work * rate.scaled;
  // Dasar sama dengan modul RAB: hasil hitung = nilai pekerjaan + pajak kontrak.
  const totalBase = base.complete ? base.total : null;
  const totalNew = withTax(workNew);
  const deltaTotal =
    totalBase != null && totalNew != null ? totalNew - totalBase : null;

  const durationNew = (() => {
    if (input.durationText.trim() === "") return input.durationBase;
    const n = Number(input.durationText.trim());
    return Number.isInteger(n) && n > 0 ? n : null;
  })();
  if (durationNew == null) errorCount++;

  const all = [...lines.values()];
  const progressOf = (
    pick: (l: ChangeLine) => [number | null, number | null],
    skipRemoved: boolean,
  ): number | null => {
    let sum = 0;
    for (const l of all) {
      if (skipRemoved && l.removed) continue;
      if (!skipRemoved && l.isNew) continue;
      const [w, f] = pick(l);
      if (w == null) return null;
      sum += (w * (f ?? 0)) / 100;
    }
    return sum;
  };
  return {
    displayRows,
    finalRows,
    paths: codePaths(displayRows),
    lines,
    groupBase,
    groupNew,
    workBase: base.work,
    workNew,
    deltaWork: workNew == null ? null : workNew - base.work,
    totalBase,
    totalNew,
    deltaTotal,
    deltaPct:
      deltaTotal != null && totalBase != null && totalBase !== 0n
        ? percentOf(deltaTotal, totalBase)
        : null,
    durationBase: input.durationBase,
    durationNew,
    affected: all.filter((l) => l.changed).length,
    errorCount,
    conflicts: all.filter((l) => l.conflict != null),
    progressBase: base.complete
      ? progressOf((l) => [l.weightBase, l.progressBase], false)
      : null,
    progressNew:
      workNew != null && workNew > 0n
        ? progressOf((l) => [l.weightNew, l.progressNew], true)
        : null,
    complete: errorCount === 0 && workNew != null,
  };
}

/** Status keberlakuan perubahan pada tanggal `today` (ISO). */
export function changePhase(
  change: ContractChange,
  all: readonly ContractChange[],
  today: string,
): ChangePhase {
  if (!change.activatedAt) return change.status;
  if (change.effectiveDate > today) return "terjadwal";
  const later = all.some(
    (c) =>
      c.id !== change.id &&
      c.slug === change.slug &&
      c.activatedAt &&
      c.effectiveDate <= today &&
      c.effectiveDate > change.effectiveDate,
  );
  return later ? "riwayat" : "berlaku";
}

export const PHASE_LABEL: Record<ChangePhase, string> = {
  draf: "Draf",
  usulan: "Usulan tercatat",
  disahkan: "Disahkan • belum berlaku",
  terjadwal: "Terjadwal berlaku",
  berlaku: "Berlaku",
  riwayat: "Riwayat • hanya baca",
};

export interface VersionEntry {
  /** null = kontrak awal (tanpa dokumen perubahan). */
  changeId: string | null;
  label: string;
  effectiveDate: string;
  /** Tanggal terakhir berlaku (inklusif); null = sampai versi berikut ditetapkan. */
  until: string | null;
  phase: "berlaku" | "riwayat" | "terjadwal";
}

/** Garis waktu versi kontrak dari kontrak awal dan perubahan yang diaktivasi. */
export function versionTimeline(
  original: { label: string; effectiveDate: string },
  changes: readonly ContractChange[],
  today: string,
): VersionEntry[] {
  const activated = changes
    .filter((c) => c.activatedAt)
    .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));
  const entries: Omit<VersionEntry, "until" | "phase">[] = [
    { changeId: null, ...original },
    ...activated.map((c) => ({
      changeId: c.id,
      label: c.versionLabel,
      effectiveDate: c.effectiveDate,
    })),
  ];
  return entries.map((e, i) => {
    const next = entries[i + 1];
    const phase: VersionEntry["phase"] =
      e.effectiveDate > today
        ? "terjadwal"
        : next && next.effectiveDate <= today
          ? "riwayat"
          : "berlaku";
    return {
      ...e,
      until: next ? dayBefore(next.effectiveDate) : null,
      phase,
    };
  });
}

export function dayBefore(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export interface ActivationCheck {
  id:
    | "jenis"
    | "dokumen"
    | "data"
    | "pemetaan"
    | "konflik"
    | "jadwal"
    | "tanggal"
    | "dasar"
    | "surut";
  label: string;
  ok: boolean;
  detail?: string;
}

export interface ActivationContext {
  today: string;
  /** Versi yang berlaku pada tanggal berlaku draf (label). */
  baseAtEffective: string;
  /** Tanggal berlaku seluruh versi yang sudah diaktivasi (dan kontrak awal). */
  effectiveDates: readonly { label: string; date: string }[];
  /** Akhir minggu terakhir yang hasil ukurnya disahkan; null bila belum ada. */
  closedThrough: string | null;
  schedule: { ready: boolean; reasons: string[] } | null;
}

const REQUIRED: [keyof ContractChange, string][] = [
  ["number", "nomor dokumen"],
  ["docDate", "tanggal dokumen"],
  ["effectiveDate", "tanggal berlaku"],
  ["reason", "alasan perubahan"],
];

export function missingFields(change: ContractChange): string[] {
  return REQUIRED.filter(([k]) => String(change[k] ?? "").trim() === "").map(
    ([, label]) => label,
  );
}

/** Syarat aktivasi simulasi (PRD CC-04–CC-07, usulan K4). */
export function activationChecks(
  change: ContractChange,
  ev: ChangeEvaluation,
  ctx: ActivationContext,
): ActivationCheck[] {
  const missing = missingFields(change);
  const mappedOk =
    ev.errorCount === 0 &&
    new Set(ev.finalRows.map((r) => ev.paths.get(r.id))).size ===
      ev.finalRows.length;
  const sameDate = ctx.effectiveDates.find(
    (d) => d.date === change.effectiveDate,
  );
  const later = ctx.effectiveDates.find((d) => d.date > change.effectiveDate);
  const end =
    ev.durationNew == null
      ? null
      : addDaysIso(change.base.start, ev.durationNew - 1);
  const outside =
    change.effectiveDate !== "" &&
    (change.effectiveDate <= change.base.start ||
      (end != null && change.effectiveDate > end));
  const retro =
    ctx.closedThrough != null &&
    change.effectiveDate !== "" &&
    change.effectiveDate <= ctx.closedThrough;
  return [
    {
      id: "jenis",
      label: "Jenis dokumen dapat diaktivasi",
      ok: change.kind !== "cco",
      detail:
        change.kind === "cco"
          ? "Usulan CCO tidak diaktivasi langsung. Catat addendum yang sudah disahkan dari usulan ini."
          : undefined,
    },
    {
      id: "dokumen",
      label: "Dokumen pengesahan tersedia",
      ok: change.status === "disahkan" && change.approvalDoc.trim() !== "",
      detail:
        change.status === "disahkan"
          ? change.approvalDoc
          : "Catat dokumen pengesahan terlebih dahulu.",
    },
    {
      id: "data",
      label: "Data wajib lengkap",
      ok: missing.length === 0 && ev.durationNew != null,
      detail: missing.length
        ? `Lengkapi ${missing.join(", ")}.`
        : ev.durationNew == null
          ? "Durasi baru harus bilangan bulat hari > 0."
          : undefined,
    },
    {
      id: "pemetaan",
      label: "Seluruh pekerjaan terpetakan",
      ok: mappedOk,
      detail: mappedOk
        ? undefined
        : `${ev.errorCount} pekerjaan perlu diperbaiki (input tidak sah, data pekerjaan baru belum lengkap atau kode ganda).`,
    },
    {
      id: "konflik",
      label: "Tidak ada konflik realisasi",
      ok: ev.conflicts.length === 0,
      detail: ev.conflicts.length
        ? `${ev.conflicts.length} pekerjaan: volume akhir di bawah realisasi resmi atau pekerjaan terealisasi dihapus. Perlu keputusan terdokumentasi (usulan K4).`
        : undefined,
    },
    {
      id: "jadwal",
      label: "Jadwal versi baru lengkap (setiap pekerjaan aktif 100%)",
      ok: ctx.schedule?.ready ?? false,
      detail: ctx.schedule
        ? ctx.schedule.ready
          ? undefined
          : ctx.schedule.reasons.join(" ")
        : "Jadwal versi baru belum dapat dihitung.",
    },
    {
      id: "tanggal",
      label: "Tanggal berlaku sesudah versi lain dan dalam masa pelaksanaan",
      ok: !sameDate && !later && !outside && change.effectiveDate !== "",
      detail: sameDate
        ? `${sameDate.label} sudah berlaku mulai tanggal yang sama.`
        : change.effectiveDate !== "" && later
          ? `${later.label} berlaku mulai ${later.date}, sesudah tanggal berlaku dokumen ini.`
          : outside
            ? `Masa pelaksanaan ${change.base.start} sampai ${end ?? "belum ditetapkan"}.`
            : undefined,
    },
    {
      id: "dasar",
      label: "Draf disusun dari versi yang berlaku pada tanggal berlaku",
      ok: ctx.baseAtEffective === change.base.label,
      detail:
        ctx.baseAtEffective === change.base.label
          ? undefined
          : `Dasar draf ${change.base.label}, sedangkan pada tanggal berlaku versi yang berlaku ${ctx.baseAtEffective}. Buat draf baru dari versi tersebut.`,
    },
    {
      id: "surut",
      label: "Tanggal berlaku setelah minggu terakhir yang disahkan",
      ok: !retro,
      detail: retro
        ? `Hasil ukur sudah disahkan s.d. ${ctx.closedThrough}. Aturan berlaku surut menunggu keputusan K4; aktivasi ditahan.`
        : undefined,
    },
  ];
}

/** Persen untuk tampilan (2 desimal, koma Indonesia); null → "—". */
export function formatPercent(v: number | null, dp = 2): string {
  if (v == null || !Number.isFinite(v)) return "\u2014";
  const fixed = Math.abs(v).toFixed(dp);
  const [int = "0", frac = ""] = fixed.split(".");
  const sign = v < 0 && Number(fixed) !== 0 ? "\u2212" : "";
  return `${sign}${int.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}${frac ? `,${frac}` : ""}`;
}

/** Selisih bertanda untuk poin persentase. */
export function formatPoints(v: number | null, dp = 4): string {
  if (v == null || !Number.isFinite(v)) return "\u2014";
  const body = formatPercent(v, dp);
  return v > 0 && Number(Math.abs(v).toFixed(dp)) !== 0 ? `+${body}` : body;
}
