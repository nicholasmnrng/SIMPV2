import { describe, expect, it } from "vitest";
import {
  officeWorkbook,
  SAMPLE_ITEM_COUNT,
  SAMPLE_ROWS,
  withRow,
} from "@/features/rab/import/fixtures";
import { analyzeWorkbook } from "@/features/rab/import/office-format";
import type { RabContract, RabRow } from "@/features/rab/types";
import { readXlsx } from "@/shared/xlsx/read-xlsx";
import { buildCalendar, type ContractCalendar } from "./calendar";
import {
  deserializeSchedule,
  FULL,
  PROP_DP,
  scheduleBasis,
  summarize,
} from "./engine";
import {
  contractCalendarInput,
  decimalToProp,
  propToDecimal,
  scheduleToTargets,
  targetsToEntries,
} from "./targets";
import {
  analyzeScheduleWorkbook,
  itemProportions,
  shareToProp,
} from "./ts-import";

const CONTRACT: RabContract = {
  status: "draf",
  version: "Kontrak awal",
  number: "",
  taxLabel: "PPN",
  taxRatePct: "11",
  officialValue: null,
};

function calendar(start: string, end: string): ContractCalendar {
  const input = contractCalendarInput(start, end);
  const r = input ? buildCalendar(input) : null;
  if (!r?.ok) throw new Error("kalender");
  return r.calendar;
}
// Senin 4 Jan – Minggu 28 Feb 2027 = 8 minggu penuh (sama dengan TS sampel).
const CAL8 = calendar("2027-01-04", "2027-02-28");

/** RAB "tersimpan" = hasil impor RAB sampel (ID baris seperti dari database). */
function savedRab(rows = SAMPLE_ROWS): RabRow[] {
  const a = analyzeWorkbook(readXlsx(officeWorkbook({ rows })), {
    fileName: "rab.xlsx",
    sha256: "0".repeat(64),
  });
  if (!a.rab) throw new Error("rab");
  return a.rab.rows;
}

function importTs(
  buf: Buffer,
  rows: RabRow[] = savedRab(),
  cal: ContractCalendar = CAL8,
) {
  return analyzeScheduleWorkbook(
    readXlsx(buf),
    { fileName: "ts.xlsx", sha256: "1".repeat(64) },
    rows,
    scheduleBasis(rows, CONTRACT),
    cal,
  );
}

describe("konversi proporsi jadwal ↔ numeric(14,10)", () => {
  it("bolak-balik eksak pada 10 desimal", () => {
    for (const text of ["100", "12.5", "33.3333333333", "0.0000000001"]) {
      const p = decimalToProp(text);
      expect(p).not.toBeNull();
      expect(propToDecimal(p!)).toBe(text);
    }
    expect(decimalToProp("12.50000000000")).toBe(125_000_000_000n);
    expect(decimalToProp("1.00000000001")).toBeNull();
    expect(decimalToProp("-1")).toBeNull();
  });

  it("sel 0 tidak disimpan; isian tidak sah ditolak", () => {
    const s = deserializeSchedule({ a: { "1": "0", "2": String(FULL) } });
    expect(scheduleToTargets(s)).toEqual({ a: { "2": "100" } });
    const raw = new Map([
      ["a", new Map([[1, { kind: "raw" as const, text: "abc", reason: "x" }]])],
    ]);
    expect(() => scheduleToTargets(raw)).toThrow();
  });

  it("baris database dimuat kembali ke format engine", () => {
    const e = targetsToEntries([
      { work_item_id: "a", week: 1, proportion: "33.3333333333" },
      { work_item_id: "a", week: 2, proportion: "66.6666666667" },
    ]);
    const s = deserializeSchedule(e);
    const total = [...(s.get("a")?.values() ?? [])].reduce(
      (t, c) => t + (c.kind === "ok" ? c.p : 0n),
      0n,
    );
    expect(total).toBe(FULL);
  });

  it("kalender kontrak: 16 Jul 2026 – 12 Des 2026 = 22 minggu Senin–Minggu", () => {
    const c = calendar("2026-07-16", "2026-12-12");
    expect(c.weeks).toHaveLength(22);
    expect(c.weeks[0]).toMatchObject({
      start: "2026-07-16",
      end: "2026-07-19",
    });
    expect(c.weeks[21]).toMatchObject({
      start: "2026-12-07",
      end: "2026-12-12",
    });
  });
});

