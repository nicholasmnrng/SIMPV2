import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { computeRab } from "@/features/rab/calc";
import { findRabProject, RAB_PROJECTS } from "@/features/rab/data";
import type { RabContract, RabRow } from "@/features/rab/types";
import {
  buildCalendar,
  type ContractCalendar,
  formatPeriodShort,
  formatWeekRange,
  formatWeekRangeLong,
  groupMonths,
  weekOfDate,
} from "./calendar";
import { calendarInput, initialSchedule, officialCumulative } from "./data";
import {
  aggregateValue,
  basisSnapshot,
  commitText,
  deserializeSchedule,
  distributeEven,
  EMPTY_CELLS,
  evenCells,
  exactPct,
  FULL,
  formatPct,
  formatPctVisible,
  fromProp,
  groupAggregates,
  type ItemCells,
  itemWeight,
  parsePercent,
  readSnapshot,
  recapWeeks,
  type Schedule,
  scheduleBasis,
  serializeSchedule,
  setCell,
  summarize,
  syncReport,
  toProp,
} from "./engine";
import {
  saveScheduleDraft,
  ScheduleSaveError,
  scheduleStateKey,
} from "./store";

const cal = (start: string, durationDays: number): ContractCalendar => {
  const r = buildCalendar({ start, durationDays });
  if (!r.ok) throw new Error(r.error);
  return r.calendar;
};
const pct = (s: string) => {
  const p = parsePercent(s);
  if (!p.ok) throw new Error(p.reason);
  return p.v;
};
const ok = (cells: ItemCells, w: number) => {
  const c = cells.get(w);
  return c?.kind === "ok" ? c.p : undefined;
};

const contract: RabContract = {
  status: "draf",
  version: "uji",
  number: "-",
  taxLabel: "PPN",
  taxRatePct: "11",
  officialValue: null,
};
const g = (id: string, parentId: string | null = null): RabRow => ({
  id,
  parentId,
  kind: "kelompok",
  code: id,
  description: `Kelompok ${id}`,
  unit: "",
  volume: "",
  unitPrice: "",
});
const item = (
  id: string,
  parentId: string | null,
  volume: string,
  unitPrice: string,
): RabRow => ({
  id,
  parentId,
  kind: "item",
  code: id,
  description: `Item ${id}`,
  unit: "ls",
  volume,
  unitPrice,
});
/** RAB 100 juta: a = 12%, b = 88% (nilai sebelum pajak). */
const rows = [
  g("I"),
  g("IA", "I"),
  item("a", "IA", "1", "12.000.000"),
  item("b", "I", "1", "88.000.000"),
  g("II"),
  item("z", "II", "0", "5.000"),
];
const basis = scheduleBasis(rows, contract);
const SNAP = basisSnapshot(basis);

describe("kalender kontrak", () => {
  it("fixture Excel: 16 Juli 2026, 150 hari, 22 minggu Senin–Minggu", () => {
    const c = cal("2026-07-16", 150);
    expect(c.end).toBe("2026-12-12");
    expect(c.weeks).toHaveLength(22);
    expect(c.weeks[0]).toMatchObject({
      start: "2026-07-16",
      end: "2026-07-19",
      days: 4,
      partial: true,
    });
    expect(c.weeks[1]).toMatchObject({
      start: "2026-07-20",
      end: "2026-07-26",
    });
    expect(c.weeks[2]).toMatchObject({
      start: "2026-07-27",
      end: "2026-08-02",
    });
    expect(c.weeks[21]).toMatchObject({
      start: "2026-12-07",
      end: "2026-12-12",
      days: 6,
      partial: true,
    });
    expect(formatWeekRange(c.weeks[0]!)).toBe("16–19 Jul");
    expect(formatWeekRange(c.weeks[2]!)).toBe("27 Jul–2 Agu");
    // Pengelompokan visual sama dengan sheet TS: I = 1–5, II = 6–9, …, V = 18–22.
    expect(c.months.map((m) => [m.label, m.fromWeek, m.toWeek])).toEqual([
      ["Bulan I", 1, 5],
      ["Bulan II", 6, 9],
      ["Bulan III", 10, 13],
      ["Bulan IV", 14, 17],
      ["Bulan V", 18, 22],
    ]);
    expect(c.weeks.reduce((s, w) => s + w.days, 0)).toBe(150);
  });

  it("kontrak satu hari dan tanggal akhir eksplisit (inklusif)", () => {
    const one = cal("2026-07-16", 1);
    expect(one.end).toBe("2026-07-16");
    expect(one.weeks).toEqual([
      { n: 1, start: "2026-07-16", end: "2026-07-16", days: 1, partial: true },
    ]);
    expect(one.months).toHaveLength(1);
    const byEnd = buildCalendar({ start: "2026-07-16", end: "2026-12-12" });
    expect(byEnd.ok && byEnd.calendar.durationDays).toBe(150);
    expect(buildCalendar({ start: "2026-07-16", durationDays: 0 }).ok).toBe(
      false,
    );
    expect(buildCalendar({ start: "2026-02-30", durationDays: 3 }).ok).toBe(
      false,
    );
    expect(buildCalendar({ start: "2026-07-16", end: "2026-07-10" }).ok).toBe(
      false,
    );
    expect(
      buildCalendar({ start: "2026-07-16", end: "2026-07-20", durationDays: 3 })
        .ok,
    ).toBe(false);
  });

  it("minggu parsial, pergantian bulan dan tahun", () => {
    const c = cal("2026-12-30", 10); // Rabu
    expect(c.end).toBe("2027-01-08");
    expect(c.weeks.map((w) => [w.start, w.end, w.partial])).toEqual([
      ["2026-12-30", "2027-01-03", true],
      ["2027-01-04", "2027-01-08", true],
    ]);
    expect(formatWeekRange(c.weeks[0]!)).toBe("30 Des 2026–3 Jan 2027");
    // Mulai Senin: minggu pertama penuh.
    expect(cal("2026-07-06", 210).weeks).toHaveLength(30);
    expect(cal("2026-07-06", 210).weeks.every((w) => !w.partial)).toBe(true);
    expect(weekOfDate(cal("2026-07-16", 150), "2026-07-27")).toBe(3);
    expect(weekOfDate(cal("2026-07-16", 150), "2026-12-13")).toBeNull();
  });

  it("tahun kabisat: 29 Februari ikut dihitung", () => {
    const leap = cal("2028-02-28", 3);
    expect(leap.end).toBe("2028-03-01");
    expect(cal("2027-02-28", 3).end).toBe("2027-03-02");
    expect(cal("2028-01-01", 366).end).toBe("2028-12-31");
  });

  it("tidak bergeser oleh zona waktu perangkat", () => {
    const prev = process.env.TZ;
    process.env.TZ = "America/Los_Angeles";
    try {
      expect(cal("2026-07-16", 150).weeks[1]!.start).toBe("2026-07-20");
    } finally {
      process.env.TZ = prev;
    }
  });
});

