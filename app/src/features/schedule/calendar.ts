/**
 * Kalender kontrak (PRD PR-01, PG-07 usulan K2). Semua tanggal adalah tanggal
 * kalender "YYYY-MM-DD" yang dihitung sebagai nomor hari UTC, sehingga tidak
 * terpengaruh zona waktu atau DST perangkat.
 */
const DAY_MS = 86_400_000;

/** 0 = Senin … 6 = Minggu. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/**
 * Pengelompokan bulan untuk tampilan tabel saja, bukan periode laporan
 * bulanan resmi (PG-07/PG-08 tetap ditentukan K2 dan modul laporan).
 * - "empat-minggu": minggu penuh dikelompokkan per 4; minggu parsial awal
 *   menempel ke bulan pertama dan parsial akhir ke bulan terakhir (sesuai
 *   sheet TS contoh: Bulan I = Mg 1–5, II = 6–9, …, V = 18–22).
 * - "bulan-kalender": menurut bulan kalender tanggal awal minggu.
 * - { weeks: [...] }: jumlah minggu per bulan dari konfigurasi periode proyek
 *   (mis. struktur Excel perusahaan [5, 4, 4, 4, 5]). Bila jumlahnya kurang
 *   dari minggu kontrak, sisa minggu ikut bulan terakhir; bila lebih, dipotong.
 * Fallback bila proyek tidak punya konfigurasi: "empat-minggu".
 */
export type MonthGrouping =
  "empat-minggu" | "bulan-kalender" | { weeks: readonly number[] };

export interface CalendarInput {
  start: string;
  /** Durasi hari kalender inklusif. Alternatif dari `end`. */
  durationDays?: number;
  end?: string;
  /** Hari awal minggu; bawaan Senin (usulan K2, sesuai Excel kantor). */
  weekStartsOn?: Weekday;
  monthGrouping?: MonthGrouping;
}

export interface ContractWeek {
  /** Nomor minggu mulai 1. */
  n: number;
  start: string;
  end: string;
  days: number;
  partial: boolean;
}

export interface MonthGroup {
  index: number;
  label: string;
  /** Nomor minggu pertama dan terakhir (inklusif). */
  fromWeek: number;
  toWeek: number;
}

export interface ContractCalendar {
  start: string;
  end: string;
  durationDays: number;
  weekStartsOn: Weekday;
  monthGrouping: MonthGrouping;
  weeks: ContractWeek[];
  months: MonthGroup[];
}

export type CalendarResult =
  { ok: true; calendar: ContractCalendar } | { ok: false; error: string };

/** Nomor hari sejak 1970-01-01, atau null bila bukan tanggal kalender sah. */
export function dayNumber(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = Date.UTC(y, mo - 1, d);
  const back = new Date(t);
  if (
    back.getUTCFullYear() !== y ||
    back.getUTCMonth() !== mo - 1 ||
    back.getUTCDate() !== d
  )
    return null;
  return t / DAY_MS;
}

export function isoFromDay(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

export function addDaysIso(iso: string, days: number): string {
  const d = dayNumber(iso);
  if (d == null) throw new RangeError(`Tanggal tidak sah: ${iso}`);
  return isoFromDay(d + days);
}

/** Hari dalam minggu, 0 = Senin. 1970-01-01 adalah Kamis (3). */
export function weekdayOf(day: number): Weekday {
  return ((((day + 3) % 7) + 7) % 7) as Weekday;
}

const ROMAN: [number, string][] = [
  [1000, "M"],
  [900, "CM"],
  [500, "D"],
  [400, "CD"],
  [100, "C"],
  [90, "XC"],
  [50, "L"],
  [40, "XL"],
  [10, "X"],
  [9, "IX"],
  [5, "V"],
  [4, "IV"],
  [1, "I"],
];
function roman(n: number): string {
  let s = "";
  for (const [v, r] of ROMAN)
    while (n >= v) {
      s += r;
      n -= v;
    }
  return s;
}

export const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
] as const;

export function buildCalendar(input: CalendarInput): CalendarResult {
  const startDay = dayNumber(input.start);
  if (startDay == null)
    return { ok: false, error: "Tanggal mulai kontrak tidak sah." };
  let endDay: number;
  if (input.end != null) {
    const e = dayNumber(input.end);
    if (e == null)
      return { ok: false, error: "Tanggal akhir kontrak tidak sah." };
    endDay = e;
    if (
      input.durationDays != null &&
      input.durationDays !== endDay - startDay + 1
    )
      return {
        ok: false,
        error: "Durasi tidak sesuai dengan tanggal mulai dan akhir.",
      };
  } else if (input.durationDays != null) {
    if (!Number.isInteger(input.durationDays) || input.durationDays < 1)
      return { ok: false, error: "Durasi kontrak minimal 1 hari kalender." };
    // Inklusif: akhir = mulai + durasi − 1.
    endDay = startDay + input.durationDays - 1;
  } else {
    return { ok: false, error: "Isi durasi atau tanggal akhir kontrak." };
  }
  if (endDay < startDay)
    return { ok: false, error: "Tanggal akhir sebelum tanggal mulai." };

  const weekStartsOn = input.weekStartsOn ?? 0;
  const weeks: ContractWeek[] = [];
  let cur = startDay;
  while (cur <= endDay) {
    // Akhir minggu = hari sebelum awal minggu berikutnya, dibatasi akhir kontrak.
    const offset = (weekdayOf(cur) - weekStartsOn + 7) % 7;
    const weekEnd = Math.min(cur + (6 - offset), endDay);
    const days = weekEnd - cur + 1;
    weeks.push({
      n: weeks.length + 1,
      start: isoFromDay(cur),
      end: isoFromDay(weekEnd),
      days,
      partial: days < 7,
    });
    cur = weekEnd + 1;
  }
  const monthGrouping = input.monthGrouping ?? "empat-minggu";
  return {
    ok: true,
    calendar: {
      start: isoFromDay(startDay),
      end: isoFromDay(endDay),
      durationDays: endDay - startDay + 1,
      weekStartsOn,
      monthGrouping,
      weeks,
      months: groupMonths(weeks, monthGrouping),
    },
  };
}

