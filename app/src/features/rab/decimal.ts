/**
 * Aritmetika desimal presisi penuh untuk RAB (DATABASE.md: volume 6 desimal,
 * harga 2 desimal, hasil kali minimal 8 desimal). Angka disimpan sebagai
 * BigInt berskala sehingga tidak ada galat floating point dan tidak pernah
 * menghitung dari nilai tampilan.
 */
export const VOLUME_DP = 6;
export const PRICE_DP = 2;
/** Skala nilai (volume × harga) = 6 + 2 desimal. */
export const VALUE_DP = VOLUME_DP + PRICE_DP;

export type ParsedDecimal =
  | { ok: true; scaled: bigint; dp: number }
  | { ok: false; reason: "kosong" | "format" | "negatif" | "desimal" };

/** Normalisasi input id-ID ("1.250,5") menjadi "1250.5"; null bila tidak sah. */
export function normalizeIdNumber(raw: string): string | null {
  const text = raw
    .trim()
    .replace(/\s+/g, "")
    .replace(/^Rp\.?/i, "");
  if (text === "") return "";
  let n: string;
  if (text.includes(",")) n = text.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(text)) n = text.replace(/\./g, "");
  else n = text;
  return /^-?\d+(\.\d+)?$/.test(n) ? n : null;
}

/** Parse ke BigInt berskala `dp`. Menolak desimal melebihi `dp`. */
export function parseDecimal(raw: string, dp: number): ParsedDecimal {
  const n = normalizeIdNumber(raw);
  if (n === "") return { ok: false, reason: "kosong" };
  if (n == null) return { ok: false, reason: "format" };
  if (n.startsWith("-")) return { ok: false, reason: "negatif" };
  const [int = "0", frac = ""] = n.split(".");
  const trimmed = frac.replace(/0+$/, "");
  if (trimmed.length > dp) return { ok: false, reason: "desimal" };
  return { ok: true, scaled: BigInt(int + trimmed.padEnd(dp, "0")), dp };
}

const pow10 = (n: number) => 10n ** BigInt(n);

/** Bulatkan BigInt berskala ke `toDp` desimal (half up, nilai non-negatif). */
export function roundScaled(v: bigint, fromDp: number, toDp: number): bigint {
  if (toDp >= fromDp) return v * pow10(toDp - fromDp);
  const d = pow10(fromDp - toDp);
  const q = v / d;
  const r = v % d;
  const abs = r < 0n ? -r : r;
  if (abs * 2n >= d) return v < 0n ? q - 1n : q + 1n;
  return q;
}

/** Ubah skala BigInt ke dp lebih besar tanpa kehilangan presisi. */
export function rescale(v: bigint, fromDp: number, toDp: number): bigint {
  if (toDp < fromDp) throw new RangeError("rescale hanya menaikkan skala");
  return v * pow10(toDp - fromDp);
}

/** Format BigInt berskala ke id-ID dengan desimal minimum dan maksimum. */
export function formatScaled(
  v: bigint,
  dp: number,
  { min = 0, max = dp }: { min?: number; max?: number } = {},
): string {
  const neg = v < 0n;
  const r = roundScaled(neg ? -v : v, dp, max);
  const s = r.toString().padStart(max + 1, "0");
  const int = s.slice(0, s.length - max) || "0";
  let frac = max > 0 ? s.slice(s.length - max) : "";
  while (frac.length > min && frac.endsWith("0")) frac = frac.slice(0, -1);
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const zero = /^0*$/.test(int + frac);
  return `${neg && !zero ? "\u2212" : ""}${grouped}${frac ? `,${frac}` : ""}`;
}

/** Persentase part/total × 100 sebagai number berpresisi tinggi; null bila total 0. */
export function percentOf(part: bigint, total: bigint): number | null {
  if (total === 0n) return null;
  const SCALE = 12;
  const q = (part * 100n * pow10(SCALE)) / total;
  return Number(q) / 10 ** SCALE;
}

/** Konversi angka ke teks input id-ID tanpa kehilangan presisi (maks. dp). */
export function decimalText(value: number, dp: number): string {
  const fixed = value.toFixed(dp).replace(/\.?0+$/, "");
  const [int = "0", frac] = fixed.split(".");
  return `${int.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}${frac ? `,${frac}` : ""}`;
}