describe("dua mode dan presisi", () => {
  it("bobot RAB dari nilai sebelum pajak; pajak dan nilai resmi tidak berpengaruh", () => {
    expect(formatPct(itemWeight(basis, "a")!)).toBe("12,00");
    for (const c of [
      { ...contract, taxRatePct: "0" },
      { ...contract, taxRatePct: "12,5", officialValue: "1" },
    ]) {
      const b = scheduleBasis(rows, c);
      expect(itemWeight(b, "a")).toBe(itemWeight(basis, "a"));
      expect(b.work).toBe(basis.work);
    }
  });

  it("konversi: item 12% → 3% bobot = 25% progres, dan sebaliknya", () => {
    const p = toProp(pct("3"), "bobot", basis, "a");
    expect(p.ok && p.v).toBe(pct("25"));
    expect(fromProp(pct("25"), "bobot", basis, "a")).toBe(pct("3"));
    expect(fromProp(pct("25"), "progres", basis, "a")).toBe(pct("25"));
  });

  it("pergantian mode berulang tidak mengubah sumber data", () => {
    const cells = evenCells(1, 7);
    const before = serializeSchedule(new Map([["a", cells]]));
    for (let i = 0; i < 50; i++) {
      // Tampilan dihitung dari proporsi; proporsi tidak pernah ditulis ulang dari tampilan.
      for (const [, c] of cells)
        if (c.kind === "ok") {
          fromProp(c.p, "bobot", basis, "a");
          fromProp(c.p, "progres", basis, "a");
        }
    }
    expect(serializeSchedule(new Map([["a", cells]]))).toEqual(before);
  });

  it("100% dibagi 3 dan 7 tepat, residu deterministik di minggu awal", () => {
    for (const n of [3, 7]) {
      const cells = evenCells(1, n);
      let sum = 0n;
      for (const [, c] of cells) if (c.kind === "ok") sum += c.p;
      expect(sum).toBe(FULL);
      expect(evenCells(1, n)).toEqual(cells);
    }
    const three = evenCells(1, 3);
    expect(ok(three, 1)! - ok(three, 3)!).toBe(1n);
    expect(formatPct(ok(three, 2)!)).toBe("33,3333");
  });

  it("isian sama dengan sisa tampil dibaca sebagai sisa tepat", () => {
    let cells: ItemCells = new Map([
      [1, { kind: "ok", p: ok(evenCells(1, 3), 1)! }],
      [2, { kind: "ok", p: ok(evenCells(1, 3), 2)! }],
    ]);
    const c = commitText(cells, 3, "33,3333", "progres", basis, "a");
    expect(c).toEqual({ kind: "ok", p: FULL - ok(cells, 1)! - ok(cells, 2)! });
    cells = new Map(cells).set(3, c!);
    const s = summarize(basis, new Map([["a", cells]]), 3);
    expect(s.items.get("a")!.state).toBe("lengkap");
    // Nilai lain tidak di-snap.
    expect(commitText(cells, 3, "30", "progres", basis, "a")).toEqual({
      kind: "ok",
      p: pct("30"),
    });
  });

  it("input tidak sah dipertahankan, bukan nol", () => {
    for (const t of ["abc", "-1", "=E17/2", "1e-3", "1,12345678901"]) {
      const c = commitText(EMPTY_CELLS, 1, t, "progres", basis, "a");
      expect(c?.kind).toBe("raw");
      if (c?.kind === "raw") expect(c.text).toBe(t);
    }
    expect(commitText(EMPTY_CELLS, 1, "", "progres", basis, "a")).toBeNull();
    expect(commitText(EMPTY_CELLS, 1, "2,5%", "bobot", basis, "a")).toEqual({
      kind: "ok",
      p: (pct("2,5") * basis.work) / basis.value.get("a")!,
    });
    const s = summarize(
      basis,
      setCell(new Map(), "a", 2, { kind: "raw", text: "x", reason: "" }),
      5,
    );
    expect(s.counts.invalidCells).toBe(1);
    expect(s.errorCount).toBe(1);
    expect(s.weekly![1]).toBe(0n);
  });

  it("item bobot nol: tanpa NaN, hanya lewat mode Progres", () => {
    expect(itemWeight(basis, "z")).toBe(0n);
    const viaBobot = commitText(EMPTY_CELLS, 1, "1", "bobot", basis, "z");
    expect(viaBobot?.kind).toBe("raw");
    const viaProgres = commitText(EMPTY_CELLS, 1, "100", "progres", basis, "z");
    expect(viaProgres).toEqual({ kind: "ok", p: FULL });
    expect(fromProp(FULL, "bobot", basis, "z")).toBe(0n);
    const s = summarize(
      basis,
      new Map([["z", new Map([[1, viaProgres!]])]]),
      3,
    );
    expect(s.items.get("z")!.required).toBe(false);
    for (const v of s.weekly!) expect(typeof v).toBe("bigint");
  });
});

