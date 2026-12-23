import type { MembershipPeriod } from "@/features/identity/membership";
import { isActiveOn } from "@/features/identity/membership";

export interface PicPeriod extends MembershipPeriod {
  id: string;
}

/**
 * Keanggotaan PIC yang berlaku pada tanggal mulai yang dipilih. Dikirim sebagai
 * versi yang dilihat pengguna; transfer_pic menolak bila sudah berubah.
 */
export function expectedPicFor(
  start: string,
  periods: readonly PicPeriod[],
): string | null {
  return periods.find((p) => isActiveOn(p, start))?.id ?? null;
}
