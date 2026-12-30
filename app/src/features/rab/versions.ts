/** Versi kontrak yang sudah berlaku atau terjadwal, terlama lebih dulu. */
export interface VersionInfo {
  id: string;
  versionNo: number;
  label: string;
  /** Kontrak awal memakai tanggal mulai pelaksanaan. */
  effectiveDate: string;
  /** Dokumen perubahan yang menghasilkannya; null = kontrak awal. */
  changeId: string | null;
}

/** Versi yang berlaku pada satu tanggal (sama dengan contract_version_at). */
export function versionOn<T extends VersionInfo>(
  versions: readonly T[],
  date: string,
): T | undefined {
  return (
    versions.findLast((v) => v.versionNo === 1 || v.effectiveDate <= date) ??
    versions[0]
  );
}

/** Versi yang berlaku dalam satu rentang tanggal (contract_versions_in). */
export function versionsWithin<T extends VersionInfo>(
  versions: readonly T[],
  from: string,
  to: string,
): T[] {
  const first = versionOn(versions, from);
  return versions.filter(
    (v) =>
      v === first ||
      (v.versionNo > 1 && v.effectiveDate > from && v.effectiveDate <= to),
  );
}
