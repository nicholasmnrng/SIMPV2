"use client";

async function drawScaled(file: File, max: number): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Kanvas tidak tersedia");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}

/** Membuat pratinjau JPEG kecil (≤480 px) agar muat di penyimpanan perangkat. */
export async function makeThumbnail(file: File, max = 480): Promise<string> {
  return (await drawScaled(file, max)).toDataURL("image/jpeg", 0.72);
}

/**
 * Foto siap unggah: JPEG ≤1600 px (umumnya < 1 MB) agar hemat data di lapangan.
 * Metadata berkas ikut terbuang; lokasi dibaca lebih dulu (photo-location.ts).
 */
export async function compressPhoto(file: File, max = 1600): Promise<Blob> {
  const canvas = await drawScaled(file, max);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Foto tidak dapat dibaca"))),
      "image/jpeg",
      0.8,
    ),
  );
}

export { newUuid } from "@/lib/uuid";

/**
 * Simulasi unggah: gagal bila perangkat luring, atau pada percobaan pertama
 * untuk berkas yang namanya mengandung "gagal" (skenario uji Coba lagi).
 */
export function simulateUploadFails(name: string, attempt: number): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false)
    return true;
  return attempt === 1 && /gagal/i.test(name);
}

export const UPLOAD_DELAY_MS = 900;

export function newId(prefix = "x"): string {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}