export function groupMonths(
  weeks: readonly ContractWeek[],
  mode: MonthGrouping,
): MonthGroup[] {
  const groups: { from: number; to: number; label?: string }[] = [];
  if (typeof mode === "object") {
    let from = 1;
    for (const size of mode.weeks) {
      if (from > weeks.length) break;
      if (!Number.isInteger(size) || size < 1) continue;
      const to = Math.min(weeks.length, from + size - 1);
      groups.push({ from, to });
      from = to + 1;
    }
    if (groups.length === 0 && weeks.length)
      groups.push({ from: 1, to: weeks.length });
    else if (from <= weeks.length) groups.at(-1)!.to = weeks.length;
    return groups.map((g, i) => ({
      index: i + 1,
      label: `Bulan ${roman(i + 1)}`,
      fromWeek: g.from,
      toWeek: g.to,
    }));
  }
  if (mode === "bulan-kalender") {
    for (const w of weeks) {
      const key = w.start.slice(0, 7);
      const last = groups.at(-1);
      if (last && last.label === key) last.to = w.n;
      else groups.push({ from: w.n, to: w.n, label: key });
    }
    return groups.map((g, i) => {
      const [y, m] = (g.label ?? "").split("-");
      return {
        index: i + 1,
        label: `${MONTH_SHORT[Number(m) - 1]} ${y}`,
        fromWeek: g.from,
        toWeek: g.to,
      };
    });
  }
  const full = weeks.filter((w) => !w.partial);
  for (let i = 0; i < full.length; i += 4) {
    const chunk = full.slice(i, i + 4);
    groups.push({ from: chunk[0]!.n, to: chunk.at(-1)!.n });
  }
  const first = weeks[0];
  const last = weeks.at(-1);
  if (!first || !last) return [];
  if (groups.length === 0) groups.push({ from: first.n, to: last.n });
  else {
    groups[0]!.from = first.n; // parsial awal ikut bulan pertama
    groups.at(-1)!.to = last.n; // parsial akhir ikut bulan terakhir
  }
  return groups.map((g, i) => ({
    index: i + 1,
    label: `Bulan ${roman(i + 1)}`,
    fromWeek: g.from,
    toWeek: g.to,
  }));
}

/** Nomor minggu yang memuat tanggal, atau null bila di luar kontrak. */
export function weekOfDate(cal: ContractCalendar, iso: string): number | null {
  const d = dayNumber(iso);
  if (d == null) return null;
  for (const w of cal.weeks) {
    if (d >= dayNumber(w.start)! && d <= dayNumber(w.end)!) return w.n;
  }
  return null;
}

/** "16–19 Jul", "27 Jul–2 Agu", "28 Des 2026–3 Jan 2027" (tampilan). */
export function formatWeekRange(w: ContractWeek): string {
  const [ys, ms, ds] = w.start.split("-").map(Number) as [
    number,
    number,
    number,
  ];
  const [ye, me, de] = w.end.split("-").map(Number) as [number, number, number];
  const mS = MONTH_SHORT[ms - 1];
  const mE = MONTH_SHORT[me - 1];
  if (w.start === w.end) return `${ds} ${mS}`;
  if (ys !== ye) return `${ds} ${mS} ${ys}–${de} ${mE} ${ye}`;
  if (ms === me) return `${ds}–${de} ${mS}`;
  return `${ds} ${mS}–${de} ${mE}`;
}

/** Rentang lengkap dengan tahun: "27 Jul – 2 Agu 2026", "28 Des 2026 – 3 Jan 2027". */
export function formatWeekRangeLong(w: ContractWeek): string {
  const [ys, ms, ds] = w.start.split("-").map(Number) as [
    number,
    number,
    number,
  ];
  const [ye, me, de] = w.end.split("-").map(Number) as [number, number, number];
  const mS = MONTH_SHORT[ms - 1];
  const mE = MONTH_SHORT[me - 1];
  if (w.start === w.end) return `${ds} ${mS} ${ys}`;
  if (ys !== ye) return `${ds} ${mS} ${ys} – ${de} ${mE} ${ye}`;
  if (ms === me) return `${ds}–${de} ${mS} ${ys}`;
  return `${ds} ${mS} – ${de} ${mE} ${ys}`;
}

/** Periode pendek: "16 Jul – 12 Des 2026" atau "6 Jul 2026 – 31 Jan 2027". */
export function formatPeriodShort(startIso: string, endIso: string): string {
  return formatWeekRangeLong({
    n: 0,
    start: startIso,
    end: endIso,
    days: 0,
    partial: false,
  }).replace(/^(\d+)–(\d+) /, "$1 – $2 ");
}
