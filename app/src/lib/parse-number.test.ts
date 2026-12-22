import { describe, expect, it } from "vitest";
import { decimalPlaces, parseIdNumber } from "./parse-number";

describe("parseIdNumber", () => {
  it("membaca koma desimal dan titik ribuan", () => {
    expect(parseIdNumber("1.250,50")).toBe(1250.5);
    expect(parseIdNumber("12,5")).toBe(12.5);
    expect(parseIdNumber("1.250")).toBe(1250);
    expect(parseIdNumber("0")).toBe(0);
    expect(parseIdNumber(" 7 ")).toBe(7);
    expect(parseIdNumber("2.5")).toBe(2.5);
  });
  it("kosong null, tidak sah NaN", () => {
    expect(parseIdNumber("")).toBeNull();
    expect(parseIdNumber("12a")).toBeNaN();
    expect(parseIdNumber("1,2,3")).toBeNaN();
  });
  it("menghitung desimal", () => {
    expect(decimalPlaces(12.25)).toBe(2);
    expect(decimalPlaces(3)).toBe(0);
  });
});