describe("konversi bobot TS ke progres item", () => {
  it("bobot minggu ÷ bobot pekerjaan × 100 tanpa float", () => {
    expect(shareToProp(1.5, 3)).toBe(50n * 10n ** BigInt(PROP_DP));
    // 1/3: dibulatkan ke bawah, residu ke minggu awal → total tepat 100%.
    const p = itemProportions([1, 1, 1], 3)!;
    expect([...p.values()].reduce((a, b) => a + b, 0n)).toBe(FULL);
    expect(p.get(1)).toBe(333_333_333_334n);
    expect(p.get(2)).toBe(333_333_333_333n);
  });

  it("galat double Excel (0,1 + 0,2) tetap menghasilkan tepat 100%", () => {
    const p = itemProportions([0.1, 0.2], 0.30000000000000004)!;
    expect([...p.values()].reduce((a, b) => a + b, 0n)).toBe(FULL);
  });
});

describe("impor TS ke RAB tersimpan (PR-03, U01)", () => {
  it("berkas TS saja dipetakan ke minggu kontrak; setiap pekerjaan tepat 100%", () => {
    const { analysis, entries } = importTs(officeWorkbook({ rab: false }));
    expect(analysis.errorCount).toBe(0);
    expect(analysis.sheet).toBe("TS");
    expect(analysis.tsWeeks).toBe(8);
    expect(analysis.items).toBe(SAMPLE_ITEM_COUNT);
    expect(analysis.mapping[0]).toMatchObject({
      week: 1,
      column: "F",
      start: "2027-01-04",
      end: "2027-01-10",
    });
    expect(analysis.mapping[7]).toMatchObject({ week: 8, column: "M" });
    expect(analysis.ready).toBe(true);

    const rows = savedRab();
    const summary = summarize(
      scheduleBasis(rows, CONTRACT),
      deserializeSchedule(entries),
      8,
    );
    expect(summary.ready).toBe(true);
    expect(summary.total).toBe(FULL);
    for (const st of summary.items.values()) expect(st.total).toBe(FULL);
  });

  it("menampilkan selisih rencana dengan angka Excel (mingguan dan kumulatif)", () => {
    const { analysis } = importTs(officeWorkbook());
    expect(analysis.comparison).toHaveLength(8);
    const last = analysis.comparison!.at(-1)!;
    expect(BigInt(last.cumulative)).toBe(FULL);
    expect(last.excelCumulative).toBeCloseTo(100, 9);
    expect(analysis.maxDifference).not.toBeNull();
    expect(analysis.maxDifference!).toBeLessThan(1e-9);
  });

  it("target 95% ditolak dengan sel; tidak ada isian yang dikirim", () => {
    const { analysis, entries } = importTs(
      officeWorkbook({ schedule: { "II.A.2": 95 } }),
    );
    expect(entries).toBeNull();
    const issue = analysis.issues.find((i) => /II\.A\.2/.test(i.problem));
    expect(issue).toMatchObject({ level: "error", sheet: "TS", cell: "E22" });
    expect(issue?.problem).toContain("95%");
  });

  it("jumlah minggu TS harus sama dengan kalender kontrak", () => {
    const { analysis, entries } = importTs(
      officeWorkbook({ rab: false }),
      savedRab(),
      calendar("2027-01-04", "2027-03-07"),
    );
    expect(entries).toBeNull();
    expect(analysis.mapping).toHaveLength(0);
    expect(analysis.issues[0]?.problem).toContain(
      "Jumlah minggu TS (8) berbeda dengan kalender kontrak (9 minggu",
    );
  });

  it("pekerjaan TS yang tidak ada di RAB tersimpan dan pekerjaan RAB tanpa TS ditolak", () => {
    const rab = savedRab(withRow(1, { code: 9 }));
    const { analysis } = importTs(officeWorkbook({ rab: false }), rab);
    const problems = analysis.issues.map((i) => i.problem);
    expect(problems).toContain("Pekerjaan I.1 tidak ada di RAB tersimpan");
    expect(problems).toContain(
      "Target tidak lengkap: pekerjaan I.9 belum ada di TS",
    );
  });

  it("bobot Excel yang berbeda dari RAB tersimpan diberi peringatan, jadwal tetap 100% item", () => {
    const rab = savedRab(withRow(1, { volume: 2 }));
    const { analysis, entries } = importTs(officeWorkbook({ rab: false }), rab);
    expect(analysis.errorCount).toBe(0);
    expect(analysis.warningCount).toBeGreaterThan(0);
    expect(analysis.issues[0]).toMatchObject({ level: "warning", cell: "E17" });
    expect(entries).not.toBeNull();
  });

  it("tanpa sheet TS atau RAB belum valid: ditolak dengan petunjuk", () => {
    const noTs = importTs(officeWorkbook({ schedule: false }));
    expect(noTs.analysis.issues[0]?.problem).toBe("Sheet TS tidak ditemukan");
    const invalid = importTs(officeWorkbook({ rab: false }), []);
    expect(invalid.analysis.issues[0]?.problem).toContain(
      "RAB tersimpan belum valid",
    );
  });
});

