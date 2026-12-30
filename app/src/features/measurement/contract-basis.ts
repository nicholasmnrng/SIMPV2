import { parseDecimal, VOLUME_DP } from "@/features/rab/decimal";
import type { RabRow } from "@/features/rab/types";
import type { Volumes } from "./progress";

const ZERO = 0n;

/** Volume kontrak per pekerjaan satu versi, berskala VOLUME_DP. */
export function contractVolumes(rows: readonly RabRow[]): Map<string, bigint> {
  return new Map(
    rows
      .filter((r) => r.kind === "item")
      .map((r) => {
        const v = parseDecimal(r.volume, VOLUME_DP);
        return [r.id, v.ok ? v.scaled : ZERO];
      }),
  );
}

export interface ApprovedWeek {
  week: number;
  volumes: Volumes;
  /** Volume kontrak yang menjadi dasar minggu itu. */
  contract: Volumes;
}

/**
 * Sisa volume satu pekerjaan pada minggu ini. Kumulatif minggu ini dan setiap
 * minggu sesudahnya yang sudah disahkan tidak boleh melewati volume kontraknya
 * masing-masing (sama dengan measurement_issues di database).
 */
export function roomFor(
  itemId: string,
  weekNo: number,
  contract: bigint,
  approved: readonly ApprovedWeek[],
): bigint {
  const others = (until: number) =>
    approved.reduce(
      (s, a) =>
        a.week !== weekNo && a.week <= until
          ? s + (a.volumes.get(itemId) ?? ZERO)
          : s,
      ZERO,
    );
  return approved
    .filter((a) => a.week > weekNo)
    .reduce(
      (least, a) => {
        const left = (a.contract.get(itemId) ?? ZERO) - others(a.week);
        return left < least ? left : least;
      },
      contract - others(weekNo),
    );
}
