import { describe, expect, it } from "vitest";
import { buildXlsx } from "@/shared/xlsx/build-xlsx";
import { readXlsx, XlsxError } from "@/shared/xlsx/read-xlsx";
import { computeRab } from "../calc";
import { parseDecimal, VALUE_DP } from "../decimal";
import type { RabContract } from "../types";
import {
  classifyCode,
  excelTotalDifference,
  isNumberingRow,
  numericCell,
  plainNumber,
  plainToScaled,
  roundPlain,
} from "./cells";
import {
  officeWorkbook,
  SAMPLE_GROUP_COUNT,
  SAMPLE_ITEM_COUNT,
  SAMPLE_ROWS,
  SAMPLE_WORK_VALUE,
  samplePaths,
  withRow,
} from "./fixtures";
import { analyzeWorkbook } from "./office-format";

const CONTRACT: RabContract = {
  status: "draf",
  version: "Kontrak awal",
  number: "",
  taxLabel: "PPN",
  taxRatePct: "11",
  officialValue: null,
};

function analyze(buf: Buffer, sheet?: string) {
  return analyzeWorkbook(readXlsx(buf), {
    fileName: "rab.xlsx",
    sha256: "0".repeat(64),
    sheet,
  });
}

const errors = (a: ReturnType<typeof analyze>) =>
  a.issues.filter((i) => i.level === "error");

describe("pembaca xlsx", () => {
  it("membaca teks bersama, angka, rumus tersimpan, boolean dan kesalahan", () => {
    const book = readXlsx(
      buildXlsx([
        {
          name: "Data & Uji",
          cells: {
            A1: "R&D <pipa>",
            B1: 1250.5,
            C1: { formula: "B1*2", value: 2501 },
            D1: { error: "#REF!" },
            A3: { raw: "22504.959999999999" },
          },
        },
      ]),
    );
    expect(book.sheetNames).toEqual(["Data & Uji"]);
    const s = book.sheet("Data & Uji");
    expect(s.rows.get(1)?.get("A")).toEqual({
      kind: "text",
      text: "R&D <pipa>",
    });
    expect(s.rows.get(1)?.get("B")).toEqual({ kind: "number", raw: "1250.5" });
    expect(s.rows.get(1)?.get("C")).toEqual({ kind: "number", raw: "2501" });
    expect(s.rows.get(1)?.get("D")).toEqual({ kind: "error", code: "#REF!" });
    expect(s.rows.get(3)?.get("A")).toEqual({
      kind: "number",
      raw: "22504.959999999999",
    });
    expect(s.rows.has(2)).toBe(false);
  });

  it("menolak berkas yang bukan xlsx", () => {
    expect(() => readXlsx(Buffer.from("bukan excel sama sekali"))).toThrow(
      XlsxError,
    );
  });
});

describe("nilai sel", () => {
  it("angka double Excel dibaca sebagai desimal terpendek", () => {
    expect(plainNumber(22504.959999999999)).toBe("22504.96");
    expect(plainNumber(622.12019829999997)).toBe("622.1201983");
    expect(plainNumber(1e-7)).toBe("0.0000001");
    expect(plainNumber(1e16)).toBeNull();
    expect(roundPlain("622.1201983", 6)).toBe("622.120198");
    expect(roundPlain("0.0000005", 6)).toBe("0.000001");
    expect(roundPlain("1.995", 2)).toBe("2");
  });

  it("volume: kosong, negatif, teks, kesalahan Excel dan pembulatan", () => {
    expect(numericCell(undefined, 6, "Volume")).toMatchObject({
      ok: false,
      problem: "Volume kosong",
    });
    expect(
      numericCell({ kind: "number", raw: "-4" }, 6, "Volume"),
    ).toMatchObject({ ok: false, problem: "Volume negatif" });
    expect(
      numericCell({ kind: "text", text: "abc" }, 6, "Volume"),
    ).toMatchObject({ ok: false, problem: "Volume bukan angka" });
    expect(numericCell({ kind: "text", text: "1.250,5" }, 6, "Volume")).toEqual(
      { ok: true, plain: "1250.5", roundedFrom: null },
    );
    expect(
      numericCell({ kind: "text", text: "0,1234567" }, 6, "Volume"),
    ).toMatchObject({ ok: false });
    expect(
      numericCell({ kind: "error", code: "#REF!" }, 6, "Volume"),
    ).toMatchObject({ ok: false, problem: "Sel berisi kesalahan Excel #REF!" });
    expect(
      numericCell({ kind: "number", raw: "622.12019829999997" }, 6, "Volume"),
    ).toEqual({
      ok: true,
      plain: "622.120198",
      roundedFrom: "622.1201983",
    });
    expect(numericCell({ kind: "number", raw: "0" }, 6, "Volume")).toEqual({
      ok: true,
      plain: "0",
      roundedFrom: null,
    });
  });

  it("kode: Romawi kelompok utama, huruf subkelompok, angka pekerjaan", () => {
    const top = { inGroup: false, lastLetter: null };
    expect(classifyCode("IV", top)).toBe("kelompok-1");
    expect(classifyCode("A", top)).toBe("kelompok-1");
    expect(classifyCode("A", { inGroup: true, lastLetter: null })).toBe(
      "kelompok-2",
    );
    // "I" sesudah "H" adalah huruf berikutnya, bukan Romawi.
    expect(classifyCode("I", { inGroup: true, lastLetter: "H" })).toBe(
      "kelompok-2",
    );
    expect(classifyCode("V", { inGroup: true, lastLetter: "B" })).toBe(
      "kelompok-1",
    );
    expect(classifyCode("12", top)).toBe("item");
    expect(classifyCode("1a", top)).toBe("item");
    expect(classifyCode("A-1", top)).toBe("tidak-dikenal");
    expect(isNumberingRow(["(1)", "(2)", "(3)", "(4)"])).toBe(true);
    expect(isNumberingRow(["1", "2", "3"])).toBe(true);
    expect(isNumberingRow(["1", "Papan nama", "Bh"])).toBe(false);
  });
});