describe("distribusi otomatis", () => {
  it("rata pada rentang kosong: 12% minggu 3–8 → 2% per minggu", () => {
    const r = distributeEven(EMPTY_CELLS, [3, 4, 5, 6, 7, 8]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    for (let w = 3; w <= 8; w++)
      expect(formatPct(fromProp(ok(r.cells, w)!, "bobot", basis, "a")!)).toBe(
        "2,00",
      );
  });

  it("sisa bobot: minggu 1 = 3%, rentang 3–5 → 3% masing-masing", () => {
    const start = new Map([[1, { kind: "ok" as const, p: pct("25") }]]);
    const r = distributeEven(start, [3, 4, 5]);
    expect(r.ok && r.available).toBe(pct("75"));
    if (!r.ok) return;
    expect(ok(r.cells, 1)).toBe(pct("25")); // di luar rentang dipertahankan
    for (const w of [3, 4, 5])
      expect(fromProp(ok(r.cells, w)!, "bobot", basis, "a")).toBe(pct("3"));
  });

  it("rentang yang sudah terisi dihitung ulang tanpa dikurangi dua kali", () => {
    const start: ItemCells = new Map([
      [1, { kind: "ok", p: pct("25") }],
      [3, { kind: "ok", p: pct("50") }],
      [4, { kind: "ok", p: pct("10") }],
    ]);
    const r = distributeEven(start, [3, 4, 5]);
    expect(r.ok && r.available).toBe(pct("75"));
    expect(r.ok && r.overwritten).toBe(2);
    if (r.ok) expect(ok(r.cells, 5)).toBe(pct("25"));
  });

  it("tidak berurutan dan berlebih di luar rentang", () => {
    const r = distributeEven(EMPTY_CELLS, [1, 22]);
    expect(r.ok && ok(r.cells, 1)).toBe(pct("50"));
    expect(r.ok && ok(r.cells, 22)).toBe(pct("50"));
    expect(r.ok && r.cells.has(10)).toBe(false);
    const over = distributeEven(
      new Map([
        [1, { kind: "ok", p: pct("80") }],
        [2, { kind: "ok", p: pct("40") }],
      ]),
      [5],
    );
    expect(over.ok).toBe(false);
    if (!over.ok) expect(over.reason).toMatch(/melebihi 100%/);
    expect(
      distributeEven(new Map([[1, { kind: "ok", p: FULL }]]), [2]).ok,
    ).toBe(false);
  });
});

describe("validasi, agregasi dan rekap", () => {
  it("kurang, lengkap dan berlebih dibedakan; berlebih memblokir", () => {
    const s = summarize(
      basis,
      new Map<string, ItemCells>([
        ["a", new Map([[1, { kind: "ok", p: pct("60") }]])],
        ["b", new Map([[1, { kind: "ok", p: pct("120") }]])],
      ]),
      3,
    );
    expect(s.items.get("a")).toMatchObject({ state: "sebagian" });
    expect(formatPct(s.items.get("a")!.remaining)).toBe("40,00");
    expect(s.items.get("b")!.state).toBe("berlebih");
    expect(s.errorCount).toBe(1);
    expect(s.ready).toBe(false);
  });

  it("rencana mingguan, kumulatif dan kesiapan tepat 100%", () => {
    const sched: Schedule = new Map([
      ["a", evenCells(1, 3)],
      ["b", evenCells(2, 3)],
    ]);
    const s = summarize(basis, sched, 3);
    // a 12%/3 = 4% per minggu, b 88%/2 = 44%.
    expect(s.weekly!.map((v) => formatPct(v))).toEqual([
      "4,00",
      "48,00",
      "48,00",
    ]);
    expect(s.cumulative!.map((v) => formatPct(v))).toEqual([
      "4,00",
      "52,00",
      "100,00",
    ]);
    expect(s.total).toBe(FULL);
    expect(s.cumulative!.at(-1)).toBe(FULL);
    expect(s.ready).toBe(true);
    expect(summarize(basis, sched, 3, false).ready).toBe(false);
    expect(
      summarize(basis, new Map([...sched, ["x", evenCells(1, 1)]]), 3).orphans,
    ).toEqual(["x"]);
    // Isian di luar periode (kalender berubah) adalah kesalahan.
    const outside = summarize(
      basis,
      setCell(sched, "a", 9, { kind: "ok", p: 1n }),
      3,
    );
    expect(outside.counts.outsideCells).toBe(1);
  });

  it("agregasi kelompok tanpa menghitung ganda", () => {
    const sched: Schedule = new Map([
      ["a", evenCells(1, 2)],
      ["b", evenCells(1, 1)],
    ]);
    const agg = groupAggregates(basis, sched, 2);
    const I = agg.get("I")!;
    // Bobot: Mg 1 = 6% (a) + 88% (b) = 94%; kelompok IA hanya a.
    expect(formatPct(aggregateValue(I.weekNum[0]!, I, "bobot", basis)!)).toBe(
      "94,00",
    );
    expect(formatPct(aggregateValue(I.totalNum, I, "bobot", basis)!)).toBe(
      "100,00",
    );
    // Progres kelompok tertimbang nilai, bukan penjumlahan persen item.
    expect(formatPct(aggregateValue(I.weekNum[0]!, I, "progres", basis)!)).toBe(
      "94,00",
    );
    const IA = agg.get("IA")!;
    expect(
      formatPct(aggregateValue(IA.weekNum[0]!, IA, "progres", basis)!),
    ).toBe("50,00");
    // Kelompok bernilai nol: progres tidak tersedia.
    const II = agg.get("II")!;
    expect(aggregateValue(II.totalNum, II, "progres", basis)).toBeNull();
    const s = summarize(basis, sched, 2);
    expect(s.total).toBe(FULL);
  });

  it("RAB belum valid: kontribusi tidak dihitung", () => {
    const bad = scheduleBasis([...rows, item("c", "I", "", "1")], contract);
    expect(bad.valid).toBe(false);
    const s = summarize(bad, new Map([["a", evenCells(1, 1)]]), 2);
    expect(s.weekly).toBeNull();
    expect(s.ready).toBe(false);
    expect(toProp(pct("1"), "bobot", bad, "a").ok).toBe(false);
  });
});

describe("sinkronisasi RAB dan data", () => {
  it("item baru, dihapus dan berubah ditandai; proporsi dipertahankan", () => {
    const saved = basisSnapshot(basis);
    const sched: Schedule = new Map([
      ["a", evenCells(1, 2)],
      ["b", evenCells(1, 1)],
    ]);
    const changedRows = rows
      .filter((r) => r.id !== "b")
      .map((r) => (r.id === "a" ? { ...r, volume: "2" } : r));
    const next = scheduleBasis(
      [...changedRows, item("n", "II", "1", "1.000")],
      contract,
    );
    const rep = syncReport(next, saved, sched);
    expect(rep.added).toEqual(["n"]);
    expect(rep.removed).toEqual(["b"]);
    expect(rep.changed).toEqual(["a"]);
    expect(rep.pending).toBe(true);
    const s = summarize(next, sched, 2);
    expect(s.orphans).toEqual(["b"]);
    expect(s.items.get("a")!.state).toBe("lengkap"); // proporsi tetap
    // Kontribusi dihitung ulang dari bobot terbaru.
    expect(itemWeight(next, "a")).not.toBe(itemWeight(basis, "a"));
  });

  it("serialisasi: hanya sel sah; data rusak diabaikan", () => {
    const sched: Schedule = new Map([["a", evenCells(1, 3)]]);
    expect(deserializeSchedule(serializeSchedule(sched))).toEqual(sched);
    expect(() =>
      serializeSchedule(
        setCell(sched, "a", 1, { kind: "raw", text: "x", reason: "" }),
      ),
    ).toThrow();
    expect(
      deserializeSchedule({ a: { "1": "abc", x: "1", "2": "5" }, b: 3 }),
    ).toEqual(new Map([["a", new Map([[2, { kind: "ok", p: 5n }]])]]));
    expect(exactPct(pct("33,3333333333"))).toBe("33,3333333333");
  });

  it("data simulasi: aktif lengkap dan siap, draf sebagian, kalender fixture", () => {
    for (const p of RAB_PROJECTS) {
      const input = calendarInput(p.slug)!;
      const c = buildCalendar(input);
      expect(c.ok).toBe(true);
      if (!c.ok) continue;
      const b = scheduleBasis(p.rows, p.contract);
      const sched = initialSchedule(
        p.slug,
        p.rows.map((r) => r.id),
      );
      const s = summarize(b, sched, c.calendar.weeks.length);
      if (p.contract.status === "aktif") {
        expect(s.ready).toBe(true);
        expect(s.total).toBe(FULL);
      } else expect(s.ready).toBe(false);
    }
    const draft = findRabProject("draf-transmisi-pipa")!;
    const c = buildCalendar(calendarInput(draft.slug)!);
    expect(c.ok && c.calendar.weeks.length).toBe(22);
    const s = summarize(
      scheduleBasis(draft.rows, draft.contract),
      initialSchedule(
        draft.slug,
        draft.rows.map((r) => r.id),
      ),
      22,
    );
    expect(s.counts.partial).toBeGreaterThan(0);
    expect(s.counts.empty).toBeGreaterThan(0);
    expect(s.errorCount).toBe(0);
    // Realisasi resmi hanya untuk minggu yang sudah disahkan; draf tidak punya.
    expect(
      officialCumulative("draf-transmisi-pipa", "Draf kontrak awal", 22),
    ).toBeNull();
    const real = officialCumulative(
      "lab-terpadu-blok-c",
      "Kontrak awal • v1",
      20,
    )!;
    expect(real[14]).not.toBeNull();
    expect(real[15]).toBeNull();
    expect(
      officialCumulative(
        "jalan-mekarwangi-ruas-3",
        "Kontrak awal • v1",
        12,
      )!.every((v) => v == null),
    ).toBe(true);
    // Bobot jadwal dari RAB yang sama dengan nilai pekerjaan.
    expect(computeRab(draft.rows, draft.contract).work).toBe(
      scheduleBasis(draft.rows, draft.contract).work,
    );
  });
});

describe("penyimpanan draf", () => {
  const mem = new Map<string, string>();
  beforeEach(() => {
    mem.clear();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => mem.get(k) ?? null,
        setItem: (k: string, v: string) => void mem.set(k, v),
        removeItem: (k: string) => void mem.delete(k),
      },
      addEventListener: () => {},
      removeEventListener: () => {},
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("draf belum lengkap boleh disimpan; data tidak sah ditolak; kontrak aktif terkunci", () => {
    const partial: Schedule = new Map([
      ["a", new Map([[1, { kind: "ok", p: pct("60") }]])],
    ]);
    saveScheduleDraft(
      "draf-transmisi-pipa",
      "Draf kontrak awal",
      partial,
      SNAP,
      0,
    );
    const stored = JSON.parse(mem.get("simp.sim.schedule.v1")!) as Record<
      string,
      { entries: unknown }
    >;
    const key = scheduleStateKey("draf-transmisi-pipa", "Draf kontrak awal");
    expect(Object.keys(stored)).toEqual([key]);
    expect(deserializeSchedule(stored[key]!.entries)).toEqual(partial);

    expect(() =>
      saveScheduleDraft(
        "draf-transmisi-pipa",
        "Draf kontrak awal",
        partial,
        SNAP,
        1,
      ),
    ).toThrow(ScheduleSaveError);
    expect(() =>
      saveScheduleDraft(
        "draf-transmisi-pipa",
        "Draf kontrak awal",
        setCell(partial, "a", 2, { kind: "raw", text: "x", reason: "" }),
        SNAP,
        0,
      ),
    ).toThrow(/tidak sah/);
    expect(() =>
      saveScheduleDraft(
        "spam-zona-timur",
        "Kontrak awal • v1",
        partial,
        SNAP,
        0,
      ),
    ).toThrow(/terkunci/);
  });

  it("state terisolasi per proyek dan versi kontrak", () => {
    const a: Schedule = new Map([["a", evenCells(1, 1)]]);
    saveScheduleDraft("draf-transmisi-pipa", "Draf kontrak awal", a, SNAP, 0);
    saveScheduleDraft(
      "draf-uji-320-item",
      "Draf uji beban",
      new Map(),
      SNAP,
      0,
    );
    saveScheduleDraft("draf-transmisi-pipa", "Draf revisi", new Map(), SNAP, 0);
    const stored = JSON.parse(mem.get("simp.sim.schedule.v1")!) as Record<
      string,
      { entries: Record<string, unknown> }
    >;
    expect(Object.keys(stored).sort()).toEqual([
      "draf-transmisi-pipa@Draf kontrak awal",
      "draf-transmisi-pipa@Draf revisi",
      "draf-uji-320-item@Draf uji beban",
    ]);
    expect(
      Object.keys(stored["draf-transmisi-pipa@Draf revisi"]!.entries),
    ).toEqual([]);
  });
});

describe("T01C-2AB-R1 • sinkronisasi RAB", () => {
  const sched: Schedule = new Map([
    ["a", evenCells(1, 2)],
    ["b", evenCells(1, 1)],
  ]);

  it("perubahan penyebut: nilai a berubah (A), bobot b ikut berubah (B)", () => {
    const next = scheduleBasis(
      rows.map((r) => (r.id === "a" ? { ...r, volume: "2" } : r)),
      contract,
    );
    const rep = syncReport(next, SNAP, sched);
    expect(rep.pending).toBe(true);
    const a = rep.changes.find((c) => c.id === "a")!;
    const b = rep.changes.find((c) => c.id === "b")!;
    expect(a.kind).toBe("nilai");
    expect(b.kind).toBe("bobot");
    // 12/100 → 24/112; 88/100 → 88/112.
    expect(formatPct(a.before!.weight!)).toBe("12,00");
    expect(formatPct(a.after!.weight!)).toBe("21,4286");
    expect(formatPct(b.after!.weight!)).toBe("78,5714");
    expect(b.before!.value).toBe(b.after!.value);
    // Kontribusi dihitung ulang dengan penyebut terbaru; proporsi tetap.
    const s = summarize(next, sched, 2);
    expect(s.total).toBe(FULL);
    expect(s.items.get("a")!.state).toBe("lengkap");
  });

  it("pajak dan nilai resmi saja tidak memicu sinkronisasi atau mengubah bobot", () => {
    const other = scheduleBasis(rows, {
      ...contract,
      taxRatePct: "12",
      officialValue: "123.456.789",
    });
    expect(itemWeight(other, "a")).toBe(itemWeight(basis, "a"));
    const rep = syncReport(other, SNAP, sched);
    expect(rep.pending).toBe(false);
    expect(rep.changes).toEqual([]);
  });

  it("simpan memperbarui referensi; reload membaca snapshot yang sama", () => {
    const next = scheduleBasis(
      rows.map((r) => (r.id === "a" ? { ...r, volume: "2" } : r)),
      contract,
    );
    const saved = basisSnapshot(next, { previous: SNAP, schedule: sched });
    const reloaded = readSnapshot(JSON.parse(JSON.stringify(saved)));
    expect(reloaded).toEqual(saved);
    expect(syncReport(next, reloaded, sched).pending).toBe(false);
  });

  it("item baru dan dihapus: jadwal lama dibawa untuk ditinjau, tidak dibuang diam-diam", () => {
    const next = scheduleBasis(
      [...rows.filter((r) => r.id !== "b"), item("n", "II", "1", "1.000")],
      contract,
    );
    const rep = syncReport(next, SNAP, sched);
    expect(rep.changes.find((c) => c.id === "n")!.kind).toBe("baru");
    const del = rep.changes.find((c) => c.id === "b")!;
    expect(del.kind).toBe("dihapus");
    expect(del.scheduled).toBe(true);
    expect(del.before!.value).not.toBeNull();
    // Kontribusi item terhapus tidak masuk total terbaru.
    const s = summarize(next, sched, 2);
    expect(s.orphans).toEqual(["b"]);
    expect(s.total).toBe(itemWeight(next, "a"));
    // Setelah disimpan: tidak lagi tertunda, tetapi tetap terdaftar.
    const after = basisSnapshot(next, { previous: SNAP, schedule: sched });
    expect(after.items.b!.removed).toBe(true);
    const rep2 = syncReport(next, after, sched);
    expect(rep2.pending).toBe(false);
    expect(rep2.removed).toEqual(["b"]);
    expect(rep2.changes.map((c) => c.kind)).toEqual(["dihapus"]);
  });

  it("perubahan uraian saja: jenis E tanpa perubahan bobot", () => {
    const next = scheduleBasis(
      rows.map((r) => (r.id === "a" ? { ...r, description: "Ganti" } : r)),
      contract,
    );
    const rep = syncReport(next, SNAP, sched);
    expect(rep.changes.map((c) => [c.id, c.kind])).toEqual([["a", "lain"]]);
    expect(rep.changes[0]!.before!.weight).toBe(rep.changes[0]!.after!.weight);
  });

  it("snapshot format lama tetap dibaca; data rusak diabaikan", () => {
    const legacy = readSnapshot({ a: "1200000000000000000000", b: null });
    expect(legacy!.items.a!.value).toBe("1200000000000000000000");
    expect(legacy!.work).toBeNull();
    expect(readSnapshot("x")).toBeNull();
    expect(
      readSnapshot({ v: 2, work: "abc", items: { a: 5 } })!.work,
    ).toBeNull();
  });
});

describe("T01C-2AB-R1 • validasi dan rekap", () => {
  it("isian tidak sah: total/sisa tidak dapat dihitung, rekap sementara, kelompok ditandai", () => {
    const sched: Schedule = new Map([
      [
        "a",
        new Map<number, import("./engine").Cell>([
          [1, { kind: "ok", p: pct("50") }],
          [2, { kind: "raw", text: "abc", reason: "x" }],
        ]),
      ],
    ]);
    const s = summarize(basis, sched, 3);
    const st = s.items.get("a")!;
    expect(st.computable).toBe(false);
    expect(s.provisional).toBe(true);
    expect(s.affectedWeeks).toEqual([false, true, false]);
    expect(s.errorCount).toBe(1);
    expect(s.ready).toBe(false);
    const agg = groupAggregates(basis, sched, 3);
    expect([...agg.get("IA")!.invalidWeeks]).toEqual([2]);
    expect([...agg.get("I")!.invalidWeeks]).toEqual([2]);
    expect(agg.get("II")!.invalidWeeks.size).toBe(0);
    const recap = recapWeeks(s, [1, 2, 3], 3);
    expect(recap[0]!.dev).not.toBeNull();
    expect(recap[1]!.planAffected).toBe(true);
    // Deviasi tidak final sejak minggu terdampak.
    expect(recap[1]!.dev).toBeNull();
    expect(recap[2]!.dev).toBeNull();
    expect(recap[2]!.cumAffected).toBe(true);
  });

  it("berlebih tetap menampilkan total 120% dan lebih 20%; belum lengkap boleh", () => {
    const over = summarize(
      basis,
      new Map([
        [
          "a",
          new Map([
            [1, { kind: "ok" as const, p: pct("50") }],
            [2, { kind: "ok" as const, p: pct("70") }],
          ]),
        ],
      ]),
      2,
    );
    const st = over.items.get("a")!;
    expect(st.computable).toBe(true);
    expect(formatPct(st.total)).toBe("120,00");
    expect(formatPct(-st.remaining)).toBe("20,00");
    expect(st.state).toBe("berlebih");
    expect(over.errorCount).toBe(1);
    const partial = summarize(
      basis,
      new Map([["a", new Map([[1, { kind: "ok" as const, p: pct("60") }]])]]),
      2,
    );
    expect(partial.errorCount).toBe(0);
    expect(partial.ready).toBe(false);
    expect(formatPct(partial.items.get("a")!.remaining)).toBe("40,00");
  });

  it("rekap lima baris: tanpa realisasi, realisasi nol, deviasi positif/negatif/nol", () => {
    const sched: Schedule = new Map([
      ["a", evenCells(1, 4)],
      ["b", evenCells(1, 4)],
    ]);
    const s = summarize(basis, sched, 4);
    // Rencana 25% per minggu: kumulatif 25, 50, 75, 100.
    const r = recapWeeks(s, [0, 50, 70, null], 4);
    expect(r.map((x) => formatPct(x.plan!))).toEqual([
      "25,00",
      "25,00",
      "25,00",
      "25,00",
    ]);
    expect(formatPct(r[3]!.planCum!)).toBe("100,00");
    expect(r[0]!.real).toBe(0); // realisasi nol yang disahkan tetap 0
    expect(r[0]!.dev).toBe(-25);
    expect(r[1]!.real).toBe(50);
    expect(r[1]!.dev).toBe(0);
    expect(r[2]!.dev).toBe(-5);
    expect(r[3]!.real).toBeNull(); // belum disahkan → "—"
    expect(r[3]!.dev).toBeNull();
    const ahead = recapWeeks(s, [30, null, null, null], 4);
    expect(ahead[0]!.dev).toBe(5);
    // Tanpa data realisasi sama sekali (draf).
    expect(
      recapWeeks(s, null, 4).every((x) => x.real == null && x.dev == null),
    ).toBe(true);
  });

  it("bobot nol vs bobot sangat kecil", () => {
    const z = summarize(basis, new Map(), 2).items.get("z")!;
    expect(z.required).toBe(false);
    expect(itemWeight(basis, "z")).toBe(0n);
    expect(toProp(pct("1"), "bobot", basis, "z").ok).toBe(false);
    expect(toProp(pct("50"), "progres", basis, "z").ok).toBe(true);
    const tiny = scheduleBasis(
      [item("big", null, "1", "1.000.000.000"), item("t", null, "1", "1")],
      contract,
    );
    const w = itemWeight(tiny, "t")!;
    expect(w > 0n).toBe(true);
    expect(formatPct(w)).toBe("0,00");
    expect(formatPctVisible(w)).toBe("< 0,0001");
    expect(formatPctVisible(0n)).toBe("0,00");
    const s = summarize(tiny, new Map(), 1);
    expect(s.items.get("t")!.required).toBe(true);
  });

  it("redistribusi rentang terisi: alokasi dibagi ulang dibedakan dari sisa", () => {
    const cells = new Map([
      [1, { kind: "ok" as const, p: pct("40") }],
      [3, { kind: "ok" as const, p: pct("20") }],
      [4, { kind: "ok" as const, p: pct("20") }],
      [5, { kind: "ok" as const, p: pct("20") }],
    ]);
    const r = distributeEven(cells, [3, 4, 5]);
    if (!r.ok) throw new Error(r.reason);
    expect(formatPct(r.available)).toBe("60,00");
    expect(formatPct(r.refilled)).toBe("60,00");
    expect(formatPct(r.outside)).toBe("40,00");
    expect(r.overwritten).toBe(3);
    expect(r.residue).toBe(0n);
    const fresh = distributeEven(EMPTY_CELLS, [1, 2, 3]);
    if (!fresh.ok) throw new Error(fresh.reason);
    expect(fresh.refilled).toBe(0n);
    expect(fresh.residue).toBe(1n); // 100/3: residu 1 unit ke minggu awal
  });

  it("isian tidak sah tetap mentah setelah pergantian mode berulang", () => {
    const cells = new Map<number, import("./engine").Cell>([
      [1, { kind: "raw", text: "abc", reason: "x" }],
      [2, { kind: "ok", p: pct("33,3333333333") }],
    ]);
    let p = (cells.get(2) as { p: bigint }).p;
    for (let i = 0; i < 5; i++) {
      const shown = fromProp(p, "bobot", basis, "a")!;
      const back = toProp(shown, "bobot", basis, "a");
      expect(back.ok).toBe(true);
      // Data sumber tidak ditulis ulang oleh pergantian mode.
      p = (cells.get(2) as { p: bigint }).p;
    }
    expect(cells.get(1)!.kind).toBe("raw");
    expect(
      summarize(basis, new Map([["a", cells]]), 2).items.get("a")!.computable,
    ).toBe(false);
  });
});

describe("T01C-2AB-R1 • kalender, periode dan realisasi", () => {
  it("kelompok bulan mengikuti konfigurasi proyek; fallback terdokumentasi", () => {
    const weeks = cal("2026-07-16", 150).weeks;
    const excel = groupMonths(weeks, { weeks: [5, 4, 4, 4, 5] });
    expect(excel.map((m) => [m.label, m.fromWeek, m.toWeek])).toEqual([
      ["Bulan I", 1, 5],
      ["Bulan II", 6, 9],
      ["Bulan III", 10, 13],
      ["Bulan IV", 14, 17],
      ["Bulan V", 18, 22],
    ]);
    // Konfigurasi lebih pendek: sisa minggu ikut bulan terakhir.
    expect(groupMonths(weeks, { weeks: [10] }).at(-1)!.toWeek).toBe(22);
    expect(groupMonths(weeks, { weeks: [6, 6] }).map((m) => m.toWeek)).toEqual([
      6, 22,
    ]);
    expect(groupMonths(weeks, "bulan-kalender")[0]!.label).toBe("Jul 2026");
    expect(
      buildCalendar({ start: "2026-07-16", durationDays: 150 }).ok &&
        cal("2026-07-16", 150).monthGrouping,
    ).toBe("empat-minggu");
  });

  it("format rentang minggu lengkap: lintas bulan, tahun, parsial", () => {
    const c = cal("2026-07-16", 150);
    expect(formatWeekRangeLong(c.weeks[0]!)).toBe("16–19 Jul 2026");
    expect(formatWeekRangeLong(c.weeks[2]!)).toBe("27 Jul – 2 Agu 2026");
    expect(formatWeekRangeLong(c.weeks[21]!)).toBe("7–12 Des 2026");
    const y = cal("2026-12-28", 14);
    expect(formatWeekRangeLong(y.weeks[0]!)).toBe("28 Des 2026 – 3 Jan 2027");
    expect(formatPeriodShort("2026-07-16", "2026-12-12")).toBe(
      "16 Jul – 12 Des 2026",
    );
    expect(formatPeriodShort("2026-07-06", "2027-01-31")).toBe(
      "6 Jul 2026 – 31 Jan 2027",
    );
    // Proyek panjang: nomor minggu tiga digit tetap tersedia.
    expect(cal("2027-02-11", 800).weeks.length).toBeGreaterThan(100);
  });

  it("realisasi hanya untuk proyek dan versi kontrak aktif yang sama", () => {
    expect(officialCumulative("spam-zona-timur", "Revisi lain", 30)).toBeNull();
    expect(
      officialCumulative("draf-uji-320-item", "Draf uji beban", 58),
    ).toBeNull();
    const r = officialCumulative("spam-zona-timur", "Kontrak awal • v1", 30)!;
    expect(r[22]).not.toBeNull();
    expect(r[23]).toBeNull();
  });
});

describe("T01C-2AB-R1 • store", () => {
  const mem = new Map<string, string>();
  beforeEach(() => {
    mem.clear();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => mem.get(k) ?? null,
        setItem: (k: string, v: string) => void mem.set(k, v),
        removeItem: (k: string) => void mem.delete(k),
      },
      addEventListener: () => {},
      removeEventListener: () => {},
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("store menolak distribusi berlebih walau pemanggil melaporkan 0 kesalahan", () => {
    const over: Schedule = new Map([
      [
        "a",
        new Map([
          [1, { kind: "ok" as const, p: pct("70") }],
          [2, { kind: "ok" as const, p: pct("50") }],
        ]),
      ],
    ]);
    expect(() =>
      saveScheduleDraft(
        "draf-transmisi-pipa",
        "Draf kontrak awal",
        over,
        SNAP,
        0,
      ),
    ).toThrow(/melebihi 100%/);
  });

  it("snapshot sinkronisasi ikut tersimpan dan terbaca ulang", () => {
    saveScheduleDraft(
      "draf-transmisi-pipa",
      "Draf kontrak awal",
      new Map(),
      SNAP,
      0,
    );
    const stored = JSON.parse(mem.get("simp.sim.schedule.v1")!) as Record<
      string,
      { basis: unknown }
    >;
    expect(
      readSnapshot(stored["draf-transmisi-pipa@Draf kontrak awal"]!.basis),
    ).toEqual(SNAP);
  });
});
