import { describe, expect, it } from "vitest";
import { U08_PROJECT } from "@/features/projects/contract-fixtures";
import { findRabProject } from "@/features/rab/data";
import { VALUE_DP, VOLUME_DP } from "@/features/rab/decimal";
import type { RabContract, RabRow } from "@/features/rab/types";
import { officialRealization } from "./data";
import {
  activationChecks,
  changePhase,
  dayBefore,
  EMPTY_EDIT,
  evaluateChange,
  type EvaluateInput,
  formatPercent,
  formatPoints,
  parseInput,
  versionTimeline,
} from "./engine";
import { editsFromDb, targetsFromDb, toChangeData } from "./payload";
import { seedChanges } from "./seed";
import { activationState, effectiveContract, evaluate, TODAY } from "./store";
import type { ContractChange, ItemEdit } from "./types";

const U = U08_PROJECT.slug;
const id = (code: string) => `${U}:i:${code}`;
const vol = (n: string) => BigInt(n) * 10n ** BigInt(VOLUME_DP);
const rp = (n: string) => BigInt(n) * 10n ** BigInt(VALUE_DP);

const u08 = findRabProject(U)!;
const realized = officialRealization(U).volumes;

function run(
  edits: Record<string, Partial<ItemEdit>>,
  extra: Partial<EvaluateInput> = {},
) {
  return evaluateChange({
    kind: "addendum",
    baseRows: u08.rows,
    contract: u08.contract,
    edits: Object.fromEntries(
      Object.entries(edits).map(([k, v]) => [k, { ...EMPTY_EDIT, ...v }]),
    ),
    added: [],
    realized,
    durationBase: 84,
    durationText: "",
    ...extra,
  });
}

describe("U08: perubahan volume setelah realisasi resmi", () => {
  it("realisasi resmi C.1 = 500 m dari 1.000 m (50%) sampai minggu disahkan", () => {
    expect(realized.get(id("C.1"))).toBe(vol("500"));
    expect(officialRealization(U).closedThrough).toBe("2026-12-20");
  });

  it("1.000 → 1.200 m: dasar lama 50%, dasar baru 41,67%, tanpa konflik", () => {
    const ev = run({ [id("C.1")]: { add: "200" } });
    const l = ev.lines.get(id("C.1"))!;
    expect(l.volBase).toBe(vol("1000"));
    expect(l.volFinal).toBe(vol("1200"));
    expect(l.progressBase).toBe(50);
    expect(formatPercent(l.progressNew)).toBe("41,67");
    expect(l.conflict).toBeNull();
    expect(ev.conflicts).toHaveLength(0);
    // Data lama tidak diubah: baris dasar tetap 1.000 m.
    expect(u08.rows.find((r) => r.id === id("C.1"))!.volume).toBe("1.000");
  });

  it("1.000 → 450 m: konflik kelebihan realisasi 50 m, realisasi tidak dipotong", () => {
    const ev = run({ [id("C.1")]: { reduce: "550" } });
    const l = ev.lines.get(id("C.1"))!;
    expect(l.volFinal).toBe(vol("450"));
    expect(l.realized).toBe(vol("500"));
    expect(l.conflict?.excess).toBe(vol("50"));
    expect(l.conflict?.message).toContain("kelebihan realisasi 50 m");
    expect(ev.conflicts.map((c) => c.id)).toEqual([id("C.1")]);
  });

  it("menghapus pekerjaan yang sudah terealisasi menjadi konflik", () => {
    const ev = run({ [id("B.1")]: { removed: true } });
    expect(ev.lines.get(id("B.1"))!.conflict?.message).toMatch(
      /tidak dapat dihapus/,
    );
  });
});

