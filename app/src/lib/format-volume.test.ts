import { describe, expect, it } from "vitest";
import { formatVolume } from "./format-volume";

describe("formatVolume (id-ID)", () => {
  it("memformat nol tanpa desimal", () => {
    expect(formatVolume(0)).toBe("0");
    expect(formatVolume(-0)).toBe("0");
    expect(formatVolume(-0.0001)).toBe("0");
  });

  it("memakai koma untuk pecahan", () => {
    expect(formatVolume(0.5)).toBe("0,5");
    expect(formatVolume(12.25)).toBe("12,25");
    expect(formatVolume(1.2345)).toBe("1,235");
  });

  it("memakai titik untuk ribuan", () => {
    expect(formatVolume(1234)).toBe("1.234");
    expect(formatVolume(1234567.891)).toBe("1.234.567,891");
  });

  it("menangani nilai negatif", () => {
    expect(formatVolume(-3.5)).toBe("-3,5");
  });

  it("menolak nilai tak terhingga", () => {
    expect(() => formatVolume(Number.NaN)).toThrow(RangeError);
    expect(() => formatVolume(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});
