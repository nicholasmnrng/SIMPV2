/**
 * Pembacaan nilai sel dan kode baris format Excel kantor. Fungsi murni.
 */
import type { CellValue } from "@/shared/xlsx/read-xlsx";
import { normalizeIdNumber, roundScaled } from "../decimal";

/** Teks sel apa adanya (angka sebagai teks Excel ringkas). */
export function cellText(v: CellValue | undefined): string {
  if (!v) return "";
  switch (v.kind) {
    case "text":
      return v.text.trim();
    case "number":
      return plainNumber(Number(v.raw)) ?? v.raw;
    case "bool":
      return v.value ? "TRUE" : "FALSE";
    case "error":
      return v.code;
  }
}

/** Label header dinormalkan: huruf besar, spasi tunggal, tanpa titik. */
export function headerLabel(v: CellValue | undefined): string {
  return v?.kind === "text"
    ? v.text.toUpperCase().replace(/\./g, "").replace(/\s+/g, " ").trim()
    : "";
}

/**
 * Angka double Excel ke teks desimal bertitik terpendek yang setara
 * (22504.959999999999 → "22504.96"). Null bila tak hingga atau ≥ 1e15.
 */
export function plainNumber(n: number): string | null {
  if (!Number.isFinite(n) || Math.abs(n) >= 1e15) return null;
  const s = String(n);
  if (!/e/i.test(s)) return s;
  return n.toFixed(20).replace(/\.?0+$/, "");
}

/** Bulatkan teks desimal bertitik non-negatif ke dp desimal (half up). */
export function roundPlain(plain: string, dp: number): string {
  const [int = "0", frac = ""] = plain.split(".");
  if (frac.length <= dp) return plain;
  const scaled = roundScaled(BigInt(int + frac), frac.length, dp);
  const s = scaled.toString().padStart(dp + 1, "0");
  const head = s.slice(0, s.length - dp);
  const tail = s.slice(s.length - dp).replace(/0+$/, "");
  return tail ? `${head}.${tail}` : head;
}

/** Teks bertitik ke teks isian id-ID tanpa pemisah ribuan ("622.12" → "622,12"). */
export function toInputText(plain: string): string {
  return plain.replace(".", ",");
}

export type NumericCell =
  | { ok: true; plain: string; roundedFrom: string | null }
  | { ok: false; problem: string; hint: string };

/**
 * Angka volume/harga dari sel. Angka Excel berdesimal lebih dari dp dibulatkan
 * (dengan peringatan); teks berdesimal lebih ditolak seperti di editor.
 */
export function numericCell(
  v: CellValue | undefined,
  dp: number,
  label: string,
): NumericCell {
  if (!v)
    return {
      ok: false,
      problem: `${label} kosong`,
      hint: `Isi ${label.toLowerCase()} pekerjaan.`,
    };
  if (v.kind === "error")
    return {
      ok: false,
      problem: `Sel berisi kesalahan Excel ${v.code}`,
      hint: "Perbaiki rumus atau ganti dengan angka.",
    };
  if (v.kind === "bool")
    return {
      ok: false,
      problem: `${label} bukan angka`,
      hint: "Gunakan angka, contoh 1.250,5.",
    };
  let plain: string | null;
  let fromNumber = false;
  if (v.kind === "number") {
    plain = plainNumber(Number(v.raw));
    fromNumber = true;
    if (plain == null)
      return {
        ok: false,
        problem: `${label} terlalu besar`,
        hint: "Periksa angka pada sel ini.",
      };
  } else {
    plain = normalizeIdNumber(v.text);
    if (plain === "")
      return {
        ok: false,
        problem: `${label} kosong`,
        hint: `Isi ${label.toLowerCase()} pekerjaan.`,
      };
    if (plain == null)
      return {
        ok: false,
        problem: `${label} bukan angka`,
        hint: "Gunakan angka, contoh 1.250,5.",
      };
  }
  if (plain.startsWith("-"))
    return {
      ok: false,
      problem: `${label} negatif`,
      hint: `${label} kontrak tidak boleh negatif.`,
    };
  const frac = plain.split(".")[1] ?? "";
  if (frac.replace(/0+$/, "").length > dp) {
    if (!fromNumber)
      return {
        ok: false,
        problem: `${label} lebih dari ${dp} desimal`,
        hint: `Gunakan maksimal ${dp} desimal.`,
      };
    return { ok: true, plain: roundPlain(plain, dp), roundedFrom: plain };
  }
  return {
    ok: true,
    plain: plain.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, ""),
    roundedFrom: null,
  };
}

