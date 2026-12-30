import { describe, expect, it } from "vitest";
import type { RabRow } from "@/features/rab/types";
import { buildCalendar } from "@/features/schedule/calendar";
import {
  checkRow,
  type EntryRow,
  initialRow,
  type MeasuredItem,
  physical,
  signedVolume,
  toPayload,
  volumeText,
} from "./entry";
import {
  contractMonth,
  contractMonthOf,
  isRequiredDay,
  monthsOfWeek,
} from "./periods";
import { addVolumes, officialByWeek, projectPercent } from "./progress";

const v = (n: number) => BigInt(Math.round(n * 1e6));
const item = (patch: Partial<MeasuredItem> = {}): MeasuredItem => ({
  id: "pipa",
  code: "1",
  description: "Pemasangan pipa",
  unit: "m",
  contract: v(1000),
  previous: 0n,
  others: 0n,
  daily: v(400),
  dailyByMonth: {},
  ...patch,
});
const row = (patch: Partial<EntryRow> = {}): EntryRow => ({
  measured: "390",
  reason: "Ukur bersama",
  allocations: {},
  ...patch,
});

describe("periode K2 dan bulan kontrak", () => {
  it("bulan dari tanggal kontrak sampai sehari sebelum tanggal sama", () => {
    expect(contractMonthOf("2026-07-16", "2026-08-15")).toBe(1);
    expect(contractMonthOf("2026-07-16", "2026-08-16")).toBe(2);
    expect(contractMonth("2026-07-16", "2026-12-12", 5)).toEqual({
      start: "2026-11-16",
      end: "2026-12-12",
    });
  });
  it("bulan pendek dibatasi akhir bulan tanpa menggeser bulan berikutnya", () => {
    expect(contractMonth("2027-01-31", "2027-12-31", 1)).toEqual({
      start: "2027-01-31",
      end: "2027-02-27",
    });
    expect(contractMonth("2027-01-31", "2027-12-31", 2)).toEqual({
      start: "2027-02-28",
      end: "2027-03-30",
    });
    expect(contractMonthOf("2027-01-31", "2027-03-31")).toBe(3);
  });
  it("minggu parsial di awal dan akhir, minggu lintas bulan", () => {
    const built = buildCalendar({ start: "2026-07-16", end: "2026-12-12" });
    if (!built.ok) throw new Error("kalender");
    const { weeks } = built.calendar;
    expect(weeks[0]).toMatchObject({ start: "2026-07-16", end: "2026-07-19" });
    expect(weeks.at(-1)?.end).toBe("2026-12-12");
    expect(monthsOfWeek(built.calendar, weeks[0]!)).toEqual([1]);
    const crossing = weeks.find((w) => w.start === "2026-08-10")!;
    expect(monthsOfWeek(built.calendar, crossing)).toEqual([1, 2]);
  });
  it("Senin–Sabtu wajib, Minggu opsional", () => {
    expect(isRequiredDay("2026-12-26")).toBe(true);
    expect(isRequiredDay("2026-12-27")).toBe(false);
    expect(isRequiredDay("2026-12-28")).toBe(true);
  });
});

