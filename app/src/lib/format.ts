import { formatVolume } from "./format-volume";

const MINUS = "\u2212";
const NBSP = "\u00a0";

function withMinus(text: string): string {
  return text.replace(/^-/, MINUS);
}

const percentFmt = new Intl.NumberFormat("id-ID", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** 61.2345 -> "61,23%" */
export function formatPercent(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return `${withMinus(percentFmt.format(Object.is(rounded, -0) ? 0 : rounded))}%`;
}

/** Deviasi dalam poin persentase dengan tanda: "+1,20 poin", "−3,05 poin", "0,00 poin". */
export function formatPoints(value: number, unit = true): string {
  const rounded = Math.round(value * 100) / 100;
  const abs = percentFmt.format(Math.abs(rounded));
  const sign = rounded > 0 ? "+" : rounded < 0 ? MINUS : "";
  return `${sign}${abs}${unit ? `${NBSP}poin` : ""}`;
}

/** Volume dengan satuan: "1.250,5 m³". */
export function formatQuantity(value: number, unit: string): string {
  return `${withMinus(formatVolume(value))}${NBSP}${unit}`;
}

/** Selisih volume bertanda: "−25 m". */
export function formatSignedQuantity(value: number, unit: string): string {
  const text = formatVolume(Math.abs(value));
  const sign = value > 0 ? "+" : value < 0 ? MINUS : "";
  return `${sign}${text}${NBSP}${unit}`;
}

const rupiahCompact = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
});

/** Rp dalam miliar/juta: "Rp5,51 miliar". */
export function formatRupiahCompact(value: number): string {
  if (Math.abs(value) >= 1e9) {
    return `Rp${rupiahCompact.format(value / 1e9)}${NBSP}miliar`;
  }
  return `Rp${rupiahCompact.format(value / 1e6)}${NBSP}juta`;
}

const dateLong = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const dateShort = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const dateShortYear = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** ISO "2026-07-16" -> Date UTC tengah malam. */
export function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) throw new RangeError(`Tanggal tidak valid: ${iso}`);
  return new Date(Date.UTC(y, m - 1, d));
}

export function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** "16 Juli 2026" */
export function formatDateLong(iso: string): string {
  return dateLong.format(parseIsoDate(iso));
}

/** "16 Jul" */
export function formatDateShort(iso: string): string {
  return dateShort.format(parseIsoDate(iso));
}

/** "16 Jul 2026" */
export function formatDateShortYear(iso: string): string {
  return dateShortYear.format(parseIsoDate(iso));
}

/** Rentang tanggal: "14–20 Desember 2026" atau "28 Desember 2026 – 3 Januari 2027". */
export function formatDateRange(startIso: string, endIso: string): string {
  const start = parseIsoDate(startIso);
  const end = parseIsoDate(endIso);
  if (
    start.getUTCFullYear() === end.getUTCFullYear() &&
    start.getUTCMonth() === end.getUTCMonth()
  ) {
    return `${start.getUTCDate()}\u2013${formatDateLong(endIso)}`;
  }
  return `${formatDateLong(startIso)} \u2013 ${formatDateLong(endIso)}`;
}

const dateWeekday = new Intl.DateTimeFormat("id-ID", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** "Selasa, 22 Desember 2026" */
export function formatDateWeekday(iso: string): string {
  return dateWeekday.format(parseIsoDate(iso));
}

const timeFmt = new Intl.DateTimeFormat("id-ID", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Jakarta",
});

/** Jam WIB dari ISO date-time: "16.42" */
export function formatTime(isoDateTime: string): string {
  return timeFmt.format(new Date(isoDateTime));
}

/** "M-24" → "Minggu 24"; ["M-01","M-02"] → "Minggu 1 dan 2". */
export function pendingWeeksLabel(numbers: readonly string[]): string {
  const weeks = numbers.map((n) => String(Number(n.replace(/\D/g, ""))));
  if (weeks.length <= 1) return `Minggu ${weeks[0] ?? ""}`.trim();
  return `Minggu ${weeks.slice(0, -1).join(", ")} dan ${weeks.at(-1)}`;
}
