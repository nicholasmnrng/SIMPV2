import {
  addDaysIso,
  type ContractCalendar,
  dayNumber,
  weekdayOf,
} from "@/features/schedule/calendar";

/*
 * Periode laporan (PG-07, PG-08). Sama dengan contract_month_no dan
 * measurement_issues di database; database yang menentukan.
 */

/** Tanggal mulai + n bulan; tanggal dibatasi akhir bulan pendek. */
function plusMonths(iso: string, months: number): string {
  const [y = 0, m = 1, d = 1] = iso.split("-").map(Number);
  const last = new Date(Date.UTC(y, m + months, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last)))
    .toISOString()
    .slice(0, 10);
}

/** Bulan kontrak ke-n (mulai 1) yang memuat tanggal. */
export function contractMonthOf(start: string, date: string): number {
  let n = 1;
  while (plusMonths(start, n) <= date) n++;
  return n;
}

/** Rentang bulan kontrak ke-n, dibatasi akhir kontrak. */
export function contractMonth(
  start: string,
  end: string,
  n: number,
): { start: string; end: string } {
  const last = addDaysIso(plusMonths(start, n), -1);
  return { start: plusMonths(start, n - 1), end: last < end ? last : end };
}

/** Satu bulan, atau dua bila minggu melintasi batas bulan. */
export function monthsOfWeek(
  cal: Pick<ContractCalendar, "start">,
  week: { start: string; end: string },
): number[] {
  const a = contractMonthOf(cal.start, week.start);
  const b = contractMonthOf(cal.start, week.end);
  return a === b ? [a] : [a, b];
}

/** K2: Senin–Sabtu wajib dilaporkan, hari Minggu opsional. */
export function isRequiredDay(iso: string): boolean {
  const d = dayNumber(iso);
  return d !== null && weekdayOf(d) !== 6;
}

export function datesBetween(start: string, end: string): string[] {
  const out: string[] = [];
  for (let d = start; d <= end; d = addDaysIso(d, 1)) out.push(d);
  return out;
}

/** Hari Minggu yang menutup minggu laporan (Senin–Minggu) sebuah tanggal. */
export function sundayOf(iso: string): string {
  const day = dayNumber(iso);
  return day === null ? iso : addDaysIso(iso, 6 - weekdayOf(day));
}
