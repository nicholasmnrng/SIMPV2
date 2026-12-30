import { describe, expect, it } from "vitest";
import { buildXlsx, type TestCell } from "@/shared/xlsx/build-xlsx";
import { readXlsx } from "@/shared/xlsx/read-xlsx";
import type { RabRow } from "../types";
import { analyzeChangeWorkbook } from "./change-format";

const row = (
  id: string,
  parentId: string | null,
  code: string,
  item?: [unit: string, volume: string, price: string],
): RabRow => ({
  id,
  parentId,
  kind: item ? "item" : "kelompok",
  code,
  description: item ? `Pekerjaan ${id}` : `KELOMPOK ${code}`,
  unit: item?.[0] ?? "",
  volume: item?.[1] ?? "",
  unitPrice: item?.[2] ?? "",
});
const BASE = [
  row("g1", null, "I"),
  row("pipa", "g1", "1", ["m", "1.000", "50.000"]),
  row("gali", "g1", "2", ["m3", "250,5", "82.504,02"]),
];
const HEAD = [
  "NO",
  "URAIAN PEKERJAAN",
  "SAT",
  "VOLUME",
  "TAMBAH",
  "KURANG",
  "VOLUME AKHIR",
  "HARGA SATUAN",
  "HARGA SATUAN BARU",
];

function analyze(lines: (TestCell | null)[][], head: string[] = HEAD) {
  const cells: Record<string, TestCell> = {};
  const put = (r: number, values: (TestCell | null)[]) =>
    values.forEach((v, i) => {
      if (v !== null) cells[`${String.fromCharCode(66 + i)}${r}`] = v;
    });
  put(3, head);
  lines.forEach((l, i) => put(5 + i, l));
  return analyzeChangeWorkbook(
    readXlsx(buildXlsx([{ name: "CCO", cells }])),
    "cco.xlsx",
    BASE,
    () => "baru",
  );
}
const GROUP = ["I", "KELOMPOK I"];
const PIPE = (...rest: (TestCell | null)[]) => [
  1,
  "Pekerjaan pipa",
  "M",
  ...rest,
];

describe("impor tabel perubahan pekerjaan (CC-03)", () => {
  it("tambah, kurang, harga baru dan pekerjaan baru", () => {
    const r = analyze([
      GROUP,
      PIPE(1000, 200, null, 1200, 50000, null),
      [2, "Pekerjaan gali", "m3", 250.5, null, 50.25, 200.25, 82504.02, 90000],
      [3, "Sambungan rumah", "bh", null, 60, null, 60, null, 750000],
      [null, "JUMLAH"],
    ]);
    expect(r?.issues).toEqual([]);
    expect(r?.edits).toEqual({
      pipa: { add: "200", reduce: "", price: "", removed: false },
      gali: { add: "", reduce: "50,25", price: "90000", removed: false },
    });
    expect(r?.added).toEqual([
      {
        id: "baru",
        parentId: "g1",
        kind: "item",
        code: "3",
        description: "Sambungan rumah",
        unit: "bh",
        volume: "60",
        unitPrice: "750000",
      },
    ]);
  });
  it("nol dan kosong berarti tidak berubah", () => {
    const r = analyze([GROUP, PIPE(1000, 0, 0, 1000, 50000, 50000)]);
    expect(r).toMatchObject({ errorCount: 0, edits: {}, added: [] });
    expect(r?.issues[0]?.problem).toContain("Tidak ada perubahan");
  });
  it("setiap ketidakcocokan menunjuk sel", () => {
    const problem = (line: (TestCell | null)[]) => {
      const r = analyze([GROUP, line]);
      expect(r?.errorCount).toBe(1);
      return [r?.issues[0]?.cell, r?.issues[0]?.problem];
    };
    expect(problem(PIPE(900, 200, null, 1100, 50000, null))).toEqual([
      "E6",
      "Volume lama berbeda dengan kontrak dasar (1.000 m)",
    ]);
    expect(problem(PIPE(1000, 200, null, 1300, 50000, null))[0]).toBe("H6");
    expect(problem(PIPE(1000, null, 1001, null, 50000, null))[0]).toBe("G6");
    expect(problem(PIPE(1000, -5, null, null, 50000, null))).toEqual([
      "F6",
      "Volume tambah negatif",
    ]);
    expect(problem(PIPE(1000, "dua", null, null, null, null))[0]).toBe("F6");
    expect(problem(PIPE(1000, 1, null, null, 60000, null))[0]).toBe("I6");
    expect(problem([1, "Pekerjaan pipa", "bh", 1000, 1])[0]).toBe("D6");
    expect(problem([9, "Baru", "bh", 5, 1, null, null, 100])[0]).toBe("E6");
    expect(problem([9, "Baru", "bh", null, 1])[1]).toContain("belum lengkap");
  });
  it("kelompok yang tidak ada di kontrak dan kode ganda ditolak", () => {
    expect(
      analyze([
        ["V", "KELOMPOK V"],
        [1, "Baru", "bh", null, 1, null, 1, 100],
      ])?.issues[0]?.problem,
    ).toContain("Kelompok pekerjaan tidak ada");
    expect(
      analyze([GROUP, PIPE(1000, 1), PIPE(1000, 2)])?.issues[0]?.problem,
    ).toContain("Kode ganda");
  });
  it("sheet tanpa kolom TAMBAH dan KURANG bukan tabel perubahan", () => {
    expect(analyze([GROUP], HEAD.slice(0, 4))).toBeNull();
  });
});
