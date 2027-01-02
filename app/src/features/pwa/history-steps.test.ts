import { describe, expect, it } from "vitest";
import { stepsBetween } from "./history-steps";

describe("langkah riwayat peramban", () => {
  it("mundur, maju dan lompat beberapa entri", () => {
    expect(stepsBetween(3, 2)).toBe(-1);
    expect(stepsBetween(2, 3)).toBe(1);
    expect(stepsBetween(5, 2)).toBe(-3);
  });

  it("tanpa indeks dianggap tombol Kembali", () => {
    expect(stepsBetween(null, 2)).toBe(-1);
    expect(stepsBetween(2, null)).toBe(-1);
    expect(stepsBetween(2, 2)).toBe(-1);
  });
});
