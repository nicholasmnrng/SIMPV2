import { describe, expect, it } from "vitest";
import { buildDashboard } from "@/features/dashboard/build-dashboard";
import { SIM_PROJECTS, SIM_REFERENCE_DATE } from "@/features/projects/sim-data";
import {
  ancestorIds,
  codePaths,
  computeRab,
  errorCells,
  insertChild,
  nextCode,
  officialValue,
  parseClipboard,
  removeSubtree,
  TOTAL_DP,
  validateRab,
  visibleRows,
} from "./calc";
import { DRAFT_RAB_PROJECTS, findRabProject, RAB_PROJECTS } from "./data";
import { formatScaled, parseDecimal, VALUE_DP } from "./decimal";
import type { RabContract, RabRow } from "./types";

const contract: RabContract = {
  status: "draf",
  version: "uji",
  number: "-",
  taxLabel: "PPN",
  taxRatePct: "11",
  officialValue: null,
};
const g = (
  id: string,
  code: string,
  parentId: string | null = null,
): RabRow => ({
  id,
  parentId,
  kind: "kelompok",
  code,
  description: `Kelompok ${code}`,
  unit: "",
  volume: "",
  unitPrice: "",
});
const item = (
  id: string,
  parentId: string | null,
  code: string,
  volume: string,
  unitPrice: string,
): RabRow => ({
  id,
  parentId,
  kind: "item",
  code,
  description: `Item ${id}`,
  unit: "m",
  volume,
  unitPrice,
});
const rp = (v: bigint) => formatScaled(v, VALUE_DP, { min: 2, max: 2 });

