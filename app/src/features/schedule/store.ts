"use client";

import { useSyncExternalStore } from "react";
import { findRabProject } from "@/features/rab/data";
import { initialSchedule } from "./data";
import {
  type BasisSnapshot,
  deserializeSchedule,
  FULL,
  readSnapshot,
  type Schedule,
  type ScheduleEntries,
  serializeSchedule,
} from "./engine";

/**
 * Draf jadwal tersimpan per proyek dan versi kontrak (simulasi lokal). Kontrak
 * aktif tidak pernah ditulis: perubahannya melalui revisi jadwal atau CCO.
 */
const KEY = "simp.sim.schedule.v1";

interface Persisted {
  entries: ScheduleEntries;
  /** Referensi RAB saat disimpan (dibaca ulang via readSnapshot), untuk sinkronisasi. */
  basis: unknown;
  savedAt: string;
}
type Store = Record<string, Persisted>;
const EMPTY: Store = {};
let cache: Store | null = null;
const listeners = new Set<() => void>();

/** Kunci isolasi state: proyek + versi kontrak. */
export const scheduleStateKey = (slug: string, version: string) =>
  `${slug}@${version}`;

function snapshot(): Store {
  if (cache) return cache;
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? "{}");
    cache = raw && typeof raw === "object" ? (raw as Store) : {};
  } catch {
    cache = {};
  }
  return cache;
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

export class ScheduleSaveError extends Error {}

/**
 * Versi jadwal milik draf perubahan kontrak (CCO & Addendum) memakai kunci
 * versi berawalan "chg:". Kunci ini terpisah dari jadwal kontrak aktif; boleh
 * ditulis hanya bila penjaga dari modul CCO menyatakan drafnya masih terbuka.
 */
export const REVISION_PREFIX = "chg:";
let revisionGuard: (slug: string, version: string) => boolean = () => false;
export function setRevisionGuard(
  fn: (slug: string, version: string) => boolean,
): void {
  revisionGuard = fn;
}

/** Isian jadwal tersimpan (bukan hook); null bila belum pernah disimpan. */
export function readScheduleEntries(
  slug: string,
  version: string,
): ScheduleEntries | null {
  return snapshot()[scheduleStateKey(slug, version)]?.entries ?? null;
}

/**
 * Simpan draf jadwal. Ditolak untuk kontrak aktif dan untuk data tidak sah
 * (isian mentah, distribusi berlebih, di luar periode). Draf belum lengkap boleh.
 */
export function saveScheduleDraft(
  slug: string,
  version: string,
  schedule: Schedule,
  basis: BasisSnapshot,
  errorCount: number,
): string {
  const project = findRabProject(slug);
  const revision = version.startsWith(REVISION_PREFIX);
  if (revision && !revisionGuard(slug, version))
    throw new ScheduleSaveError(
      "Versi jadwal ini sudah tercatat dan hanya dapat dibaca.",
    );
  if (!project || (!revision && project.contract.status !== "draf"))
    throw new ScheduleSaveError(
      "Jadwal kontrak aktif terkunci. Perubahan melalui revisi jadwal atau CCO & Addendum.",
    );
  if (errorCount > 0)
    throw new ScheduleSaveError(
      `Belum tersimpan: ${errorCount} kesalahan jadwal perlu diperbaiki.`,
    );
  // Pemeriksaan ulang di store (tidak hanya mengandalkan UI): berlebih ditolak.
  for (const cells of schedule.values()) {
    let total = 0n;
    for (const c of cells.values()) if (c.kind === "ok") total += c.p;
    if (total > FULL)
      throw new ScheduleSaveError(
        "Belum tersimpan: ada pekerjaan yang melebihi 100% progres item.",
      );
  }
  let entries: ScheduleEntries;
  try {
    entries = serializeSchedule(schedule);
  } catch {
    throw new ScheduleSaveError("Belum tersimpan: masih ada isian tidak sah.");
  }
  const savedAt = new Date().toISOString();
  const next = {
    ...snapshot(),
    [scheduleStateKey(slug, version)]: { entries, basis, savedAt },
  };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    throw new ScheduleSaveError("Belum tersimpan. Coba lagi.");
  }
  cache = next;
  listeners.forEach((l) => l());
  return savedAt;
}

export interface SavedSchedule {
  schedule: Schedule;
  basis: BasisSnapshot | null;
  savedAt: string | null;
}

const parsedCache = new Map<Persisted | undefined, SavedSchedule>();

/** Jadwal tersimpan: draf lokal bila ada, selain itu data simulasi awal. */
export function useSavedSchedule(
  slug: string,
  version: string,
  rowIds: readonly string[],
  /** Jadwal awal versi revisi (bila belum pernah disimpan). */
  initial?: ScheduleEntries,
): SavedSchedule {
  const state = useSyncExternalStore(subscribe, snapshot, () => EMPTY);
  const persisted = state[scheduleStateKey(slug, version)];
  if (persisted) {
    let hit = parsedCache.get(persisted);
    if (!hit) {
      hit = {
        schedule: deserializeSchedule(persisted.entries),
        basis: readSnapshot(persisted.basis),
        savedAt: persisted.savedAt ?? null,
      };
      parsedCache.set(persisted, hit);
    }
    return hit;
  }
  return initialFor(slug, version, rowIds, initial);
}

const initialCache = new Map<string, SavedSchedule>();
function initialFor(
  slug: string,
  version: string,
  rowIds: readonly string[],
  initial?: ScheduleEntries,
): SavedSchedule {
  const key = `${scheduleStateKey(slug, version)}#${rowIds.length}`;
  let hit = initialCache.get(key);
  if (!hit) {
    hit = {
      schedule: initial
        ? onlyRows(deserializeSchedule(initial), rowIds)
        : initialSchedule(slug, rowIds),
      basis: null,
      savedAt: null,
    };
    initialCache.set(key, hit);
  }
  return hit;
}

/** Jadwal awal versi revisi hanya untuk item yang ada pada versi tersebut. */
function onlyRows(schedule: Schedule, rowIds: readonly string[]): Schedule {
  const keep = new Set(rowIds);
  return new Map([...schedule].filter(([id]) => keep.has(id)));
}
