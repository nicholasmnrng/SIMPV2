import { describe, expect, it } from "vitest";
import {
  formatDateLong,
  formatDateRange,
  formatPercent,
  formatPoints,
  formatQuantity,
  formatSignedQuantity,
} from "./format";

describe("format id-ID", () => {
  it("persen dan poin", () => {
    expect(formatPercent(61.236)).toBe("61,24%");
    expect(formatPoints(-3.054)).toBe("\u22123,05\u00a0poin");
    expect(formatPoints(1.2)).toBe("+1,20\u00a0poin");
    expect(formatPoints(-0.001)).toBe("0,00\u00a0poin");
  });

  it("volume dengan satuan", () => {
    expect(formatQuantity(1250.5, "m³")).toBe("1.250,5\u00a0m³");
    expect(formatSignedQuantity(-25, "m")).toBe("\u221225\u00a0m");
  });

  it("tanggal", () => {
    expect(formatDateLong("2026-07-16")).toBe("16 Juli 2026");
    expect(formatDateRange("2026-12-14", "2026-12-20")).toBe(
      "14\u201320 Desember 2026",
    );
    expect(formatDateRange("2026-12-28", "2027-01-03")).toBe(
      "28 Desember 2026 \u2013 3 Januari 2027",
    );
  });
});