describe("nilai dan bobot (PG-01)", () => {
  it("nilai item = volume × harga satuan, presisi penuh", () => {
    const rows = [
      g("a", "I"),
      item("x", "a", "1", "0,333333", "3"),
      item("y", "a", "2", "0,1", "0,2"),
    ];
    const t = computeRab(rows, contract);
    expect(t.value.get("x")).toBe(999_999n * 100n); // 0,999999 pada skala 8
    expect(formatScaled(t.value.get("y")!, VALUE_DP)).toBe("0,02");
    expect(formatScaled(t.work, VALUE_DP)).toBe("1,019999");
  });

  it("kelompok hanya mengagregasi anak dan tidak dihitung dua kali", () => {
    const rows = [
      g("I", "I"),
      g("IA", "A", "I"),
      item("1", "IA", "1", "10", "1.000"),
      item("2", "IA", "2", "5", "2.000"),
      item("3", "I", "1", "1", "5.000"),
      g("II", "II"),
      item("4", "II", "1", "2", "2.500"),
    ];
    const t = computeRab(rows, contract);
    expect(rp(t.value.get("IA")!)).toBe("20.000,00");
    expect(rp(t.value.get("I")!)).toBe("25.000,00");
    expect(rp(t.work)).toBe("30.000,00");
    expect(t.weight.get("I")).toBeCloseTo(83.3333333333, 9);
    expect(t.weightSum).toBeCloseTo(100, 9);
    expect(t.itemCount).toBe(4);
    expect(t.groupCount).toBe(3);
  });

  it("pajak dan hasil hitung presisi penuh tanpa pembulatan otomatis; tarif dari data kontrak", () => {
    const rows = [item("x", null, "1", "1", "1.000.000,5")];
    const t = computeRab(rows, contract);
    expect(rp(t.work)).toBe("1.000.000,50");
    expect(formatScaled(t.tax!, TOTAL_DP)).toBe("110.000,055");
    expect(formatScaled(t.total!, TOTAL_DP)).toBe("1.110.000,555");
    expect(t.official).toBeNull();
    expect(t.difference).toBeNull();
    const noTax = computeRab(rows, { ...contract, taxRatePct: "0" });
    expect(noTax.tax).toBe(0n);
    expect(noTax.total).toBe(t.work * 10n ** BigInt(TOTAL_DP - VALUE_DP));
    // Tarif desimal: 0,333333 × 1,1% tetap tepat hingga skala TOTAL_DP.
    const odd = computeRab([item("x", null, "1", "0,333333", "1")], {
      ...contract,
      taxRatePct: "1,1",
    });
    expect(formatScaled(odd.tax!, TOTAL_DP)).toBe("0,003666663");
  });

  it("nilai kontrak resmi: sama, lebih besar, lebih kecil dan belum ditetapkan", () => {
    const rows = [item("x", null, "1", "1", "1.000.000")]; // hasil hitung 1.110.000
    const at = (officialValue: string | null) =>
      computeRab(rows, { ...contract, officialValue });
    const same = at("1.110.000");
    expect(same.difference).toBe(0n);
    expect(formatScaled(at("1.110.250,5").difference!, TOTAL_DP)).toBe("250,5");
    expect(formatScaled(at("1.109.000").difference!, TOTAL_DP)).toBe(
      "\u22121.000",
    );
    const none = at(null);
    expect(none.official).toBeNull();
    expect(none.difference).toBeNull(); // belum ditetapkan, bukan nol
    expect(officialValue({ ...contract, officialValue: null })).toBeNull();
  });

  it("nilai resmi dan pajak tidak mengubah volume, nilai item maupun bobot", () => {
    const rows = [
      g("I", "I"),
      item("a", "I", "1", "3", "1.000"),
      item("b", "I", "2", "1", "7.000"),
    ];
    const base = computeRab(rows, contract);
    for (const c of [
      { ...contract, officialValue: "1" },
      { ...contract, officialValue: "999.999.999" },
      { ...contract, taxRatePct: "0" },
      { ...contract, taxRatePct: "12,5" },
    ]) {
      const t = computeRab(rows, c);
      expect(t.work).toBe(base.work);
      expect([...t.value]).toEqual([...base.value]);
      expect([...t.weight]).toEqual([...base.weight]);
    }
    expect(base.weight.get("a")).toBe(30); // 3.000 / 10.000, sebelum pajak
    expect(rows.map((r) => r.volume)).toEqual(["", "3", "1"]);
  });

  it("presisi penuh: tanpa pembulatan antara, tanpa normalisasi bobot", () => {
    // Tiga item sama besar: bobot 33,333…% masing-masing; item terakhir tidak diubah.
    const rows = [
      item("a", null, "1", "1", "1"),
      item("b", null, "2", "1", "1"),
      item("c", null, "3", "1", "1"),
    ];
    const t = computeRab(rows, contract);
    expect(t.weight.get("a")).toBe(t.weight.get("c"));
    expect(t.weight.get("c")).toBeCloseTo(33.333333333333, 10);
    expect(t.weightSum).toBeLessThanOrEqual(100);
    // Hasil kali 6 × 2 desimal tidak dipotong.
    const p = computeRab([item("x", null, "1", "1,000001", "0,01")], contract);
    expect(formatScaled(p.work, VALUE_DP)).toBe("0,01000001");
  });

  it("volume nol: nilai dan bobot 0 dengan peringatan; total nol tidak membagi", () => {
    const rows = [
      item("x", null, "1", "0", "5.000"),
      item("y", null, "2", "2", "5.000"),
    ];
    const t = computeRab(rows, contract);
    expect(t.weight.get("x")).toBe(0);
    expect(validateRab(rows).warnings.get("x")).toMatch(/Volume nol/);
    const zero = computeRab([item("x", null, "1", "0", "5.000")], contract);
    expect(zero.work).toBe(0n);
    expect(zero.complete).toBe(true);
    expect(zero.weight.get("x")).toBeNull();
    expect(zero.weightSum).toBeNull();
    expect(zero.tax).toBe(0n);
    const empty = computeRab([], contract);
    expect(empty.weightSum).toBeNull();
    for (const w of [...zero.weight.values(), zero.weightSum])
      expect(w === null || Number.isFinite(w)).toBe(true);
  });

  it("input tidak sah: nilai null (bukan nol), leluhur ikut belum dihitung, bobot belum valid", () => {
    const rows = [
      g("I", "I"),
      g("IA", "A", "I"),
      item("a", "IA", "1", "", "1.000"),
      item("b", "IA", "2", "2", "1.000"),
      g("II", "II"),
      item("c", "II", "1", "1", "5.000"),
    ];
    const t = computeRab(rows, contract);
    expect(t.value.get("a")).toBeNull();
    expect(t.value.get("IA")).toBeNull();
    expect(t.value.get("I")).toBeNull();
    expect(rp(t.value.get("II")!)).toBe("5.000,00");
    expect(t.complete).toBe(false);
    expect(t.invalidItems).toBe(1);
    expect(rp(t.work)).toBe("7.000,00"); // sementara, hanya item sah
    expect(t.weightSum).toBeNull();
    expect(t.weight.get("c")).toBeNull();
    expect(
      computeRab(rows, { ...contract, officialValue: "1" }).difference,
    ).toBeNull();
    // Nol sah berbeda dari kosong.
    const zero = computeRab([item("z", null, "1", "0", "1")], contract);
    expect(zero.value.get("z")).toBe(0n);
  });
});

