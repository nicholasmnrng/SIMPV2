/**
 * Batas server untuk kontrak dan RAB: validasi identitas PR-01, konversi angka
 * isian (id-ID) ↔ database (teks bertitik) dan pemeriksaan baris RAB dari klien.
 * Input luar diterima sebagai unknown (CODE_QUALITY 1). Database memeriksa ulang.
 */
import { dayNumber } from "@/features/schedule/calendar";
import { isIsoDate, isUuid, type Parsed, text } from "@/shared/form-state";
import { codePaths, RATE_DP, validateRab } from "./calc";
import { normalizeIdNumber, parseDecimal, PRICE_DP } from "./decimal";
import type { RabRow } from "./types";

export const IDENTITY_FIELDS = [
  "location",
  "fiscalYear",
  "agency",
  "consultant",
  "contractor",
  "documentNumber",
  "documentDate",
  "startDate",
  "endDate",
  "taxRate",
  "officialValue",
] as const;
export type IdentityField = (typeof IDENTITY_FIELDS)[number];

export const IDENTITY_LABEL: Record<IdentityField, string> = {
  location: "Lokasi",
  fiscalYear: "Tahun anggaran",
  agency: "Instansi",
  consultant: "Konsultan",
  contractor: "Kontraktor",
  documentNumber: "Nomor kontrak",
  documentDate: "Tanggal kontrak",
  startDate: "Tanggal mulai",
  endDate: "Tanggal selesai",
  taxRate: "Tarif PPN",
  officialValue: "Nilai kontrak awal",
};

/** Nilai untuk save_contract_identity (kunci kolom database, teks; kosong = null). */
export interface IdentityPayload {
  location: string;
  fiscal_year: string;
  agency: string;
  consultant: string;
  contractor: string;
  document_number: string;
  document_date: string;
  start_date: string;
  end_date: string;
  tax_rate: string;
  official_value: string;
}

const TEXT_LIMIT: Partial<Record<IdentityField, number>> = {
  location: 200,
  agency: 200,
  consultant: 200,
  contractor: 200,
  documentNumber: 120,
};

/** Durasi inklusif (hari pertama dan terakhir dihitung); null bila belum lengkap/tidak sah. */
export function durationDays(start: string, end: string): number | null {
  const a = dayNumber(start);
  const b = dayNumber(end);
  if (a == null || b == null || b < a) return null;
  return b - a + 1;
}

/**
 * Identitas boleh belum lengkap selama draf (PRD 04: simpan kemajuan), tetapi
 * isian yang diisi harus sah.
 */
export function parseIdentity(
  input: Record<string, unknown>,
): Parsed<IdentityPayload> {
  const errors: Record<string, string> = {};
  const v = Object.fromEntries(
    IDENTITY_FIELDS.map((f) => [f, text(input[f])]),
  ) as Record<IdentityField, string>;

  for (const [f, max] of Object.entries(TEXT_LIMIT) as [
    IdentityField,
    number,
  ][])
    if (v[f].length > max) errors[f] = `Maksimal ${max} karakter.`;

  if (v.fiscalYear) {
    const y = Number(v.fiscalYear);
    if (!/^\d{4}$/.test(v.fiscalYear) || y < 2000 || y > 2100)
      errors.fiscalYear = "Isi tahun 2000–2100.";
  }
  for (const f of ["documentDate", "startDate", "endDate"] as const)
    if (v[f] && !isIsoDate(v[f])) errors[f] = "Tanggal tidak sah.";
  if (
    !errors.startDate &&
    !errors.endDate &&
    v.startDate &&
    v.endDate &&
    v.endDate < v.startDate
  )
    errors.endDate = "Tanggal selesai tidak boleh sebelum tanggal mulai.";

  let taxRate = "";
  if (v.taxRate) {
    const n = normalizeIdNumber(v.taxRate.replace(/%$/, ""));
    const p = parseDecimal(v.taxRate.replace(/%$/, ""), RATE_DP);
    if (!n || !p.ok) errors.taxRate = "Isi persen 0–100, maksimal 4 desimal.";
    else if (Number(n) > 100)
      errors.taxRate = "Tarif tidak boleh lebih dari 100%.";
    else taxRate = n;
  }
  let officialValue = "";
  if (v.officialValue) {
    const n = normalizeIdNumber(v.officialValue);
    const p = parseDecimal(v.officialValue, PRICE_DP);
    if (!n || !p.ok)
      errors.officialValue = "Isi rupiah tidak negatif, maksimal 2 desimal.";
    else if ((n.split(".")[0] ?? "").replace(/^0+/, "").length > 18)
      errors.officialValue = "Nilai terlalu besar.";
    else officialValue = n;
  }

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      location: v.location,
      fiscal_year: v.fiscalYear,
      agency: v.agency,
      consultant: v.consultant,
      contractor: v.contractor,
      document_number: v.documentNumber,
      document_date: v.documentDate,
      start_date: v.startDate,
      end_date: v.endDate,
      tax_rate: taxRate,
      official_value: officialValue,
    },
  };
}