describe("Perhitungan nilai, bobot dan total", () => {
  it("volume akhir = awal + tambah − kurang; nilai baru = volume akhir × harga baru", () => {
    const ev = run({
      [id("B.1")]: { add: "200", reduce: "100", price: "100.000" },
    });
    const l = ev.lines.get(id("B.1"))!;
    expect(l.volFinal).toBe(vol("1900"));
    expect(l.valueBase).toBe(rp("171000000"));
    expect(l.valueNew).toBe(rp("190000000"));
    expect(l.delta).toBe(rp("19000000"));
    expect(ev.deltaWork).toBe(rp("19000000"));
  });

  it("koma desimal diterima dan input tidak sah ditandai tanpa menjadi 0", () => {
    expect(parseInput("12,5", VOLUME_DP)).toEqual({
      ok: true,
      v: 125n * 10n ** BigInt(VOLUME_DP - 1),
    });
    const ev = run({ [id("B.1")]: { add: "abc" } });
    const l = ev.lines.get(id("B.1"))!;
    expect(l.issues[0]?.field).toBe("add");
    expect(l.volFinal).toBeNull();
    expect(ev.workNew).toBeNull();
    expect(ev.errorCount).toBe(1);
  });

  it("pengurangan melebihi volume ditolak", () => {
    const ev = run({ [id("A.1")]: { reduce: "2" } });
    expect(ev.lines.get(id("A.1"))!.issues[0]?.message).toMatch(
      /melebihi volume/,
    );
  });

  it("pekerjaan baru: realisasi nol, ikut nilai pekerjaan; kelompok tidak dihitung ganda", () => {
    const added: RabRow = {
      id: `${U}:n:x`,
      parentId: `${U}:g:C`,
      kind: "item",
      code: "3",
      description: "Thrust block beton",
      unit: "unit",
      volume: "8",
      unitPrice: "2.500.000",
    };
    const ev = run({}, { added: [added] });
    const l = ev.lines.get(added.id)!;
    expect(l.isNew).toBe(true);
    expect(l.realized).toBe(0n);
    expect(ev.workNew).toBe(ev.workBase + rp("20000000"));
    // Kelompok C = jumlah anak saja.
    expect(ev.groupNew.get(`${U}:g:C`)).toBe(
      rp("450000000") + rp("15000000") + rp("20000000"),
    );
    const sum = [...ev.lines.values()].reduce(
      (s, x) => s + (x.weightNew ?? 0),
      0,
    );
    expect(sum).toBeCloseTo(100, 9);
    expect(ev.paths.get(added.id)).toBe("C.3");
  });

  it("bobot baru = nilai item baru / nilai pekerjaan baru; selisih dalam poin", () => {
    const ev = run({ [id("C.1")]: { add: "200" } });
    const l = ev.lines.get(id("C.1"))!;
    const workNew = 832_000_000 + 90_000_000;
    expect(l.weightNew).toBeCloseTo((540_000_000 / workNew) * 100, 9);
    expect(l.weightDelta).toBeCloseTo(
      (540_000_000 / workNew) * 100 - (450_000_000 / 832_000_000) * 100,
      9,
    );
    // Item lain ikut turun bobotnya walau nilainya tetap.
    expect(ev.lines.get(id("A.1"))!.weightDelta!).toBeLessThan(0);
  });

  it("nilai kontrak memakai dasar yang sama (termasuk PPN) sebelum dan sesudah", () => {
    const ev = run({ [id("C.1")]: { add: "200" } });
    // 832.000.000 × 1,11 = 923.520.000; 922.000.000 × 1,11 = 1.023.420.000.
    const scale = 10n ** 14n;
    expect(ev.totalBase).toBe(923_520_000n * scale);
    expect(ev.totalNew).toBe(1_023_420_000n * scale);
    expect(formatPercent(ev.deltaPct)).toBe("10,82");
    expect(ev.affected).toBe(1);
  });

  it("total nilai nol tidak menghasilkan NaN atau Infinity", () => {
    const rows: RabRow[] = [
      {
        id: "g",
        parentId: null,
        kind: "kelompok",
        code: "A",
        description: "A",
        unit: "",
        volume: "",
        unitPrice: "",
      },
      {
        id: "x",
        parentId: "g",
        kind: "item",
        code: "1",
        description: "X",
        unit: "m",
        volume: "0",
        unitPrice: "1.000",
      },
    ];
    const contract: RabContract = { ...u08.contract };
    const ev = evaluateChange({
      kind: "addendum",
      baseRows: rows,
      contract,
      edits: {},
      added: [],
      realized: new Map(),
      durationBase: 10,
      durationText: "",
    });
    const l = ev.lines.get("x")!;
    expect(l.weightBase).toBeNull();
    expect(l.weightNew).toBeNull();
    expect(l.progressBase).toBeNull();
    expect(ev.deltaPct).toBeNull();
    expect(formatPercent(ev.deltaPct)).toBe("\u2014");
    expect(formatPoints(Number.NaN)).toBe("\u2014");
  });

  it("revisi jadwal tidak boleh mengubah volume atau harga", () => {
    const ev = run({ [id("C.1")]: { add: "1" } }, { kind: "jadwal" });
    expect(ev.errorCount).toBe(1);
    const same = run({}, { kind: "jadwal" });
    expect(same.affected).toBe(0);
    expect(same.workNew).toBe(same.workBase);
  });

  it("durasi baru harus bilangan bulat > 0", () => {
    expect(run({}, { durationText: "98" }).durationNew).toBe(98);
    const bad = run({}, { durationText: "9,5" });
    expect(bad.durationNew).toBeNull();
    expect(bad.errorCount).toBe(1);
  });
});

