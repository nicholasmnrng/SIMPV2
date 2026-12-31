import type { Database } from "@/shared/supabase/database.types";
import { field, list, text as asText } from "@/shared/json";

/** PR-05 • Kop, logo, pejabat dan urutan tanda tangan per jenis laporan. */
export type DocumentKind = Database["public"]["Enums"]["document_kind"];

export const DOCUMENT_KINDS: readonly DocumentKind[] = [
  "harian",
  "mingguan",
  "bulanan",
  "jadwal",
];

export const KIND_LABEL: Record<DocumentKind, string> = {
  harian: "Laporan harian",
  mingguan: "Laporan mingguan",
  bulanan: "Laporan bulanan",
  jadwal: "Time Schedule",
};

/** Kode sheet master: H, M, B dan TS. */
export const KIND_CODE: Record<DocumentKind, string> = {
  harian: "H",
  mingguan: "M",
  bulanan: "B",
  jadwal: "TS",
};

export const isDocumentKind = (v: unknown): v is DocumentKind =>
  DOCUMENT_KINDS.some((k) => k === v);

export interface Signatory {
  /** "Disetujui Oleh", "Diperiksa Oleh", "Dibuat Oleh". */
  heading: string;
  role: string;
  organization: string;
  name: string;
  position: string;
  nip: string;
}

export interface DocumentSettings {
  agency: string;
  unit: string;
  address: string;
  consultant: string;
  contractor: string;
  activity: string;
  /** Tempat pada baris tanggal tanda tangan. */
  city: string;
  agencyLogo: string;
  contractorLogo: string;
  /** Urutan kiri ke kanan. */
  signatories: Signatory[];
}

export const SETTING_LABEL = {
  agency: "Nama instansi",
  unit: "Dinas atau unit kerja",
  address: "Alamat instansi",
  consultant: "Konsultan",
  contractor: "Kontraktor",
  activity: "Kegiatan atau sub kegiatan",
  city: "Kota tanda tangan",
} as const;
export type SettingField = keyof typeof SETTING_LABEL;
export const SETTING_FIELDS = Object.keys(SETTING_LABEL) as SettingField[];

export const SIGNATORY_LABEL = {
  heading: "Keterangan",
  role: "Peran",
  organization: "Instansi atau perusahaan",
  name: "Nama",
  position: "Jabatan",
  nip: "NIP",
} as const;
export type SignatoryField = keyof typeof SIGNATORY_LABEL;
export const SIGNATORY_FIELDS = Object.keys(
  SIGNATORY_LABEL,
) as SignatoryField[];

export const MAX_SIGNATORIES = 6;
const MAX_LENGTH = 200;

const clean = (v: unknown, k: string) =>
  (asText(field(v, k)) ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_LENGTH);

/** Isi tersimpan atau kiriman formulir → pengaturan dengan bentuk pasti. */
export function parseSettings(v: unknown): DocumentSettings {
  return {
    agency: clean(v, "agency"),
    unit: clean(v, "unit"),
    address: clean(v, "address"),
    consultant: clean(v, "consultant"),
    contractor: clean(v, "contractor"),
    activity: clean(v, "activity"),
    city: clean(v, "city"),
    agencyLogo: clean(v, "agencyLogo"),
    contractorLogo: clean(v, "contractorLogo"),
    signatories: list(v, "signatories")
      .slice(0, MAX_SIGNATORIES)
      .map((s) => ({
        heading: clean(s, "heading"),
        role: clean(s, "role"),
        organization: clean(s, "organization"),
        name: clean(s, "name"),
        position: clean(s, "position"),
        nip: clean(s, "nip"),
      })),
  };
}

/** Kesalahan per isian ("agency", "signatories.0.name"). */
export function settingsErrors(s: DocumentSettings): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const f of ["agency", "contractor", "city"] as const)
    if (!s[f]) errors[f] = `${SETTING_LABEL[f]} wajib diisi.`;
  if (!s.signatories.length)
    errors.signatories = "Isi paling sedikit satu penanda tangan.";
  s.signatories.forEach((p, i) => {
    for (const f of ["heading", "role", "name"] as const)
      if (!p[f])
        errors[`signatories.${i}.${f}`] = `${SIGNATORY_LABEL[f]} wajib diisi.`;
  });
  return errors;
}

export interface ContractParties {
  location: string;
  agency: string;
  consultant: string;
  contractor: string;
}

/** Isian awal dari identitas kontrak; nama pejabat sengaja kosong. */
export function defaultSettings(c: ContractParties): DocumentSettings {
  const signer = (heading: string, role: string, organization: string) => ({
    heading,
    role,
    organization,
    name: "",
    position: "",
    nip: "",
  });
  return {
    agency: c.agency,
    unit: "",
    address: "",
    consultant: c.consultant,
    contractor: c.contractor,
    activity: "",
    city: "",
    agencyLogo: "",
    contractorLogo: "",
    signatories: [
      signer("Disetujui Oleh", "Pejabat Pembuat Komitmen", c.agency),
      signer("Diperiksa Oleh", "Pengendali Lapangan", c.agency),
      signer("Diperiksa Oleh", "Konsultan Supervisi", c.consultant),
      signer("Dibuat Oleh", "Kontraktor Pelaksana", c.contractor),
    ],
  };
}
