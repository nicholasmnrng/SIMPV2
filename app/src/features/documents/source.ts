import { createHash } from "node:crypto";

/**
 * Sumber Time Schedule: versi kontrak dan pengesahan setiap minggu yang dicetak.
 * Pengesahan ulang mengubahnya walau kontrak dan jumlah minggunya tetap. Harus
 * sama dengan perhitungan publication_source di database.
 */
export function scheduleSource(
  versionId: string,
  weeks: readonly { week: number; versionNo: number }[],
): string {
  const parts = [...weeks]
    .sort((a, b) => a.week - b.week)
    .map((w) => `|${w.week}.${w.versionNo}`);
  return createHash("md5")
    .update(versionId + parts.join(""))
    .digest("hex")
    .replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}