describe("isian hasil ukur", () => {
  it("diawali jumlah harian; tanpa harian kosong, bukan nol", () => {
    expect(initialRow(v(1250.5), undefined, false).measured).toBe("1250,5");
    expect(initialRow(0n, undefined, false).measured).toBe("");
  });
  it("hasil ukur beralasan dipertahankan saat harian draf berubah", () => {
    const stored = {
      daily: v(400),
      measured: v(390),
      reason: "Ukur bersama",
      allocations: {},
    };
    expect(initialRow(v(395), stored, true).measured).toBe("390");
    // Revisi atas versi yang disahkan dimulai lagi dari rekap harian baru.
    expect(initialRow(v(395), stored, false).measured).toBe("395");
    expect(initialRow(v(400), stored, false).measured).toBe("390");
    expect(
      initialRow(v(395), { ...stored, measured: v(400), reason: "" }, true)
        .measured,
    ).toBe("395");
  });
  it("selisih −10 perlu alasan; nol sah; kosong belum diukur", () => {
    const c = checkRow(item(), row({ reason: "" }), [1]);
    expect(c.difference).toBe(v(-10));
    expect(signedVolume(c.difference!)).toMatch(/^[-−]10$/);
    expect(c.errors.reason).toBeDefined();
    expect(checkRow(item(), row(), [1]).errors).toEqual({});
    expect(checkRow(item(), row({ measured: "0" }), [1])).toMatchObject({
      measured: 0n,
      errors: {},
    });
    const empty = checkRow(item(), row({ measured: "", reason: "" }), [1]);
    expect(empty.measured).toBeNull();
    expect(empty.errors.measured).toBe("Belum diukur.");
    expect(empty.invalid).toBe(false);
  });
  it("angka negatif dan teks tidak sah; kumulatif dibatasi kontrak", () => {
    for (const measured of ["-5", "abc", "1,1234567"])
      expect(checkRow(item(), row({ measured }), [1]).invalid).toBe(true);
    const nearly = item({ previous: v(600), others: v(600) });
    expect(
      checkRow(nearly, row({ measured: "400" }), [1]).errors.measured,
    ).toBeUndefined();
    expect(
      checkRow(nearly, row({ measured: "400,000001" }), [1]).errors.measured,
    ).toContain("melebihi sisa 400 m");
  });
  it("U07: 250 + 140 diterima, jumlah lain atau bagian kosong ditolak", () => {
    const split = (a: string, b: string) =>
      checkRow(item(), row({ allocations: { 1: a, 2: b } }), [1, 2]).errors
        .allocation;
    expect(split("250", "140")).toBeUndefined();
    expect(split("390", "0")).toBeUndefined();
    expect(split("250", "150")).toContain("harus tepat 390 m");
    expect(split("390", "")).toBeDefined();
  });
  it("data simpan tanpa float dan tanpa pekerjaan yang tidak diisi", () => {
    const idle = item({ id: "lain", daily: 0n });
    expect(
      toPayload(
        [item({ daily: 99_999_999_999_999_123_456n }), idle],
        {
          pipa: row({ allocations: { 1: "250", 2: "140" } }),
          lain: row({ measured: "", reason: "" }),
        },
        [1, 2],
      ),
    ).toEqual([
      {
        work_item_id: "pipa",
        daily: "99999999999999.123456",
        measured: "390.000000",
        reason: "Ukur bersama",
        allocations: [
          { month: 1, volume: "250.000000" },
          { month: 2, volume: "140.000000" },
        ],
      },
    ]);
    expect(volumeText(v(1250.5))).toBe("1.250,5");
  });
});

describe("progres resmi dan sementara", () => {
  const rab = (id: string, volume: string, unitPrice: string): RabRow =>
    ({ id, kind: "item", volume, unitPrice }) as RabRow;
  const rows = [rab("pipa", "1.000", "50.000")];
  // Nilai pekerjaan berskala volume × harga (6 + PRICE_DP desimal).
  const work = (scale: bigint) => 1000n * 1_000_000n * 50_000n * scale;
  const PRICE = 10n ** 2n;

  it("PG-02: 390 dari 1.000 m = 39%; volume kontrak nol = tidak dihitung", () => {
    expect(physical(v(390), v(1000))).toBe(39);
    expect(physical(v(5), 0n)).toBeNull();
  });
  it("U06: resmi 39%, sementara 42%", () => {
    const official = new Map([["pipa", v(390)]]);
    const w = work(PRICE);
    expect(projectPercent(rows, w, official)).toBe(39);
    expect(
      projectPercent(rows, w, addVolumes(official, new Map([["pipa", v(30)]]))),
    ).toBe(42);
    expect(projectPercent(rows, 0n, official)).toBeNull();
  });
  it("PG-04: kumulatif berhenti di pengesahan terakhir yang berurutan", () => {
    const weeks = new Map([
      [1, new Map([["pipa", v(390)]])],
      [2, new Map<string, bigint>()],
      [4, new Map([["pipa", v(100)]])],
    ]);
    expect(officialByWeek(rows, work(PRICE), weeks, 5)).toEqual([
      39,
      39,
      null,
      null,
      null,
    ]);
    expect(officialByWeek(rows, work(PRICE), new Map(), 2)).toEqual([
      null,
      null,
    ]);
  });
});