describe("Keberlakuan versi dan aktivasi", () => {
  const seeds = seedChanges(U);
  const rev = seeds.find((c) => c.kind === "jadwal")!;
  const add1 = seeds.find((c) => c.number.startsWith("01/ADD"))!;
  const add2 = seeds.find((c) => c.number.startsWith("02/ADD"))!;

  it("tanggal berlaku mendatang = terjadwal; versi lama tetap riwayat", () => {
    const activated: ContractChange = {
      ...add1,
      activatedAt: "2026-12-22T09:00:00Z",
    };
    const all = [rev, activated];
    expect(changePhase(rev, all, TODAY)).toBe("berlaku");
    expect(changePhase(activated, all, TODAY)).toBe("terjadwal");
    expect(changePhase(rev, all, "2027-01-04")).toBe("riwayat");
    const tl = versionTimeline(
      { label: "Kontrak awal • v1", effectiveDate: "2026-11-16" },
      all,
      TODAY,
    );
    expect(tl.map((v) => [v.label, v.phase, v.until])).toEqual([
      ["Kontrak awal • v1", "riwayat", "2026-11-29"],
      ["Revisi jadwal 1 • v2", "berlaku", "2027-01-03"],
      ["Addendum 1 • v3", "terjadwal", null],
    ]);
    expect(dayBefore("2027-01-01")).toBe("2026-12-31");
  });

  it("versi berlaku hari ini dipakai RAB/jadwal; versi mendatang belum mengganti", () => {
    const activated: ContractChange = {
      ...add1,
      activatedAt: "2026-12-22T09:00:00Z",
    };
    const eff = effectiveContract(u08, u08.rows, [rev, activated]);
    expect(eff.change?.id).toBe(rev.id);
    expect(eff.project.contract.version).toBe("Revisi jadwal 1 • v2");
    expect(eff.rows.find((r) => r.id === id("C.1"))!.volume).toBe("1.000");
  });

  it("addendum disahkan U08 (1.200 m) lolos seluruh syarat aktivasi", () => {
    const checks = activationState(u08, add1, seeds);
    expect(checks.filter((c) => !c.ok)).toEqual([]);
  });

  it("draf 450 m ditahan: konflik realisasi dan belum ada dokumen pengesahan", () => {
    const failed = activationState(u08, add2, seeds)
      .filter((c) => !c.ok)
      .map((c) => c.id);
    expect(failed).toEqual(expect.arrayContaining(["konflik", "dokumen"]));
  });

  it("usulan CCO tidak diaktivasi langsung", () => {
    const spam = findRabProject("spam-zona-timur")!;
    const cco = seedChanges("spam-zona-timur")[0]!;
    const checks = activationState(spam, cco, [cco]);
    expect(checks.find((c) => c.id === "jenis")?.ok).toBe(false);
    // Usulan menambah nilai: C.1 +240 m, C.4 +60 unit, item baru, harga E.1 naik.
    const ev = evaluate(cco);
    expect(ev.affected).toBe(4);
    expect(ev.deltaWork! > 0n).toBe(true);
  });

  it("tanggal sama dengan versi lain, dasar berbeda dan berlaku surut ditahan", () => {
    const ev = evaluate(add1);
    const base = {
      today: TODAY,
      baseAtEffective: add1.base.label,
      effectiveDates: [{ label: "Revisi jadwal 1 • v2", date: "2026-11-30" }],
      closedThrough: "2026-12-20",
      schedule: { ready: true, reasons: [] },
    };
    const ok = (c: ContractChange, ctx = base) =>
      Object.fromEntries(activationChecks(c, ev, ctx).map((x) => [x.id, x.ok]));
    expect(ok({ ...add1, effectiveDate: "2026-11-30" }).tanggal).toBe(false);
    expect(ok({ ...add1, effectiveDate: "2026-12-14" }).surut).toBe(false);
    expect(
      ok(add1, { ...base, baseAtEffective: "Addendum 9 • v9" }).dasar,
    ).toBe(false);
    expect(ok(add1).tanggal && ok(add1).surut && ok(add1).dasar).toBe(true);
  });
});

