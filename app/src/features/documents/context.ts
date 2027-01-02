import "server-only";
import type { Supabase } from "@/features/owner/official-data";
import { formatScaled, parseDecimal, PRICE_DP } from "@/features/rab/decimal";
import { dbNumberToInput } from "@/features/rab/contract-input";
import {
  isRoundingMethod,
  roundingText,
  rupiah,
} from "@/features/rab/rounding";
import { field, list, number, text } from "@/shared/json";
import {
  type ContractParties,
  DOCUMENT_KINDS,
  type DocumentKind,
  type DocumentSettings,
  isDocumentKind,
  KIND_LABEL,
  parseSettings,
} from "./settings";

const str = (v: unknown, k: string) => text(field(v, k)) ?? "";

export interface Publication {
  id: string;
  kind: DocumentKind;
  period: string;
  revisionNo: number;
  sourceId: string;
  fileName: string;
  issuedAt: string;
  issuedBy: string;
  reason: string | null;
}

export interface VersionTerms {
  documentDate: string;
  taxLabel: string;
  taxRate: bigint | null;
  officialValue: bigint | null;
  /** K5.9 • Ketentuan yang menjelaskan selisih nilai resmi; null = tanpa pembulatan. */
  rounding: { id: string; text: string } | null;
  /** EX-02 • Alasan keluaran resmi ditahan; null = nilai cocok. */
  hold: string | null;
}

export interface DocumentContext {
  internal: boolean;
  canEdit: boolean;
  canIssue: boolean;
  contract: ContractParties & { fiscalYear: string };
  versions: Map<string, VersionTerms>;
  settings: Partial<
    Record<DocumentKind, { revision: number; content: DocumentSettings }>
  >;
  /** Terbaru lebih dulu. */
  publications: Publication[];
}

const scaled = (v: string | null, dp: number) => {
  const p = v === null ? null : parseDecimal(dbNumberToInput(v), dp);
  return p?.ok ? p.scaled : null;
};

/**
 * EX-02 • Selisih nilai resmi dan hasil hitung dari database. Nilai resmi hanya
 * menyimpan dua desimal, sehingga selisih di bawah satu sen bukan perbedaan.
 * `rule`: ketentuan pembulatan tercatat; `applied` diputuskan database (K5.9).
 */
export function valueHold(
  difference: string | null,
  rule?: { applied: boolean; rounded: string | null },
): string | null {
  if (difference === null)
    return "Nilai kontrak atau tarif pajak belum lengkap, sehingga nilainya belum dapat dicocokkan.";
  const m = /^(-?)(\d+)(?:\.(\d*))?$/.exec(difference);
  if (!m) return "Selisih nilai kontrak belum dapat dihitung.";
  const cents = BigInt(`${m[2]}${(m[3] ?? "").padEnd(2, "0").slice(0, 2)}`);
  if (cents === 0n || rule?.applied) return null;
  const shown = formatScaled(cents, PRICE_DP, { min: 2, max: 2 });
  return `Nilai kontrak ${m[1] ? "lebih kecil" : "lebih besar"} Rp${shown} dari hasil hitung RAB dan pajak. ${
    rule
      ? `Ketentuan pembulatan yang tercatat menghasilkan ${rupiah(rule.rounded)}, bukan nilai resmi.`
      : "Selisih ini belum memiliki dasar pembulatan di Identitas kontrak."
  } Keluaran resmi ditahan sampai kontraknya sesuai.`;
}

const ruleOf = (v: unknown) => {
  const r = field(v, "rounding");
  const method = field(r, "method");
  const unit = number(field(r, "unit"));
  if (!isRoundingMethod(method) || unit === null) return undefined;
  return {
    id: str(r, "rule_id"),
    applied: field(r, "applied") === true,
    rounded: text(field(r, "rounded")),
    text: `${roundingText({ method, unit })} • ${str(r, "basis")}`,
  };
};

export async function loadDocumentContext(
  supabase: Supabase,
  projectId: string,
): Promise<DocumentContext | null> {
  const { data, error } = await supabase.rpc("get_document_context", {
    p_project: projectId,
  });
  if (error) {
    console.error("document.context", error.code);
    return null;
  }
  const contract = field(data, "contract");
  const settings: DocumentContext["settings"] = {};
  for (const kind of DOCUMENT_KINDS) {
    const s = field(field(data, "settings"), kind);
    const revision = number(field(s, "revision"));
    if (revision)
      settings[kind] = {
        revision,
        content: parseSettings(field(s, "content")),
      };
  }
  return {
    internal: field(data, "internal") === true,
    canEdit: field(data, "can_edit") === true,
    canIssue: field(data, "can_issue") === true,
    contract: {
      location: str(contract, "location"),
      agency: str(contract, "agency"),
      consultant: str(contract, "consultant"),
      contractor: str(contract, "contractor"),
      fiscalYear: String(number(field(contract, "fiscal_year")) ?? ""),
    },
    versions: new Map(
      list(data, "versions").map((v) => {
        const rule = ruleOf(v);
        const terms: VersionTerms = {
          documentDate: str(v, "document_date"),
          taxLabel: str(v, "tax_label"),
          taxRate: scaled(text(field(v, "tax_rate")), 4),
          officialValue: scaled(text(field(v, "official_value")), PRICE_DP),
          rounding: rule?.applied ? { id: rule.id, text: rule.text } : null,
          hold: valueHold(text(field(v, "difference")), rule),
        };
        return [str(v, "id"), terms] as const;
      }),
    ),
    settings,
    publications: list(data, "publications").flatMap((p) => {
      const kind = field(p, "kind");
      if (!isDocumentKind(kind)) return [];
      return {
        id: str(p, "id"),
        kind,
        period: str(p, "period"),
        revisionNo: number(field(p, "revision_no")) ?? 1,
        sourceId: str(p, "source_id"),
        fileName: str(p, "file_name"),
        issuedAt: str(p, "issued_at"),
        issuedBy: str(p, "issued_name"),
        reason: text(field(p, "reason")),
      };
    }),
  };
}

/** Terbitan terakhir satu periode. */
export const latestPublication = (
  c: Pick<DocumentContext, "publications">,
  kind: DocumentKind,
  period: string,
) =>
  c.publications
    .filter((p) => p.kind === kind && p.period === period)
    .sort((a, b) => b.revisionNo - a.revisionNo)[0] ?? null;

/** "Laporan mingguan 5", "Time Schedule s.d. minggu 5". */
export function periodTitle(
  kind: DocumentKind,
  period: string,
  date: (iso: string) => string,
): string {
  switch (kind) {
    case "harian":
      return `${KIND_LABEL.harian} ${date(period)}`;
    case "mingguan":
      return `Laporan Minggu ${period}`;
    case "bulanan":
      return `Laporan Bulan ${period}`;
    case "jadwal":
      return period === "0"
        ? "Time Schedule sebelum realisasi"
        : `Time Schedule s.d. Minggu ${period}`;
  }
}
