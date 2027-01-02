import { parseDecimal, formatScaled } from "./decimal";
import { dbNumberToInput } from "./contract-input";

/**
 * K5.9 • Ketentuan pembulatan nilai kontrak. Perhitungan dan pencocokannya ada di
 * database (`contract_value_parts`); di sini hanya pilihan dan teks tampilannya.
 * Tidak ada nilai bawaan: cara dan kelipatan mengikuti dokumen kontrak.
 */
export const ROUNDING_METHODS = {
  turun: "Ke bawah",
  terdekat: "Terdekat, tepat di tengah ke atas",
  naik: "Ke atas",
} as const;
export type RoundingMethod = keyof typeof ROUNDING_METHODS;
export const ROUNDING_UNITS = [
  1, 10, 100, 1000, 10_000, 100_000, 1_000_000,
] as const;

export const isRoundingMethod = (v: unknown): v is RoundingMethod =>
  typeof v === "string" && Object.hasOwn(ROUNDING_METHODS, v);

export interface RoundingRule {
  method: RoundingMethod;
  unit: number;
  /** Pasal atau dokumen kontrak yang menetapkannya. */
  basis: string;
}

const SENTENCE: Record<RoundingMethod, string> = {
  turun: "Dibulatkan ke bawah",
  terdekat: "Dibulatkan ke nilai terdekat",
  naik: "Dibulatkan ke atas",
};

/** "Dibulatkan ke bawah ke kelipatan Rp1.000". */
export const roundingText = (r: Pick<RoundingRule, "method" | "unit">) =>
  `${SENTENCE[r.method]} ke kelipatan Rp${formatScaled(BigInt(r.unit), 0)}`;

/** Desimal dari database (boleh negatif) menjadi "Rp1.234,50" atau "−Rp0,50". */
export function rupiah(v: string | null): string {
  if (v === null) return "—";
  const negative = v.startsWith("-");
  const p = parseDecimal(dbNumberToInput(negative ? v.slice(1) : v), 14);
  if (!p.ok) return "—";
  const shown = formatScaled(p.scaled, 14, { min: 2, max: 2 });
  return `${negative && p.scaled !== 0n ? "\u2212" : ""}Rp${shown}`;
}