const ROMAN = /^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/;

export function isRoman(code: string): boolean {
  return code.length > 0 && ROMAN.test(code.toUpperCase());
}

export type CodeKind = "kelompok-1" | "kelompok-2" | "item" | "tidak-dikenal";

/** Huruf berikut dalam urutan kelompok huruf (A → B). */
function nextLetter(letter: string | null): string {
  if (!letter) return "A";
  return String.fromCharCode(letter.toUpperCase().charCodeAt(0) + 1);
}

/**
 * Jenis baris dari kodenya. Format kantor: angka Romawi = kelompok utama,
 * huruf tunggal = subkelompok, angka = pekerjaan. Huruf yang juga Romawi
 * ("I", "V", "X", "C") dianggap subkelompok bila tepat huruf berikutnya.
 */
export function classifyCode(
  code: string,
  ctx: { inGroup: boolean; lastLetter: string | null },
): CodeKind {
  if (/^\d+[A-Za-z]?$/.test(code)) return "item";
  if (/^[A-Za-z]$/.test(code)) {
    if (!ctx.inGroup) return "kelompok-1";
    if (code.toUpperCase() === nextLetter(ctx.lastLetter)) return "kelompok-2";
    return isRoman(code) ? "kelompok-1" : "kelompok-2";
  }
  return isRoman(code) ? "kelompok-1" : "tidak-dikenal";
}

/** Kode dari sel: angka bulat sebagai teks, tanpa titik penutup ("1." → "1"). */
export function codeText(v: CellValue | undefined): string {
  return cellText(v).replace(/\.$/, "").trim();
}

/** Baris penomoran kolom: "(1)", "(2)", "(3)" atau 1, 2, 3 berurutan. */
export function isNumberingRow(values: readonly string[]): boolean {
  const first = values.filter((v) => v !== "").slice(0, 3);
  return (
    first.length === 3 &&
    first.every((v, i) => v === `(${i + 1})` || v === String(i + 1))
  );
}

/** Baris penutup tabel RAB (JUMLAH, PPN, TOTAL, DIBULATKAN). */
export function isTotalLabel(text: string): boolean {
  return /^(JUMLAH|SUB ?TOTAL|TOTAL|PPN|DIBULATKAN|GRAND TOTAL)\b/i.test(
    text.trim(),
  );
}

/** Teks bertitik non-negatif ke BigInt berskala dp (dibulatkan half up). */
export function plainToScaled(plain: string, dp: number): bigint | null {
  if (!/^\d+(\.\d+)?$/.test(plain)) return null;
  const [int = "0", frac = ""] = roundPlain(plain, dp).split(".");
  return BigInt(int + frac.padEnd(dp, "0"));
}

/**
 * Selisih nilai pekerjaan hasil hitung (skala dp) dengan JUMLAH di Excel.
 * Excel menghitung dengan double, jadi selisih sen kecil wajar; null bila
 * Excel tidak memuat JUMLAH.
 */
export function excelTotalDifference(
  work: bigint,
  excelTotal: string | null,
  dp: number,
): bigint | null {
  const excel = excelTotal ? plainToScaled(excelTotal, dp) : null;
  return excel == null ? null : work - excel;
}
