import type { RabRow } from "./types";

/** Kode lengkap setiap pekerjaan ("II.A.2") dari baris RAB berurutan. */
export function itemPaths(rows: readonly RabRow[]): Map<string, string> {
  const paths = new Map<string, string>();
  for (const r of rows) {
    const parent = r.parentId ? paths.get(r.parentId) : undefined;
    paths.set(r.id, parent ? `${parent}.${r.code}` : r.code);
  }
  return paths;
}