/** Isian PR-01 yang masih kosong (untuk "masih perlu dilengkapi"). */
export function missingIdentity(
  values: Readonly<Record<IdentityField, string>>,
): IdentityField[] {
  return IDENTITY_FIELDS.filter((f) => !values[f].trim());
}

/**
 * PR-01 sebagai syarat aktivasi: teks sama dengan contract_activation_issues
 * di database. Kosong bila identitas lengkap; draf tetap boleh disimpan.
 */
export function identityActivationIssues(
  values: Readonly<Record<IdentityField, string>>,
): string[] {
  const missing = missingIdentity(values);
  return missing.length
    ? [
        `Lengkapi identitas kontrak: ${missing.map((f) => IDENTITY_LABEL[f]).join(", ")}.`,
      ]
    : [];
}

/**
 * Angka database ("1250.500000") ke teks isian id-ID seperti editor T01
 * ("1.250,5"): pemisah ribuan titik, desimal koma, tanpa nol di belakang.
 */
export function dbNumberToInput(v: string | number | null): string {
  if (v == null) return "";
  const s = String(v);
  if (!/^-?\d+(\.\d+)?$/.test(s)) return s;
  const [int = "0", frac = ""] = s.split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const tail = frac.replace(/0+$/, "");
  return tail ? `${grouped},${tail}` : grouped;
}

/** Angka isian ke teks bertitik untuk database; "" bila kosong/tidak sah (ditolak validasi). */
export function inputToDbNumber(v: string): string {
  return normalizeIdNumber(v) ?? "";
}

export interface DbRabRow {
  id: string;
  parentId: string | null;
  kind: RabRow["kind"];
  code: string;
  description: string;
  unit: string;
  volume: string;
  unitPrice: string;
}

/**
 * Baris RAB dari klien (unknown) → baris tervalidasi untuk save_rab. Aturan
 * sama dengan editor (validateRab); kesalahan apa pun menolak seluruh simpan.
 */
export function parseRabRows(
  input: unknown,
): { ok: true; rows: DbRabRow[] } | { ok: false; message: string } {
  if (!Array.isArray(input) || input.length > 5000)
    return {
      ok: false,
      message: "Data RAB tidak sah atau lebih dari 5.000 baris.",
    };
  const rows: RabRow[] = [];
  for (const item of input) {
    if (typeof item !== "object" || item === null)
      return { ok: false, message: "Data RAB tidak sah." };
    const get = (k: string): unknown => Reflect.get(item, k);
    const str = (k: string) => {
      const x = get(k);
      return typeof x === "string" ? x : "";
    };
    const kind = get("kind");
    const parentId = get("parentId");
    if ((kind !== "kelompok" && kind !== "item") || !str("id"))
      return { ok: false, message: "Data RAB tidak sah." };
    if (parentId !== null && typeof parentId !== "string")
      return { ok: false, message: "Data RAB tidak sah." };
    rows.push({
      id: str("id"),
      parentId,
      kind,
      code: str("code").trim(),
      description: str("description").trim(),
      unit: kind === "item" ? str("unit").trim() : "",
      volume: kind === "item" ? str("volume") : "",
      unitPrice: kind === "item" ? str("unitPrice") : "",
    });
  }
  const order = new Map(rows.map((r, i) => [r.id, i]));
  if (order.size !== rows.length)
    return { ok: false, message: "Data RAB tidak sah: baris ganda." };
  for (const [i, r] of rows.entries()) {
    const p = r.parentId == null ? -1 : (order.get(r.parentId) ?? Infinity);
    if (p >= i)
      return { ok: false, message: "Data RAB tidak sah: urutan induk." };
  }
  const { errorCount } = validateRab(rows);
  if (errorCount > 0)
    return {
      ok: false,
      message: `Belum tersimpan: ${errorCount} isian perlu diperbaiki.`,
    };
  return {
    ok: true,
    rows: rows.map((r) => ({
      ...r,
      volume: r.kind === "item" ? inputToDbNumber(r.volume) : "",
      unitPrice: r.kind === "item" ? inputToDbNumber(r.unitPrice) : "",
    })),
  };
}

/**
 * Impor ulang memakai identitas pekerjaan yang sudah ada bila kode lengkapnya
 * sama (IV.A.1), sehingga berkas yang sama tidak menggandakan item dan
 * identitas stabil untuk jadwal/laporan. Baris lain tetap ber-ID sementara.
 */
export function assignStableIds(
  imported: readonly RabRow[],
  current: readonly RabRow[],
): RabRow[] {
  const existing = new Map<string, string>();
  const currentPaths = codePaths(current);
  for (const r of current) {
    const path = currentPaths.get(r.id);
    if (path && isUuid(r.id)) existing.set(path.toUpperCase(), r.id);
  }
  const paths = codePaths(imported);
  const used = new Set<string>();
  const map = new Map<string, string>();
  for (const r of imported) {
    const hit = existing.get((paths.get(r.id) ?? "").toUpperCase());
    if (hit && !used.has(hit)) {
      map.set(r.id, hit);
      used.add(hit);
    } else map.set(r.id, r.id);
  }
  return imported.map((r) => ({
    ...r,
    id: map.get(r.id) ?? r.id,
    parentId: r.parentId ? (map.get(r.parentId) ?? r.parentId) : null,
  }));
}
