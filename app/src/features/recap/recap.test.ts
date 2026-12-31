import { describe, expect, it } from "vitest";
import {
  projectProgress,
  type VersionBasis,
} from "@/features/measurement/official";
import type { RabRow } from "@/features/rab/types";
import { buildCalendar } from "@/features/schedule/calendar";
import { targetsToEntries } from "@/features/schedule/targets";
import {
  activeUntil,
  type Approval,
  buildRecap,
  monthScope,
  sameSources,
  splitMonth,
  sumParts,
  targetAt,
  type VolumePart,
  volumesByWeek,
  weekSources,
} from "./recap";

const v = (n: number) => BigInt(Math.round(n * 1e6));
const rab = (id: string, volume: string, unitPrice: string): RabRow => ({
  id,
  parentId: null,
  kind: "item",
  code: id === "pipa" ? "1" : "2",
  description: id,
  unit: "m",
  volume,
  unitPrice,
});
const entries = targetsToEntries([
  { work_item_id: "pipa", week: 1, proportion: "50" },
  { work_item_id: "pipa", week: 5, proportion: "50" },
  { work_item_id: "uji", week: 3, proportion: "100" },
]);
const basisOf = (no: number, pipe: string): VersionBasis => ({
  version: { id: `v${no}`, label: `Versi ${no}`, versionNo: no },
  rows: [rab("pipa", pipe, "50.000"), rab("uji", "500", "100.000")],
  entries,
});
const awal = basisOf(1, "1000");

// Rabu 25 Nov 2026: bulan 1 berakhir Kamis 24 Des, di tengah minggu 5.
const built = buildCalendar({ start: "2026-11-25", end: "2027-03-24" });
if (!built.ok) throw new Error("kalender");
const { weeks } = built.calendar;

const approval = (
  week: number,
  versionNo: number,
  approvedAt: string,
  active = true,
): Approval => ({
  id: `m${week}v${versionNo}`,
  week,
  versionNo,
  approvedAt: `2026-12-31T${approvedAt}+00:00`,
  approvedBy: null,
  contractVersionId: "v1",
  active,
});
const part = (
  approvalId: string,
  item: string,
  month: number,
  volume: number,
): VolumePart => ({ approval: approvalId, item, month, volume: v(volume) });

const five = [1, 2, 3, 4, 5].map((w) => approval(w, 1, `0${w}:00:00`));
const parts = [
  part("m1v1", "pipa", 1, 100),
  part("m2v1", "uji", 1, 50),
  part("m4v1", "pipa", 1, 60),
  // BUSINESS_RULES: 390 m di batas bulan dibagi 250 + 140.
  part("m5v1", "pipa", 1, 250),
  part("m5v1", "pipa", 2, 140),
];

describe("periode bulan (PG-07)", () => {
  const version = (no: number, effective: string, end: string) => ({
    id: `v${no}`,
    versionNo: no,
    label: `Versi ${no}`,
    effectiveDate: effective,
    changeId: null,
    startDate: "2027-01-31",
    endDate: end,
  });
  const versions = [version(1, "2027-01-31", "2027-05-15")];
  const range = (no: number, list = versions, today = "2027-12-31") => {
    const s = monthScope(list, no, today);
    return s && [s.start, s.end, s.version.versionNo];
  };

  it("bulan pendek, akhir kontrak dan di luar masa pelaksanaan", () => {
    expect(range(1)).toEqual(["2027-01-31", "2027-02-27", 1]);
    expect(range(2)).toEqual(["2027-02-28", "2027-03-30", 1]);
    expect(range(3)).toEqual(["2027-03-31", "2027-04-29", 1]);
    expect(range(4)).toEqual(["2027-04-30", "2027-05-15", 1]);
    expect(range(5)).toBeNull();
    expect(range(0)).toBeNull();
  });

  it("kontrak penutup berlaku pada akhir bulan; perpanjangan membuka bulan baru", () => {
    const more = [...versions, version(2, "2027-03-30", "2027-07-15")];
    expect(range(1, more)?.[2]).toBe(1);
    expect(range(2, more)).toEqual(["2027-02-28", "2027-03-30", 2]);
    // Bulan berjalan memakai kontrak hari ini, bukan yang akan datang.
    expect(range(2, more, "2027-03-29")?.[2]).toBe(1);
    expect(range(5, more)?.[1]).toBe("2027-06-29");
  });
});

