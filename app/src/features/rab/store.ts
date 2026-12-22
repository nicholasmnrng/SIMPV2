"use client";

import { useSyncExternalStore } from "react";
import { validateRab } from "./calc";
import { findRabProject } from "./data";
import type { RabRow } from "./types";

/**
 * Draf RAB tersimpan per proyek (simulasi lokal). Kontrak aktif tidak pernah
 * ditulis ke sini: perubahannya melalui CCO/Addendum.
 */
const KEY = "simp.sim.rab.v1";
type Persisted = Record<string, RabRow[]>;
const EMPTY: Persisted = {};
let cache: Persisted | null = null;
const listeners = new Set<() => void>();

function snapshot(): Persisted {
  if (cache) return cache;
  try {
    cache = JSON.parse(window.localStorage.getItem(KEY) ?? "{}") as Persisted;
  } catch {
    cache = {};
  }
  return cache;
}

function emit() {
  listeners.forEach((l) => l());
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY || e.key === null) {
      cache = null;
      fn();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

export class RabSaveError extends Error {}

export function saveRabDraft(slug: string, rows: RabRow[]): void {
  const project = findRabProject(slug);
  if (!project || project.contract.status !== "draf") {
    throw new RabSaveError(
      "Kontrak aktif hanya dapat diubah melalui CCO atau addendum.",
    );
  }
  const { errorCount } = validateRab(rows);
  if (errorCount > 0) {
    // Draf tidak sah tidak pernah ditulis, dari tampilan mana pun (tabel atau detail HP).
    throw new RabSaveError(
      `Belum tersimpan: ${errorCount} isian perlu diperbaiki.`,
    );
  }
  const next = { ...snapshot(), [slug]: rows };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    throw new RabSaveError("Belum tersimpan. Coba lagi.");
  }
  cache = next;
  emit();
}

export function resetRabSimulation(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // abaikan
  }
  cache = EMPTY;
  emit();
}

/** Baris tersimpan: draf lokal bila ada, selain itu data awal proyek. */
export function useSavedRabRows(slug: string): RabRow[] | undefined {
  const state = useSyncExternalStore(subscribe, snapshot, () => EMPTY);
  return state[slug] ?? findRabProject(slug)?.rows;
}
