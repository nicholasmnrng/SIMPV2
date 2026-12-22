"use client";

/** Membuat pratinjau JPEG kecil (≤480 px) agar muat di penyimpanan perangkat. */
export async function makeThumbnail(file: File, max = 480): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Kanvas tidak tersedia");
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.72);
}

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
