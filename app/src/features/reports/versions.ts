import type { DailyStatus } from "./types";

/** Satu versi laporan harian (LH-11). Versi yang ditutup tetap dapat dibuka. */
export interface ReportVersion {
  id: string;
  /** 0 = laporan awal. */
  no: number;
  status: DailyStatus;
  closedAs: "dikembalikan" | "dibatalkan" | null;
  closedReason: string | null;
  /** Versi disetujui yang dipakai rekap. */
  inUse: boolean;
  /** Alasan Team Leader yang melahirkan revisi ini. */
  reason: string | null;
  submittedAt: string | null;
  submittedBy: string | null;
  decidedAt: string | null;
  decidedBy: string | null;
  selfApprovalReason: string | null;
}

/** Revisi terbuka, atau versi disetujui terakhir bila tidak ada yang terbuka. */
export function currentVersion<
  T extends { no: number; closedAs: string | null },
>(versions: readonly T[]): T | undefined {
  return versions
    .filter((v) => v.closedAs === null)
    .reduce<T | undefined>((a, b) => (a && a.no > b.no ? a : b), undefined);
}

export const versionName = (no: number) =>
  no === 0 ? "Laporan awal" : `Revisi ${no}`;

/** Keadaan versi untuk daftar Riwayat. */
export function versionState(v: ReportVersion): string {
  if (v.closedAs === "dikembalikan") return "Dikembalikan untuk revisi";
  if (v.closedAs === "dibatalkan") return "Dibatalkan";
  if (v.inUse) return "Disetujui, dipakai di rekap";
  if (v.status === "disetujui") return "Disetujui, sudah diganti";
  if (v.status === "menunggu-persetujuan") return "Menunggu persetujuan";
  return "Sedang diisi";
}
