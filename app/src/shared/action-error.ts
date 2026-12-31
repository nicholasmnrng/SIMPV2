import { unstable_isUnrecognizedActionError } from "next/navigation";

/**
 * Pesan saat Server Action gagal dipanggil. Halaman dari versi lama aplikasi
 * dapat ditolak server versi baru; itu bukan masalah koneksi.
 */
export function actionFailure(error: unknown, offline: string): string {
  return unstable_isUnrecognizedActionError(error)
    ? "Aplikasi sudah diperbarui sehingga halaman lama ini tidak dapat menyimpan. Salin isian penting, lalu muat ulang halaman."
    : offline;
}
