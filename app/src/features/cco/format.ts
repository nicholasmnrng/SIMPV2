/** Format tampilan CCO & Addendum. Nilai hitung tetap BigInt; format hanya di sini. */
import { TOTAL_DP } from "@/features/rab/calc";
import { formatScaled, VALUE_DP } from "@/features/rab/decimal";
import { MONTH_SHORT } from "@/features/schedule/calendar";
import { formatVolume } from "./engine";

export const DASH = "\u2014";

/** "4 Jan 2027"; kosong → "—". */
export function formatDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return DASH;
  return `${Number(m[3])} ${MONTH_SHORT[Number(m[2]) - 1] ?? ""} ${m[1]}`;
}

/** Rupiah tanpa desimal nol: "Rp923.520.000" atau "Rp1.250,50". */
export function rupiah(v: bigint | null, dp = VALUE_DP): string {
  if (v == null) return DASH;
  return `Rp${formatScaled(v, dp, { min: 0, max: 2 })}`;
}

export const rupiahTotal = (v: bigint | null) => rupiah(v, TOTAL_DP);

/** Selisih rupiah bertanda eksplisit (+ / −); nol tanpa tanda. */
export function signedRupiah(v: bigint | null, dp = VALUE_DP): string {
  if (v == null) return DASH;
  const body = formatScaled(v < 0n ? -v : v, dp, { min: 0, max: 2 });
  if (v === 0n || /^0(,0+)?$/.test(body)) return "Rp0";
  return `${v > 0n ? "+" : "\u2212"}Rp${body}`;
}

export function signedVolume(v: bigint | null): string {
  if (v == null) return DASH;
  if (v === 0n) return "0";
  return `${v > 0n ? "+" : "\u2212"}${formatVolume(v < 0n ? -v : v)}`;
}

export const volumeText = (v: bigint | null) =>
  v == null ? DASH : formatVolume(v);

/** Selisih hari bertanda: "+14 hari", "Tetap". */
export function durationDelta(base: number, next: number | null): string {
  if (next == null) return DASH;
  const d = next - base;
  if (d === 0) return "Tetap";
  return `${d > 0 ? "+" : "\u2212"}${Math.abs(d)} hari`;
}