describe("isian dokumen perubahan untuk database (T09)", () => {
  const draft = seedChanges(U).find((c) => c.id === `${U}:add-01`)!;

  it("angka id-ID menjadi teks desimal bertitik dan kembali sama", () => {
    const edits = {
      a: { ...EMPTY_EDIT, add: "1.250,5", price: "168.000,25" },
      b: { ...EMPTY_EDIT, removed: true },
      c: { ...EMPTY_EDIT },
    };
    const r = toChangeData({ ...draft, edits, officialValue: "1.000" });
    if (!r.ok) throw new Error(r.message);
    expect(r.data.edits).toEqual({
      a: { add: "1250.5", price: "168000.25" },
      b: { removed: true },
    });
    expect(r.data).toMatchObject({ duration_days: 98, official_value: "1000" });
    // Isian kosong (c) tidak disimpan.
    expect(editsFromDb(r.data.edits)).toEqual({ a: edits.a, b: edits.b });
  });
  it("angka atau durasi tidak sah menahan penyimpanan", () => {
    const wrong = (patch: Partial<ContractChange>) =>
      toChangeData({ ...draft, ...patch }).ok;
    for (const add of ["-5", "abc", "1,1234567"])
      expect(wrong({ edits: { a: { ...EMPTY_EDIT, add } } })).toBe(false);
    expect(wrong({ durationDays: "1,5" })).toBe(false);
    expect(wrong({ durationDays: "0" })).toBe(false);
    expect(wrong({ officialValue: "-1" })).toBe(false);
    expect(wrong({ edits: {}, durationDays: "" })).toBe(true);
  });
  it("jadwal kosong = salinan dasar; persen tetap presisi", () => {
    expect(targetsFromDb(null)).toBeUndefined();
    const seed = targetsFromDb({
      a: { "3": "33.3333333333", "4": "66.6666666667" },
    });
    const r = toChangeData({ ...draft, scheduleSeed: seed });
    if (!r.ok) throw new Error(r.message);
    expect(r.data.targets).toEqual({
      a: { "3": "33.3333333333", "4": "66.6666666667" },
    });
  });
});

describe("syarat tanggal dan penghapusan dengan data tercatat", () => {
  const change = seedChanges(U).find((c) => c.id === `${U}:add-01`)!;
  const check = (effectiveDate: string, dates: string[] = []) => {
    const c = { ...change, effectiveDate };
    return activationChecks(c, evaluate(c), {
      today: TODAY,
      baseAtEffective: c.base.label,
      effectiveDates: dates.map((date) => ({ label: "Versi lain", date })),
      closedThrough: null,
      schedule: null,
    }).find((x) => x.id === "tanggal")?.ok;
  };
  it("harus sesudah versi lain dan di dalam masa pelaksanaan", () => {
    expect(check("2027-01-04", ["2026-11-30"])).toBe(true);
    expect(check("2027-01-04", ["2027-01-04"])).toBe(false);
    expect(check("2027-01-04", ["2027-02-01"])).toBe(false);
    expect(check(change.base.start)).toBe(false);
    expect(check("2030-01-01")).toBe(false);
  });
  it("volume harian sesudah minggu resmi menahan penghapusan", () => {
    const removed = { [id("C.2")]: { removed: true } };
    const none = { realized: new Map<string, bigint>() };
    expect(run(removed, none).conflicts).toHaveLength(0);
    const ev = run(removed, {
      ...none,
      recorded: new Map([[id("C.2"), vol("3")]]),
    });
    expect(ev.conflicts[0]?.conflict?.excess).toBe(vol("3"));
  });
});
