import { basisOfRows, planNumber } from "@/features/measurement/official";
import type { RabRow } from "@/features/rab/types";
import {
  type ContractCalendar,
  dayNumber,
  isoFromDay,
  MONTH_SHORT,
} from "@/features/schedule/calendar";
import {
  deserializeSchedule,
  itemWeight,
  PROP_DP,
  type ScheduleEntries,
} from "@/features/schedule/engine";
import {
  type CellValue,
  columnIndex,
  columnName,
  type NumberFormat,
  num,
  pageHeight,
  pagesOf,
  paperSize,
  type Sheet,
  SheetBuilder,
  type Style,
} from "../sheet";
import { type DocumentHead, MARK, signatures } from "./parts";

/*
 * Templat TS: bobot per minggu, rencana, realisasi, deviasi dan Kurva S. Bila
 * minggu lebih banyak dari contoh, pola lembar disalin (TS 2, TS 3, …) dengan
 * semua pekerjaan, dan kumulatif diteruskan dari lembar sebelumnya.
 */

export interface ScheduleInput {
  head: DocumentHead;
  rows: readonly RabRow[];
  entries: ScheduleEntries;
  calendar: ContractCalendar;
  /** Tanggal mulai dan akhir siap tampil. */
  start: string;
  end: string;
  /** Realisasi kumulatif resmi per minggu, persen; null = belum disahkan. */
  realization: readonly (number | null)[];
  mark: string | null;
  /** Keterangan dasar kontrak bila berbeda antar minggu. */
  note: string | null;
}

/** Master memuat 22 minggu; satu lembar menampung paling banyak 24. */
const MAX_WEEKS = 24;
const WEEKS_PER_SHEET = 22;
const FIRST = columnIndex("F");
/**
 * Lebar kolom uraian dan minggu serta huruf uraian, dari yang paling rapat sampai ukuran master.
 * Kolom rapat membuat skala cetak dan hurufnya lebih besar pada A4.
 */
const WIDTHS = [
  { text: 46, week: 8.4, size: 14 },
  { text: 50, week: 9, size: 14 },
  { text: 54, week: 9.6, size: 14 },
  { text: 58, week: 10.2, size: 14 },
  { text: 62, week: 10.9, size: 14 },
  { text: 70.2, week: 12.2, size: 14 },
  // Ukuran master: RAB panjang tetap satu halaman seperti sebelumnya.
  { text: 70.2, week: 12.2, size: 12 },
] as const;
type Widths = (typeof WIDTHS)[number];
/** Baris boleh meninggi paling banyak sekian kali untuk mengisi halaman. */
const MAX_STRETCH = 1.6;
const GOLD = "FFC000";
const YELLOW = "FFFF00";
const PLAN = "F4B084";
const REAL = "BDD7EE";
const RED = "FF0000";
const BLUE = "00B0F0";
/** Persen berskala sama dengan mesin jadwal. */
const DP = PROP_DP;
const scaled = (v: number) => BigInt(Math.round(v * 10 ** DP));
const blank = (dp = 2): NumberFormat => ({ kind: "blank", dp });
const all: Style = { top: "thin", right: "thin", bottom: "thin", left: "thin" };

export function chunkWeeks(count: number): [number, number][] {
  const size = count <= MAX_WEEKS ? MAX_WEEKS : WEEKS_PER_SHEET;
  const out: [number, number][] = [];
  for (let from = 1; from <= count; from += size)
    out.push([from, Math.min(count, from + size - 1)]);
  return out;
}

const day = (iso: string) => {
  const d = isoFromDay(dayNumber(iso) ?? 0);
  return `${d.slice(8)} ${MONTH_SHORT[Number(d.slice(5, 7)) - 1] ?? ""}`;
};

