import { describe, expect, it } from "vitest";
import { roundingText, rupiah } from "./rounding";

describe("K5.9 • teks pembulatan", () => {
  it("menulis nilai database, termasuk selisih negatif", () => {
    expect(rupiah("55500388.50000000000000")).toBe("Rp55.500.388,50");
    expect(rupiah("-388.50000000")).toBe("\u2212Rp388,50");
    expect(rupiah("0.00")).toBe("Rp0,00");
    expect(rupiah(null)).toBe("—");
  });
  it("menyebut cara dan kelipatan", () => {
    expect(roundingText({ method: "turun", unit: 1000 })).toBe(
      "Dibulatkan ke bawah ke kelipatan Rp1.000",
    );
  });
});
