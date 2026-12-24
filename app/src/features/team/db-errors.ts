/**
 * Pesan untuk kesalahan database pada tindakan tim dan proyek. Fungsi transaksi
 * SIMP menulis pesan berbahasa Indonesia; pesan bawaan PostgreSQL (bahasa Inggris,
 * menyebut nama constraint) diganti pesan umum.
 */
export interface DbError {
  code?: string;
  message?: string;
}

/** Kode yang pesannya ditulis sendiri oleh fungsi/trigger migrasi SIMP. */
const OWN_MESSAGE = new Set(["22023", "40001", "55000"]);

export function messageForDbError(error: DbError, fallback: string): string {
  const message = error.message ?? "";
  switch (error.code) {
    case "42501":
      return "Anda tidak berhak melakukan tindakan ini.";
    case "23P01":
      return "Periode bertabrakan dengan penugasan lain orang ini atau periode PIC lain.";
    case "23505":
      return "Kode sudah dipakai. Gunakan kode lain.";
    case "23514":
      // Aktivasi proyek (trigger T02/T05, PR-06) berpesan sendiri; selainnya constraint bawaan.
      return message.includes("PIC") ||
        message.startsWith("Proyek belum dapat diaktifkan")
        ? message
        : "Isian tidak memenuhi aturan penugasan. Periksa peran dan tanggal.";
    default:
      return error.code && OWN_MESSAGE.has(error.code) && message
        ? message
        : fallback;
  }
}

/** Versi usang: pengguna perlu memuat ulang sebelum mencoba lagi. */
export function isStaleWrite(error: DbError): boolean {
  return error.code === "40001";
}