export function scheduleSheets(input: ScheduleInput): Sheet[] {
  const { rows, entries, calendar, realization } = input;
  const basis = basisOfRows(rows);
  const schedule = deserializeSchedule(entries);
  const count = calendar.weeks.length;
  const name = (i: number) => (i ? `TS ${i + 1}` : "TS");

  // Rencana per minggu: jumlah nilai × proporsi dibagi sekali (tanpa galat menumpuk).
  const planned = Array.from({ length: count }, (_, i) => {
    let sum = 0n;
    for (const id of basis.itemIds) {
      const c = schedule.get(id)?.get(i + 1);
      if (c?.kind === "ok") sum += c.p * (basis.value.get(id) ?? 0n);
    }
    return sum;
  });
  const percentOfWork = (v: bigint) => (basis.work > 0n ? v / basis.work : 0n);
  let running = 0n;
  const cumulative = planned.map((p) => percentOfWork((running += p)));

  return chunkWeeks(count).map(([from, to], index) =>
    bestSheet(index, from, to),
  );

  /** Huruf terbesar yang tidak menambah halaman dibanding lebar kolom master. */
  function bestSheet(index: number, from: number, to: number): Sheet {
    const [tight, ...wider] = WIDTHS.map((w) => oneSheet(index, from, to, w));
    if (!tight) throw new RangeError("Lebar kolom belum ditetapkan");
    const pages = (s: Sheet) => pagesOf(s).length;
    const least = Math.min(...[tight, ...wider].map(pages));
    return [tight, ...wider].find((s) => pages(s) === least) ?? tight;
  }

  function oneSheet(
    index: number,
    from: number,
    to: number,
    widths: Widths,
  ): Sheet {
    const { head } = input;
    const weeks = calendar.weeks.slice(from - 1, to);
    const cols = [
      2.9,
      13.4,
      2.4,
      widths.text,
      10.5,
      ...weeks.map(() => widths.week),
      12.4,
      1,
    ];
    // Lembar pendek dilebarkan kolom minggunya agar kop dan tanda tangan muat.
    const least = (14 * 12.2) / weeks.length;
    for (let i = 0; i < weeks.length; i++)
      cols[FIRST - 1 + i] = Math.max(widths.week, least);
    const margins: [number, number, number, number] = [0.2, 0.2, 0.25, 0.3];
    const probe = new SheetBuilder("", cols, {
      landscape: true,
      scale: 100,
      margins,
      centered: true,
      footer: "",
    });
    const room = paperSize(true)[0] - (margins[0] + margins[1]) * 72;
    // Cadangan 2%: kolom terakhir tidak boleh pindah halaman di Excel.
    const scale = Math.floor((room / probe.width(1, cols.length)) * 98);
    const b = new SheetBuilder(name(index), cols, {
      landscape: true,
      scale,
      margins,
      centered: true,
      footer: head.footer,
    });
    const week = (i: number) => columnName(FIRST + i);
    const lastWeek = week(weeks.length - 1);
    const KET = columnName(FIRST + weeks.length);
    const end = columnName(cols.length);

    // ---- Kop ----
    b.row(input.mark ? 24 : 15.6);
    if (input.mark)
      b.put(`B1:${KET}1`, input.mark, { ...MARK, size: 18, font: "arial" });
    b.row(25.2);
    b.put(
      `B2:${KET}2`,
      index ? `TIME SCHEDULE (LANJUTAN ${index + 1})` : "TIME SCHEDULE",
      { font: "arial", size: 20, bold: true, h: "center", fill: GOLD },
    ).frame(`B2:${KET}2`, "medium");
    b.row(15.6);
    const bold: Style = { font: "arial", size: 12, bold: true };
    // Blok kanan selalu di dalam kolom minggu; satu minggu: tepat setelah BOBOT.
    const mid = Math.floor(weeks.length * 0.6);
    const [midA, midB] = [week(mid), week(mid - 1)];
    const facts: [string, string, string, string][] = [
      [
        "KEGIATAN",
        head.settings.activity.toUpperCase(),
        "WAKTU PELAKSANAAN",
        `${calendar.durationDays} Hari Kalender`,
      ],
      [
        "PEKERJAAN",
        head.projectName.toUpperCase(),
        "TANGGAL MULAI",
        input.start,
      ],
      ["LOKASI", head.location.toUpperCase(), "TANGGAL AKHIR", input.end],
      ["T.A", head.fiscalYear || "—", "KONTRAK", head.versionLabel],
    ];
    for (const [k1, v1, k2, v2] of facts) {
      const style: Style = { ...bold, wrap: true };
      const r = b.row(Math.max(15.6, b.heightOf(v1, "D", midB, style)));
      b.put(`B${r}`, k1, { ...bold, shrink: true })
        .put(`C${r}`, ":", bold)
        .put(`D${r}:${midB}${r}`, v1 || "—", style);
      b.put(`${midA}${r}:${lastWeek}${r}`, `${k2} : ${v2}`, {
        ...bold,
        shrink: true,
      });
    }
    b.row(8.4);
    b.frame(`B3:${KET}8`, "medium");

    // ---- Kepala tabel (baris 9–14) ----
    for (const h of [18, 20.1, 20.1, 20.1, 20.1, 19.8]) b.row(h);
    const th: Style = {
      ...all,
      font: "arial",
      size: 14,
      bold: true,
      h: "center",
      fill: GOLD,
      wrap: true,
    };
    b.put("B9:B13", "NO", th)
      .put("C9:D13", "URAIAN PEKERJAAN", th)
      .put("E9:E13", "BOBOT (%)", { ...th, size: 12 })
      .put(`${KET}9:${KET}13`, "KET", th);
    for (const m of calendar.months) {
      const a = Math.max(from, m.fromWeek);
      const z = Math.min(to, m.toWeek);
      if (a <= z)
        b.put(
          `${week(a - from)}9:${week(z - from)}9`,
          m.label.toUpperCase(),
          th,
        );
    }
    const dates: Style = { ...th, fill: undefined, wrap: false, shrink: true };
    const number: Style = { ...th, size: 10, fill: "BFBFBF" };
    weeks.forEach((w, i) => {
      const c = week(i);
      b.put(`${c}10`, `Mg ${w.n}`, dates)
        .put(`${c}11`, day(w.start), dates)
        .put(`${c}12`, "s/d", dates)
        .put(`${c}13`, day(w.end), dates)
        .put(`${c}14`, num(BigInt(i + 4), 0), number);
    });
    b.put("B14", num(1n, 0), number)
      .put("C14:D14", num(2n, 0), number)
      .put("E14", num(3n, 0), number)
      .put(`${KET}14`, num(BigInt(weeks.length + 4), 0), number);
    b.frame(`B9:${KET}14`, "medium");

    // ---- Pekerjaan ----
    const line: Style = {
      font: "arial",
      size: 12,
      left: "thin",
      right: "thin",
      bottom: "hair",
    };
    const spacer = (height: number) => {
      const r = b.row(height);
      b.put(`B${r}`, null, { ...line, left: "medium" })
        .put(`C${r}:D${r}`, null, line)
        .put(`E${r}`, null, line);
      weeks.forEach((_, i) => b.put(`${week(i)}${r}`, null, line));
      b.put(`${KET}${r}`, null, { left: "thin", right: "medium" });
      return r;
    };
    const first = spacer(8.4) + 1;
    for (const row of rows) {
      const group = row.kind === "kelompok";
      const desc: Style = {
        ...line,
        size: widths.size,
        bold: group,
        wrap: true,
        h: "left",
      };
      const r = spacer(
        Math.max(19.2, b.heightOf(row.description, "C", "D", desc)),
      );
      b.put(`B${r}`, row.code, {
        ...line,
        size: widths.size,
        left: "medium",
        bold: group,
        h: "center",
        shrink: true,
      }).put(`C${r}:D${r}`, row.description, desc);
      if (group) continue;
      const value = basis.value.get(row.id) ?? 0n;
      b.put(`E${r}`, num(itemWeight(basis, row.id) ?? 0n, DP), {
        ...line,
        size: 14,
        h: "right",
        shrink: true,
        format: { kind: "dash", dp: 2 },
      });
      weeks.forEach((w, i) => {
        const c = schedule.get(row.id)?.get(w.n);
        if (c?.kind !== "ok" || c.p === 0n) return;
        const part = plain(c.p);
        b.put(
          `${week(i)}${r}`,
          num(percentOfWork(value * c.p), DP, `$E${r}*${part}/100`),
          {
            ...line,
            size: 14,
            h: "right",
            shrink: true,
            fill: YELLOW,
            // Bobot kecil tetap terbaca 0,00 seperti master.
            format: { kind: "dash", dp: 2 },
          },
        );
      });
    }
    const last = spacer(15);

    // ---- Rekap mingguan ----
    const total: Style = {
      ...line,
      size: 13,
      bold: true,
      top: "hair",
      h: "right",
      shrink: true,
    };
    const summary = (title: string, height = 20.4) => {
      const r = b.row(height);
      b.put(`B${r}`, null, { ...total, left: "medium" })
        .put(`C${r}:D${r}`, title, { ...total, h: "left" })
        .put(`E${r}`, null, total)
        .put(`${KET}${r}`, null, { left: "thin", right: "medium" });
      return r;
    };
    const sumRow = summary("", 21);
    b.put(
      `E${sumRow}`,
      num(
        basis.work > 0n ? 100n * 10n ** BigInt(DP) : 0n,
        DP,
        `SUM(E${first}:E${last})`,
      ),
      { ...total, format: { kind: "dash", dp: 2 } },
    );
    weeks.forEach((_, i) => b.put(`${week(i)}${sumRow}`, null, total));
    for (let c = 2; c <= FIRST + weeks.length; c++)
      b.put(`${columnName(c)}${sumRow}`, valueAt(sumRow, c), { top: "medium" });
    const planRow = summary("RENCANA PROGRES");
    const planCum = summary("KUMULATIF RENCANA PROGRES");
    const realRow = summary("REALISASI PROGRES");
    const realCum = summary("KUMULATIF REALISASI PROGRES");
    const devRow = summary("DEVIASI");
    const key: Style = { size: 12, h: "center", left: "thin", right: "medium" };
    b.put(`${KET}${planRow}`, "RENCANA", key)
      .put(`${KET}${planCum}`, null, { ...key, fill: RED })
      .put(`${KET}${realRow}`, "REALISASI", key)
      .put(`${KET}${realCum}`, null, { ...key, fill: BLUE });
    const before = (row: number, i: number) =>
      i > 0
        ? `${week(i - 1)}${row}+`
        : index
          ? `'${name(index - 1)}'!${columnName(FIRST + WEEKS_PER_SHEET - 1)}${row}+`
          : "";
    weeks.forEach((w, i) => {
      const c = week(i);
      const n = w.n - 1;
      const plan = cumulative[n] ?? 0n;
      const put = (
        r: number,
        value: CellValue | null,
        fill?: string,
        format = blank(),
      ) =>
        b.put(`${c}${r}`, value, {
          ...total,
          ...(fill ? { fill } : {}),
          format,
        });
      put(
        planRow,
        num(
          percentOfWork(planned[n] ?? 0n),
          DP,
          `SUM(${c}${first}:${c}${last})`,
        ),
      );
      put(planCum, num(plan, DP, `${before(planCum, i)}${c}${planRow}`), PLAN);
      const real = realization[n] ?? null;
      const previous = n > 0 ? (realization[n - 1] ?? 0) : 0;
      if (real === null) {
        put(realRow, null);
        put(realCum, null, REAL);
        put(devRow, null);
        return;
      }
      put(realRow, num(scaled(real) - scaled(previous), DP));
      put(
        realCum,
        num(scaled(real), DP, `${before(realCum, i)}${c}${realRow}`),
        REAL,
      );
      put(
        devRow,
        num(scaled(real) - plan, DP, `${c}${realCum}-${c}${planCum}`),
        undefined,
        // Deviasi nol adalah hasil, bukan data kosong.
        { kind: "zero", dp: 2 },
      );
    });
    const foot = b.row(9.6);
    b.put(`B${foot}`, null, { left: "medium" });
    b.frame(`B${first - 1}:${KET}${foot}`, "medium");
    b.sheet.chart = {
      at: { r1: first, r2: last, c1: FIRST, c2: FIRST + weeks.length - 1 },
      scaleCol: FIRST + weeks.length,
      series: [
        {
          name: "RENCANA",
          color: RED,
          row: planCum,
          values: weeks.map((w) => planNumber(cumulative[w.n - 1] ?? 0n)),
        },
        {
          name: "REALISASI",
          color: BLUE,
          row: realCum,
          values: weeks.map((w) => realization[w.n - 1] ?? null),
        },
      ],
    };

    // ---- Tanda tangan ----
    if (input.note) {
      const r = b.row(20.4);
      b.put(`B${r}:${KET}${r}`, input.note, { size: 14, shrink: true });
    }
    b.row(15);
    const [, bottom] = signatures(
      b,
      4,
      FIRST + weeks.length,
      head.settings.signatories,
      15,
      3,
    );
    // Sisa halaman dibagi ke baris pekerjaan; Kurva S ikut meninggi.
    const sum = (heights: number[]) => heights.reduce((s, h) => s + h, 0);
    const body = b.sheet.rows.slice(first - 1, last);
    const spare = pageHeight(b.sheet.print) * 0.98 - sum(b.sheet.rows);
    if (spare > 0) {
      const stretch = Math.min(MAX_STRETCH, 1 + spare / sum(body));
      body.forEach((h, i) => {
        b.sheet.rows[first - 1 + i] = Math.floor(h * stretch * 100) / 100;
      });
    }
    return b.finish(`A1:${end}${bottom}`, [9, 14], [[sumRow, bottom]]);

    function valueAt(r: number, c: number): CellValue | null {
      return b.sheet.cells.get(r)?.get(c)?.value ?? null;
    }
  }
}

/** Proporsi persen → teks desimal bertitik untuk rumus. */
function plain(p: bigint): string {
  const s = p.toString().padStart(DP + 1, "0");
  const frac = s.slice(-DP).replace(/0+$/, "");
  return `${s.slice(0, -DP)}${frac ? `.${frac}` : ""}`;
}