describe("validasi sel", () => {
  it("kode ganda hanya dalam kelompok yang sama", () => {
    const rows = [
      g("I", "I"),
      g("II", "II"),
      item("a", "I", "1", "1", "1"),
      item("b", "I", "1", "1", "1"),
      item("c", "II", "1", "1", "1"),
    ];
    const v = validateRab(rows);
    expect(v.errors.get("a")?.code).toMatch(/Kode ganda/);
    expect(v.errors.get("b")?.code).toMatch(/Kode ganda/);
    expect(v.errors.get("c")).toBeUndefined();
  });

  it("satuan kosong, angka negatif, format dan desimal berlebih", () => {
    const rows = [
      { ...item("a", null, "1", "-1", "1"), unit: "" },
      item("b", null, "2", "1,1234567", "1,234"),
      item("c", null, "3", "abc", ""),
    ];
    const v = validateRab(rows);
    expect(v.errors.get("a")).toMatchObject({
      unit: "Isi satuan.",
      volume: "Tidak boleh negatif.",
    });
    expect(v.errors.get("b")).toMatchObject({
      volume: "Maksimal 6 desimal.",
      unitPrice: "Maksimal 2 desimal.",
    });
    expect(v.errors.get("c")).toMatchObject({
      volume: /Gunakan angka/,
      unitPrice: "Wajib diisi.",
    });
  });

  it("parse desimal id-ID tanpa float", () => {
    expect(parseDecimal("1.250,5", 6)).toEqual({
      ok: true,
      scaled: 1_250_500_000n,
      dp: 6,
    });
    expect(parseDecimal("1.250", 2)).toEqual({
      ok: true,
      scaled: 125_000n,
      dp: 2,
    });
    expect(parseDecimal("Rp 12.000.000,00", 2)).toEqual({
      ok: true,
      scaled: 1_200_000_000n,
      dp: 2,
    });
  });
});

describe("hierarki, pencarian dan paste", () => {
  const rows = [
    g("I", "I"),
    g("IA", "A", "I"),
    item("1", "IA", "1", "1", "1"),
    g("II", "II"),
    item("2", "II", "1", "1", "1"),
  ];

  it("kode lengkap, collapse dan pencarian dengan leluhur", () => {
    const paths = codePaths(rows);
    expect(paths.get("1")).toBe("I.A.1");
    expect(
      visibleRows(rows, new Set(["I"]), "", paths).map((r) => r.row.id),
    ).toEqual(["I", "II", "2"]);
    expect(
      visibleRows(rows, new Set(["I"]), "I.A.1", paths).map((r) => r.row.id),
    ).toEqual(["I", "IA", "1"]);
    expect(
      visibleRows(rows, new Set(), "item 2", paths).map((r) => r.row.id),
    ).toEqual(["II", "2"]);
  });

  it("sisip anak setelah keturunan terakhir, hapus beserta turunan, kode berikutnya", () => {
    const added = insertChild(
      rows,
      item("n", "I", nextCode(rows, "I", "item"), "", ""),
    );
    expect(added.map((r) => r.id)).toEqual(["I", "IA", "1", "n", "II", "2"]);
    expect(nextCode(rows, null, "kelompok")).toBe("III");
    expect(nextCode(rows, "I", "kelompok")).toBe("B");
    expect(removeSubtree(rows, "I").map((r) => r.id)).toEqual(["II", "2"]);
  });

  it("paste beberapa sel dari Excel (TSV)", () => {
    expect(parseClipboard("1\tGalian\tm³\r\n2\tUrugan\tm³\r\n")).toEqual([
      ["1", "Galian", "m³"],
      ["2", "Urugan", "m³"],
    ]);
    expect(parseClipboard("12,5")).toEqual([["12,5"]]);
  });
});

