/**
 * Batas unggahan Excel, dokumen dan bukti. 10 MB sama dengan batas bucket;
 * build di Vercel memakai 4 MB (next.config.ts) karena permintaan di atas
 * 4,5 MB ditolak Vercel sebelum sampai ke aplikasi.
 */
export const MAX_UPLOAD_MB = Number(
  process.env.NEXT_PUBLIC_UPLOAD_MAX_MB || "10",
);
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;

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
