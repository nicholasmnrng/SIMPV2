const formatter = new Intl.NumberFormat("id-ID", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 3,
});

/**
 * Memformat angka volume dengan konvensi id-ID
 * (titik pemisah ribuan, koma pemisah desimal, maksimal 3 desimal).
 */
export function formatVolume(value: number): string {
  if (!Number.isFinite(value)) {
    throw new RangeError("Volume harus berupa angka terhingga");
  }
  // Hindari tampilan "-0" untuk hasil pembulatan nol negatif.
  const normalized = Object.is(value, -0) ? 0 : value;
  const result = formatter.format(normalized);
  return result === "-0" ? "0" : result;
}
