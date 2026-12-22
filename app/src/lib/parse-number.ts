/**
 * Membaca angka input pengguna dengan konvensi id-ID.
 * "1.250,5" -> 1250.5, "12,5" -> 12.5, "1.250" -> 1250, "0" -> 0.
 * Titik dianggap pemisah ribuan bila berpola ribuan; selain itu sebagai desimal.
 * Mengembalikan null untuk input kosong dan NaN untuk input tidak sah.
 */
export function parseIdNumber(raw: string): number | null {
  const text = raw.trim().replace(/\s+/g, "");
  if (text === "") return null;
  let normalized: string;
  if (text.includes(",")) {
    normalized = text.replace(/\./g, "").replace(",", ".");
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(text)) {
    normalized = text.replace(/\./g, "");
  } else {
    normalized = text;
  }
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return Number.NaN;
  return Number(normalized);
}

/** Jumlah digit desimal pada angka hasil parse (maks. 10). */
export function decimalPlaces(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const s = value.toString();
  const i = s.indexOf(".");
  return i === -1 ? 0 : s.length - i - 1;
}
