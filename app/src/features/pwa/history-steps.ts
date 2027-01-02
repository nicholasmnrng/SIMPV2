/**
 * Jumlah langkah riwayat antara dua entri; negatif berarti mundur. Peramban tanpa
 * Navigation API tidak memberi indeks, sehingga dianggap tombol Kembali sekali.
 */
export function stepsBetween(from: number | null, to: number | null): number {
  if (from === null || to === null || from === to) return -1;
  return to - from;
}
