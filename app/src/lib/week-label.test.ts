import { describe, expect, it } from "vitest";
import { pendingWeeksLabel } from "./format";

describe("pendingWeeksLabel", () => {
  it("menyebut nomor minggu tanpa kode", () => {
    expect(pendingWeeksLabel(["M-24"])).toBe("Minggu 24");
    expect(pendingWeeksLabel(["M-01", "M-02"])).toBe("Minggu 1 dan 2");
    expect(pendingWeeksLabel(["M-01", "M-02", "M-03"])).toBe(
      "Minggu 1, 2 dan 3",
    );
  });
});
