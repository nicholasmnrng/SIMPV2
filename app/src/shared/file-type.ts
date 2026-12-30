/** Batas berkas dokumen dan bukti (sama dengan batas bucket). */
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

/** Jenis berkas dari isinya, bukan dari nama. */
export function documentType(
  b: Uint8Array,
): { ext: string; mime: string } | null {
  const starts = (...sig: number[]) => sig.every((n, i) => b[i] === n);
  if (starts(0x25, 0x50, 0x44, 0x46))
    return { ext: "pdf", mime: "application/pdf" };
  if (starts(0xff, 0xd8, 0xff)) return { ext: "jpg", mime: "image/jpeg" };
  if (starts(0x89, 0x50, 0x4e, 0x47)) return { ext: "png", mime: "image/png" };
  return null;
}