describe("volume dan progres", () => {
  it("bagian lintas bulan dihitung sekali; jumlah bulan = jumlah minggu", () => {
    const one = splitMonth(parts, 1);
    const two = splitMonth(parts, 2);
    expect(one.during.get("pipa")).toBe(v(410));
    expect(one.before.size).toBe(0);
    expect(two.during.get("pipa")).toBe(v(140));
    expect(two.before).toEqual(one.during);
    const all = buildRecap(awal, two.before, two.during);
    expect(all.rows[0]?.cumulative).toBe(sumParts(parts).get("pipa"));
  });

  it("progres bulan dari volume kumulatif, bukan rata-rata mingguan", () => {
    // Nilai 100 juta: pipa 50% + uji 50%.
    const r = buildRecap(awal, new Map(), splitMonth(parts, 1).during);
    expect(r.cumulative).toBeCloseTo(20.5 + 5, 10);
    expect(r.rows[0]).toMatchObject({ physical: 41, weight: 50 });
    const next = buildRecap(
      awal,
      splitMonth(parts, 2).before,
      splitMonth(parts, 2).during,
    );
    expect(next.before).toBe(r.cumulative);
    expect(next.during).toBeCloseTo(7, 10);
    expect(next.cumulative).toBeCloseTo(32.5, 10);
  });

  it("minggu resmi terakhir sama dengan dashboard: progres, target, deviasi", () => {
    const byWeek = volumesByWeek(five, parts);
    const { progress } = projectProgress({
      official: awal,
      current: awal,
      weekEnds: weeks.map((w) => w.end),
      approved: byWeek,
      dailyAfter: null,
    });
    const recap = buildRecap(
      awal,
      sumParts(parts.filter((p) => p.approval !== "m5v1")),
      byWeek.get(5) ?? new Map(),
    );
    expect(recap.cumulative).toBe(progress.official);
    expect(targetAt(awal, weeks, byWeek, weeks[4]?.end ?? "")).toEqual({
      target: progress.target,
      deviation: progress.deviation,
    });
  });

  it("target tidak diperkirakan bila bulan berakhir di tengah minggu", () => {
    expect(targetAt(awal, weeks, new Map(), "2026-12-24")).toBeNull();
    expect(targetAt(awal, weeks, new Map(), "2026-12-27")).toEqual({
      target: 100,
      deviation: null,
    });
  });

  it("kontrak berubah: volume tetap, persentase memakai kontrak penutup", () => {
    const { before, during } = splitMonth(parts, 2);
    const old = buildRecap(awal, before, during);
    const now = buildRecap(basisOf(2, "2000"), before, during);
    expect(now.rows[0]?.cumulative).toBe(old.rows[0]?.cumulative);
    expect(now.rows[0]?.physical).toBe(27.5);
    expect(now.cumulative).toBeCloseTo((27.5 + 5) / 1.5, 10);
    // s.d. bulan lalu dan bulan ini memakai dasar yang sama.
    expect((now.before ?? 0) + (now.during ?? 0)).toBeCloseTo(
      now.cumulative ?? 0,
      10,
    );
  });

  it("pekerjaan di luar kontrak ditandai; kontrak nol tanpa pembagian", () => {
    const r = buildRecap(
      { rows: [rab("pipa", "0", "50.000")] },
      new Map(),
      new Map([
        ["pipa", v(1)],
        ["lama", v(2)],
      ]),
    );
    expect(r.outside).toBe(1);
    expect(r.rows[0]?.physical).toBeNull();
    expect(r.cumulative).toBeNull();
  });
});

describe("sumber dan koreksi (MG-04)", () => {
  const fixed = approval(2, 2, "09:00:00.5");
  const history = [
    ...five.map((a) => (a.week === 2 ? { ...a, active: false } : a)),
    fixed,
  ];
  const ids = (list: readonly Approval[]) => list.map((a) => a.id);

  it("rekap minggu lama tetap; pengesahan berikutnya memakai koreksi", () => {
    const five1 = history.find((a) => a.id === "m5v1");
    if (!five1) throw new Error("minggu 5");
    expect(ids(weekSources(history, five1))).toEqual([
      "m1v1",
      "m2v1",
      "m3v1",
      "m4v1",
      "m5v1",
    ]);
    const again = approval(5, 2, "09:00:00.51");
    expect(ids(weekSources([...history, again], again))).toEqual([
      "m1v1",
      "m2v2",
      "m3v1",
      "m4v1",
      "m5v2",
    ]);
  });

  it("bulan memakai versi aktif saja, termasuk minggu yang melintasi akhirnya", () => {
    const month = ids(activeUntil(history, weeks, "2026-12-24"));
    expect(month).toEqual(["m1v1", "m3v1", "m4v1", "m5v1", "m2v2"]);
    expect(ids(activeUntil(history, weeks, "2026-12-20"))).not.toContain(
      "m5v1",
    );
    expect(sameSources(ids(five), month)).toBe(false);
    expect(sameSources([...month].reverse(), month)).toBe(true);
    // Versi lama dan koreksinya tidak terhitung dua kali.
    const corrected = [...parts, part("m2v2", "uji", 1, 70)];
    const used = corrected.filter((p) => month.includes(p.approval));
    expect(splitMonth(used, 1).during.get("uji")).toBe(v(70));
  });
});
