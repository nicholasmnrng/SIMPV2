import { describe, expect, it, vi } from "vitest";
import { documentFileName, issuedRevision } from "./build";
import { type Publication, valueHold } from "./context";

vi.mock("server-only", () => ({}));

describe("EX-02 • penahanan karena nilai kontrak", () => {
  it("menerima nilai yang sama dan selisih di bawah satu sen", () => {
    for (const d of ["0", "0.00000000", "0.0099", "-0.00499999"])
      expect(valueHold(d)).toBeNull();
  });
  it("menyebut selisih sebenarnya tanpa membulatkan", () => {
    expect(valueHold("0.01")).toContain("lebih besar Rp0,01");
    expect(valueHold("-1234567.899")).toContain("lebih kecil Rp1.234.567,89");
  });
  it("K5.9 • hanya ketentuan yang terpenuhi membebaskan selisih", () => {
    expect(valueHold("-388.5")).toContain("belum memiliki dasar pembulatan");
    expect(valueHold("-388.5", { applied: true, rounded: "1" })).toBeNull();
    expect(
      valueHold("-388.5", { applied: false, rounded: "55500400" }),
    ).toContain("menghasilkan Rp55.500.400,00, bukan nilai resmi");
  });
  it("menahan bila nilai belum lengkap", () => {
    expect(valueHold(null)).toContain("belum lengkap");
  });
});

describe("revisi lembar minggu", () => {
  const issue = (patch: Partial<Publication>): Publication => ({
    id: "a",
    kind: "mingguan",
    period: "1",
    revisionNo: 1,
    sourceId: "sah-1",
    fileName: "",
    issuedAt: "",
    issuedBy: "",
    reason: null,
    ...patch,
  });
  it("mengikuti terbitan terakhir dari pengesahan yang dipakai", () => {
    const list = [
      issue({}),
      issue({ revisionNo: 2 }),
      issue({ revisionNo: 3, sourceId: "sah-lama" }),
      issue({ revisionNo: 4, period: "5" }),
      issue({ revisionNo: 5, kind: "bulanan" }),
    ];
    expect(issuedRevision(list, 1, "sah-1")).toBe(2);
    expect(issuedRevision(list, 2, "sah-1")).toBeNull();
    expect(issuedRevision(list, 1, "sah-baru")).toBeNull();
  });
  it("nama berkas tetap", () => {
    expect(documentFileName("P 1", "mingguan", "5", 2)).toBe(
      "P-1_Mingguan_M05_R2",
    );
    expect(documentFileName("P1", "harian", "2026-07-16", null)).toBe(
      "P1_Harian_2026-07-16_Pratinjau",
    );
  });
});
