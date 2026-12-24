import { describe, expect, it } from "vitest";
import {
  assignStableIds,
  dbNumberToInput,
  durationDays,
  inputToDbNumber,
  missingIdentity,
  parseIdentity,
  parseRabRows,
} from "./contract-input";
import type { RabRow } from "./types";

const empty = {
  location: "",
  fiscalYear: "",
  agency: "",
  consultant: "",
  contractor: "",
  documentNumber: "",
  documentDate: "",
  startDate: "",
  endDate: "",
  taxRate: "",
  officialValue: "",
};

describe("identitas kontrak PR-01", () => {
  it("durasi inklusif: 16 Jul–12 Des 2026 = 150 hari", () => {
    expect(durationDays("2026-07-16", "2026-12-12")).toBe(150);
    expect(durationDays("2026-07-16", "2026-07-16")).toBe(1);
    expect(durationDays("2026-07-16", "2026-07-15")).toBeNull();
    expect(durationDays("", "2026-07-15")).toBeNull();
  });

  it("draf boleh belum lengkap; isian yang ada harus sah", () => {
    const ok = parseIdentity({ ...empty, location: " Kabupaten Contoh " });
    expect(ok).toMatchObject({
      ok: true,
      value: { location: "Kabupaten Contoh", tax_rate: "" },
    });
    expect(missingIdentity({ ...empty, location: "x" })).not.toContain(
      "location",
    );
    expect(missingIdentity(empty)).toHaveLength(11);

    const bad = parseIdentity({
      ...empty,
      fiscalYear: "26",
      startDate: "2026-07-16",
      endDate: "2026-07-01",
      documentDate: "2026-02-30",
      taxRate: "120",
      officialValue: "-5",
    });
    expect(bad.ok ? {} : bad.errors).toEqual({
      fiscalYear: "Isi tahun 2000–2100.",
      endDate: "Tanggal selesai tidak boleh sebelum tanggal mulai.",
      documentDate: "Tanggal tidak sah.",
      taxRate: "Tarif tidak boleh lebih dari 100%.",
      officialValue: "Isi rupiah tidak negatif, maksimal 2 desimal.",
    });
  });

  it("angka id-ID ke database dan kembali tanpa float", () => {
    const p = parseIdentity({
      ...empty,
      taxRate: "11,5%",
      officialValue: "1.110.250,5",
    });
    expect(p).toMatchObject({
      ok: true,
      value: { tax_rate: "11.5", official_value: "1110250.5" },
    });
    expect(dbNumberToInput("1250.500000")).toBe("1.250,5");
    expect(dbNumberToInput("12500000.00")).toBe("12.500.000");
    expect(dbNumberToInput("0.000001")).toBe("0,000001");
    expect(dbNumberToInput("11.0000")).toBe("11");
    expect(dbNumberToInput(null)).toBe("");
    expect(inputToDbNumber("1.250,5")).toBe("1250.5");
    expect(inputToDbNumber(dbNumberToInput("123456.000000"))).toBe("123456");
  });
});

const row = (p: Partial<RabRow> & Pick<RabRow, "id">): RabRow => ({
  parentId: null,
  kind: "item",
  code: "1",
  description: "Pekerjaan",
  unit: "m",
  volume: "1",
  unitPrice: "1",
  ...p,
});

describe("baris RAB dari klien", () => {
  const group = row({
    id: "g",
    kind: "kelompok",
    code: "I",
    unit: "",
    volume: "",
    unitPrice: "",
  });

  it("baris sah dikonversi ke angka database", () => {
    const r = parseRabRows([
      group,
      row({
        id: "a",
        parentId: "g",
        volume: "1.250,5",
        unitPrice: "82.504,02",
      }),
    ]);
    expect(r).toEqual({
      ok: true,
      rows: [
        { ...group, unit: "", volume: "", unitPrice: "" },
        expect.objectContaining({
          id: "a",
          volume: "1250.5",
          unitPrice: "82504.02",
        }),
      ],
    });
  });

  it("menolak bentuk tidak sah, induk sesudah anak dan isian bermasalah", () => {
    expect(parseRabRows("x")).toMatchObject({ ok: false });
    expect(parseRabRows([{ id: "a", kind: "lain" }])).toMatchObject({
      ok: false,
    });
    expect(
      parseRabRows([row({ id: "a", parentId: "g" }), group]),
    ).toMatchObject({
      ok: false,
      message: "Data RAB tidak sah: urutan induk.",
    });
    expect(parseRabRows([row({ id: "a" }), row({ id: "a" })])).toMatchObject({
      ok: false,
    });
    expect(
      parseRabRows([
        group,
        row({ id: "a", parentId: "g" }),
        row({ id: "b", parentId: "g", volume: "-1", unit: "" }),
      ]),
    ).toEqual({
      ok: false,
      message: "Belum tersimpan: 4 isian perlu diperbaiki.",
    });
  });

  it("impor ulang memakai ID pekerjaan lama untuk kode lengkap yang sama", () => {
    const uuid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
    const current = [
      row({ id: uuid(1), kind: "kelompok", code: "I" }),
      row({ id: uuid(2), parentId: uuid(1), code: "1" }),
      row({ id: uuid(3), parentId: uuid(1), code: "2" }),
    ];
    const imported = [
      row({ id: "x19", kind: "kelompok", code: "i" }),
      row({ id: "x20", parentId: "x19", code: "1" }),
      row({ id: "x21", parentId: "x19", code: "3" }),
    ];
    expect(
      assignStableIds(imported, current).map((r) => [r.id, r.parentId]),
    ).toEqual([
      [uuid(1), null],
      [uuid(2), uuid(1)],
      ["x21", uuid(1)],
    ]);
  });
});
