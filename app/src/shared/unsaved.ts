"use client";

import { useEffect } from "react";

/**
 * Isian yang belum tersimpan di halaman ini. Dipakai sebelum berpindah halaman
 * (UX-01) dan sebelum memperbarui aplikasi, sehingga keduanya memakai satu aturan.
 */
export interface UnsavedSource {
  isDirty: () => boolean;
  /** Simpan otomatis; true = semua tersimpan. Kosong bila disimpan lewat tombol. */
  save?: () => Promise<boolean>;
  /** Isian tetap ada di memori saat berpindah halaman di dalam aplikasi. */
  survivesNavigation?: boolean;
}

/** Jaringan yang menggantung tidak boleh menahan pengguna tanpa kabar. */
const SAVE_WAIT_MS = 6000;
const sources = new Set<UnsavedSource>();

export function registerUnsaved(source: UnsavedSource): () => void {
  sources.add(source);
  return () => {
    sources.delete(source);
  };
}

type Reason = "pindah" | "muat-ulang";

const dirtySources = (reason: Reason) =>
  [...sources].filter(
    (s) => s.isDirty() && !(reason === "pindah" && s.survivesNavigation),
  );

export const hasUnsaved = (reason: Reason): boolean =>
  dirtySources(reason).length > 0;

/** Simpan yang dapat disimpan otomatis. true = tidak ada isian yang tertinggal. */
export async function settleUnsaved(
  reason: Reason,
  waitMs = SAVE_WAIT_MS,
): Promise<boolean> {
  const saves = dirtySources(reason).map((s) => s.save?.() ?? false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<false>((done) => {
    timer = setTimeout(() => done(false), waitMs);
  });
  const results = Promise.all(saves).catch(() => false);
  await Promise.race([results, late]);
  clearTimeout(timer);
  return !hasUnsaved(reason);
}

/** Formulir dengan tombol simpan: ingatkan sebelum isiannya ditinggalkan. */
export function useUnsavedGuard(dirty: boolean, guardNavigation = true) {
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    const unregister = registerUnsaved({
      isDirty: () => true,
      survivesNavigation: !guardNavigation,
    });
    return () => {
      window.removeEventListener("beforeunload", warn);
      unregister();
    };
  }, [dirty, guardNavigation]);
}