describe("data simulasi bersama", () => {
  it("draf 38 item mengikuti struktur template", () => {
    const p = findRabProject("draf-transmisi-pipa")!;
    const t = computeRab(p.rows, p.contract);
    expect(t.itemCount).toBe(38);
    expect(t.groupCount).toBe(7);
    expect(t.weightSum).toBeCloseTo(100, 9);
    expect(validateRab(p.rows).errorCount).toBe(0);
    expect(
      codePaths(p.rows).get(
        p.rows.find((r) => r.description === "Air valve DN 200")!.id,
      ),
    ).toBe("IV.B.9");
  });

  it("uji beban ≥300 item cepat dan konsisten", () => {
    const p = DRAFT_RAB_PROJECTS.find((d) => d.slug === "draf-uji-320-item")!;
    const start = performance.now();
    const t = computeRab(p.rows, p.contract);
    const v = validateRab(p.rows);
    expect(performance.now() - start).toBeLessThan(500);
    expect(t.itemCount).toBe(320);
    expect(v.errorCount).toBe(0);
    expect(t.weightSum).toBeCloseTo(100, 8);
  });

  it("RAB kontrak aktif sama dengan nilai pekerjaan dashboard dan tidak tercampur antarproyek", () => {
    for (const sp of SIM_PROJECTS) {
      const p = findRabProject(sp.slug)!;
      expect(p.contract.status).toBe("aktif");
      const work = Number(computeRab(p.rows, p.contract).work) / 1e8;
      expect(work).toBeCloseTo(
        buildDashboard(sp, SIM_REFERENCE_DATE).contractValue,
        2,
      );
      expect(p.rows.every((r) => r.id.startsWith(`${sp.slug}:`))).toBe(true);
    }
    expect(
      new Set(RAB_PROJECTS.flatMap((p) => p.rows.map((r) => r.id))).size,
    ).toBe(RAB_PROJECTS.reduce((s, p) => s + p.rows.length, 0));
  });

  it("nilai resmi simulasi: sama, lebih kecil, lebih besar; draf belum ditetapkan", () => {
    const diff = (slug: string) => {
      const p = findRabProject(slug)!;
      const d = computeRab(p.rows, p.contract).difference;
      return d == null ? null : formatScaled(d, TOTAL_DP);
    };
    expect(diff("spam-zona-timur")).toBe("0");
    expect(diff("lab-terpadu-blok-c")).toBe("\u2212250");
    expect(diff("jalan-mekarwangi-ruas-3")).toBe("34.000");
    for (const d of DRAFT_RAB_PROJECTS) {
      expect(d.contract.officialValue).toBeNull();
      expect(diff(d.slug)).toBeNull();
    }
  });
});

describe("navigasi isian bermasalah", () => {
  it("urut sesuai tampilan dan mengenali leluhur untuk dibuka", () => {
    const rows = [
      g("I", "I"),
      g("IA", "A", "I"),
      { ...item("1", "IA", "1", "-1", ""), unit: "" },
      g("II", "II"),
      item("2", "II", "1", "abc", "1"),
    ];
    const v = validateRab(rows);
    expect(errorCells(rows, v)).toEqual([
      { id: "1", field: "unit" },
      { id: "1", field: "volume" },
      { id: "1", field: "unitPrice" },
      { id: "2", field: "volume" },
    ]);
    expect(ancestorIds(rows, "1")).toEqual(["IA", "I"]);
    expect(ancestorIds(rows, "I")).toEqual([]);
  });
});
