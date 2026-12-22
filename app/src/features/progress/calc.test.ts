import { describe, expect, it } from "vitest";
import {
  addDays,
  deviation,
  itemWeights,
  linearScheduleFraction,
  physicalPercent,
  projectProgress,
  weekPositionAtEndOf,
  weekRange,
} from "./calc";

describe("perhitungan progres", () => {
  it("bobot dari nilai item berjumlah 100", () => {
    const w = itemWeights([
      { code: "A", volume: 1000, unitPrice: 600 },
      { code: "B", volume: 200, unitPrice: 2000 },
    ]);
    expect(w[0]).toBeCloseTo(60);
    expect(w[1]).toBeCloseTo(40);
  });

  it("fisik 390 dari 1.000 m adalah 39% dan pembagi nol menghasilkan null", () => {
    expect(physicalPercent(390, 1000)).toBe(39);
    expect(physicalPercent(5, 0)).toBeNull();
  });

  it("progres proyek dan deviasi sesuai contoh PRD", () => {
    expect(projectProgress([60, 40], [50, 30])).toBeCloseTo(42);
    expect(deviation(42, 45)).toBe(-3);
    expect(projectProgress([60, 40], [50, null])).toBeCloseTo(30);
  });

  it("jadwal merata dibatasi 0 sampai 1", () => {
    expect(linearScheduleFraction(3, 6, 0)).toBe(0);
    expect(linearScheduleFraction(3, 6, 4)).toBeCloseTo(0.5);
    expect(linearScheduleFraction(3, 6, 10)).toBe(1);
  });

  it("posisi dan rentang minggu konsisten", () => {
    expect(weekPositionAtEndOf("2026-07-06", "2026-07-12")).toBe(1);
    expect(weekRange("2026-07-06", 24)).toEqual({
      start: "2026-12-14",
      end: "2026-12-20",
    });
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});