describe("Kurva S, batas minggu dan kumulatif dari jadwal tersimpan (T05)", () => {
  // Setiap pekerjaan dibagi 1/3 pada minggu 1–3 (residu ke minggu awal),
  // seperti baris plan_targets numeric(14,10) dari database.
  const rows = savedRab();
  const items = rows.filter((r) => r.kind === "item");
  const stored = items.flatMap((r) => [
    { work_item_id: r.id, week: 1, proportion: "33.3333333334" },
    { work_item_id: r.id, week: 2, proportion: "33.3333333333" },
    { work_item_id: r.id, week: 3, proportion: "33.3333333333" },
  ]);

  it("total target dan Kurva S: kumulatif naik, tepat 100% tanpa float di minggu terakhir", () => {
    const s = summarize(
      scheduleBasis(rows, CONTRACT),
      deserializeSchedule(targetsToEntries(stored)),
      8,
    );
    expect(s.ready).toBe(true);
    expect(s.total).toBe(FULL);
    const weekly = s.weekly!;
    const cumulative = s.cumulative!;
    expect(weekly.reduce((a, b) => a + b, 0n)).toBe(FULL);
    let run = 0n;
    for (let i = 0; i < 8; i++) {
      run += weekly[i]!;
      expect(cumulative[i]).toBe(run);
      if (i > 0) expect(cumulative[i]! >= cumulative[i - 1]!).toBe(true);
    }
    // Minggu 3 sudah 100% proyek; minggu 4–8 datar.
    expect(cumulative[2]).toBe(FULL);
    expect(cumulative[7]).toBe(FULL);
    for (const st of s.items.values()) expect(st.total).toBe(FULL);
  });

  it("minggu awal dan akhir parsial: Rabu 6 Jan – Rabu 24 Feb 2027 = 8 minggu", () => {
    const c = calendar("2027-01-06", "2027-02-24");
    expect(c.weeks).toHaveLength(8);
    expect(c.weeks[0]).toMatchObject({
      start: "2027-01-06",
      end: "2027-01-10",
    });
    expect(c.weeks[1]).toMatchObject({
      start: "2027-01-11",
      end: "2027-01-17",
    });
    expect(c.weeks[7]).toMatchObject({
      start: "2027-02-22",
      end: "2027-02-24",
    });
    // Isian di minggu 9 berada di luar periode: tidak masuk total, jadwal belum siap.
    const outside = summarize(
      scheduleBasis(rows, CONTRACT),
      deserializeSchedule(
        targetsToEntries([
          ...stored.filter((t) => t.work_item_id !== items[0]!.id),
          { work_item_id: items[0]!.id, week: 1, proportion: "50" },
          { work_item_id: items[0]!.id, week: 9, proportion: "50" },
        ]),
      ),
      c.weeks.length,
    );
    expect(outside.counts.outsideCells).toBe(1);
    expect(outside.ready).toBe(false);
  });

  it("pengelompokan bulan hanya tampilan: minggu, target dan Kurva S tidak berubah", () => {
    const base = contractCalendarInput("2027-01-06", "2027-02-24")!;
    // Bawaan jadwal DB: empat minggu (presentasi). Periode bulanan resmi
    // mengikuti PG-07 (K2 masih usulan) dan modul laporan, bukan nilai ini.
    expect(base.monthGrouping).toBe("empat-minggu");
    const built = (
      ["empat-minggu", "bulan-kalender", { weeks: [3, 5] }] as const
    )
      .map((g) => buildCalendar({ ...base, monthGrouping: g }))
      .map((r) => (r.ok ? r.calendar : null)!);
    const [four, monthly, custom] = built;
    expect(monthly!.weeks).toEqual(four!.weeks);
    expect(custom!.weeks).toEqual(four!.weeks);
    expect(four!.months.map((m) => [m.fromWeek, m.toWeek])).not.toEqual(
      monthly!.months.map((m) => [m.fromWeek, m.toWeek]),
    );
    const curve = (c: ContractCalendar) =>
      summarize(
        scheduleBasis(rows, CONTRACT),
        deserializeSchedule(targetsToEntries(stored)),
        c.weeks.length,
      ).cumulative;
    expect(curve(monthly!)).toEqual(curve(four!));
    expect(curve(custom!)).toEqual(curve(four!));
  });
});