describe("impor format kantor (U01)", () => {
  it("berkas valid dipetakan benar: kolom, hierarki, nilai dan target TS", () => {
    const a = analyze(officeWorkbook());
    expect(a.errorCount).toBe(0);
    expect(a.rabSheets).toEqual(["M1", "M2"]);
    expect(a.scheduleSheets).toEqual(["TS"]);
    const rab = a.rab;
    expect(rab?.sheet).toBe("M1");
    expect(rab?.headerRow).toBe(14);
    expect(rab?.columns).toEqual({
      code: "B",
      description: "D",
      unit: "G",
      volume: "H",
      unitPrice: "J",
    });
    const rows = rab?.rows ?? [];
    expect(rows).toHaveLength(SAMPLE_ROWS.length);
    expect(rab?.excelRows[0]).toBe(19);
    const byId = new Map(rows.map((r) => [r.id, r]));
    const path = (id: string): string => {
      const r = byId.get(id);
      if (!r) return "";
      return r.parentId ? `${path(r.parentId)}.${r.code}` : r.code;
    };
    expect(rows.map((r) => path(r.id))).toEqual(samplePaths());
    expect(rows[5]).toMatchObject({
      kind: "item",
      description: "Galian tanah pipa",
      unit: "M3",
      volume: "1250,5",
      unitPrice: "82504,02",
    });
    const totals = computeRab(rows, CONTRACT);
    expect(totals.itemCount).toBe(SAMPLE_ITEM_COUNT);
    expect(totals.groupCount).toBe(SAMPLE_GROUP_COUNT);
    const expected = parseDecimal(SAMPLE_WORK_VALUE, VALUE_DP);
    expect(expected.ok && totals.work === expected.scaled).toBe(true);
    expect(rab?.excelTotalCell).toBe("K34");
    expect(Number(rab?.excelTotal)).toBeCloseTo(421946730.01, 2);
    expect(a.schedule).toEqual({
      sheet: "TS",
      weeks: 8,
      items: SAMPLE_ITEM_COUNT,
    });
  });

  it("kode ganda menunjuk sel dan baris kembarnya", () => {
    const a = analyze(
      officeWorkbook({ rows: withRow(7, { code: 2 }), schedule: false }),
    );
    expect(errors(a)).toEqual([
      expect.objectContaining({
        cell: "B25",
        problem: "Kode ganda “2” di II.A, sama dengan baris 26",
      }),
      expect.objectContaining({
        sheet: "M1",
        cell: "B26",
        value: "2",
        problem: "Kode ganda “2” di II.A, sama dengan baris 25",
        hint: "Gunakan nomor urut yang belum dipakai di kelompok ini.",
      }),
    ]);
  });

  it("target 95% ditolak pada sel bobot TS", () => {
    const a = analyze(officeWorkbook({ schedule: { "II.A.2": 95 } }));
    expect(errors(a)).toEqual([
      expect.objectContaining({
        sheet: "TS",
        cell: "E22",
        problem: "Target pekerjaan II.A.2 baru 95% (harus 100%)",
      }),
    ]);
    const over = analyze(officeWorkbook({ schedule: { "I.1": 120 } }));
    expect(errors(over)[0]?.problem).toBe(
      "Target pekerjaan I.1 melebihi 100% (120%)",
    );
  });

  it("target tidak lengkap: pekerjaan RAB tanpa baris TS", () => {
    const book = officeWorkbook();
    const a = analyzeWorkbook(
      {
        ...readXlsx(book),
        sheetNames: ["TS", "M1"],
        sheet: (name) => {
          const s = readXlsx(book).sheet(name);
          if (name !== "TS") return s;
          const rows = new Map(s.rows);
          rows.delete(28); // III.1
          return { ...s, rows };
        },
      },
      { fileName: "x.xlsx", sha256: "0" },
    );
    expect(errors(a).map((e) => e.problem)).toEqual([
      "Target tidak lengkap: pekerjaan III.1 belum ada di TS",
    ]);
  });

  it("satuan kosong, angka negatif, teks, #REF!, kode kosong dan kelompok berangka", () => {
    let rows = withRow(1, { unit: undefined });
    rows = rows.map((r, i) =>
      i === 2
        ? { ...r, volume: -4 }
        : i === 5
          ? { ...r, price: "abc" }
          : i === 6
            ? { ...r, volume: { error: "#REF!" } }
            : i === 9
              ? { ...r, code: null }
              : i === 4
                ? { ...r, volume: 3 }
                : r,
    );
    const a = analyze(officeWorkbook({ rows, schedule: false }));
    const found = errors(a).map((e) => [e.cell, e.problem]);
    expect(found).toEqual(
      expect.arrayContaining([
        ["G20", "Isi satuan"],
        ["H21", "Volume negatif"],
        ["J24", "Harga satuan bukan angka"],
        ["H25", "Sel berisi kesalahan Excel #REF!"],
        ["B28", "Kode kosong"],
        ["H23", "Baris kelompok berisi angka"],
      ]),
    );
    expect(found).toHaveLength(6);
    const negative = errors(a).find((e) => e.cell === "H21");
    expect(negative?.value).toBe("-4");
    expect(negative?.hint).toBe("Volume kontrak tidak boleh negatif.");
  });

  it("volume berdesimal lebih dari 6 dibulatkan dengan peringatan", () => {
    const a = analyze(
      officeWorkbook({
        rows: withRow(5, { volume: 622.1201983 }),
        schedule: false,
      }),
    );
    expect(a.errorCount).toBe(0);
    expect(a.issues).toEqual([
      expect.objectContaining({
        level: "warning",
        cell: "H24",
        problem: "Dibulatkan ke 6 desimal menjadi 622,120198",
      }),
    ]);
    expect(a.rab?.rows[5]?.volume).toBe("622,120198");
  });

  it("berkas hanya TS ditolak dengan petunjuk file RAB pendamping", () => {
    const a = analyze(officeWorkbook({ rab: false }));
    expect(a.rab).toBeNull();
    expect(errors(a)).toEqual([
      expect.objectContaining({
        sheet: "TS",
        problem: "Berkas hanya memuat jadwal (TS) tanpa volume dan harga",
        hint: expect.stringContaining("file RAB pendamping"),
      }),
    ]);
  });

  it("berkas tanpa header kantor ditolak", () => {
    const a = analyze(
      buildXlsx([{ name: "Sheet1", cells: { A1: "Daftar belanja" } }]),
    );
    expect(errors(a)[0]?.problem).toBe("Format RAB kantor tidak ditemukan");
  });

  it("sheet RAB dapat dipilih; berkas sama menghasilkan baris identik", () => {
    const buf = officeWorkbook({ schedule: false });
    const m2 = analyze(buf, "M2");
    expect(m2.rab?.sheet).toBe("M2");
    expect(analyze(buf).rab?.rows).toEqual(analyze(buf).rab?.rows);
    expect(analyze(buf, "Tidak ada").rab?.sheet).toBe("M1");
  });
});

describe("pembanding JUMLAH Excel", () => {
  it("selisih presisi penuh tanpa salah baca pemisah ribuan", () => {
    expect(plainToScaled("123.456", 2)).toBe(12346n);
    expect(excelTotalDifference(12345600n, "123.456", 5)).toBe(0n);
    expect(excelTotalDifference(1_000n, "0.02", 2)).toBe(998n);
    expect(excelTotalDifference(1n, null, 2)).toBeNull();
  });
});
