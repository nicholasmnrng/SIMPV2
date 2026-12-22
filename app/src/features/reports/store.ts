"use client";

/**
 * Shared mock state untuk prototipe: satu sumber laporan harian bagi Inspector,
 * antrean Team Leader dan halaman periksa. Disimpan di localStorage perangkat
 * (autosave lokal). Bukan database; diganti Supabase pada tahap integrasi.
 */
import { useMemo, useSyncExternalStore } from "react";
import { SEED_REPORTS } from "./context";
import type { DailyReport } from "./types";

const KEY = "simp.sim.reports.v1";

interface Persisted {
  reports: Record<string, DailyReport>;
}

const EMPTY: Persisted = { reports: {} };
let cache: Persisted | null = null;
const listeners = new Set<() => void>();

function readStorage(): Persisted {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return EMPTY;
    const parsed = JSON.parse(raw) as Persisted;
    return parsed && typeof parsed === "object" && parsed.reports
      ? parsed
      : EMPTY;
  } catch {
    return EMPTY;
  }
}

function snapshot(): Persisted {
  if (cache == null) cache = readStorage();
  return cache;
}

function emit() {
  for (const l of listeners) l();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      cache = null;
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export class SaveError extends Error {}

/** Simpan satu laporan. Melempar SaveError bila penyimpanan perangkat gagal. */
export function saveReport(report: DailyReport): void {
  const current = snapshot();
  const next: Persisted = {
    reports: { ...current.reports, [report.id]: report },
  };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    throw new SaveError("Belum tersimpan. Coba lagi.");
  }
  cache = next;
  emit();
}

/** Kembalikan seluruh simulasi ke data awal. */
export function resetSimulation(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // abaikan; cache tetap dikosongkan
  }
  cache = EMPTY;
  emit();
}

function useSnapshot(): Persisted {
  return useSyncExternalStore(subscribe, snapshot, () => EMPTY);
}

function merged(state: Persisted): Map<string, DailyReport> {
  const map = new Map(SEED_REPORTS);
  for (const [id, r] of Object.entries(state.reports)) map.set(id, r);
  return map;
}

/** Semua laporan proyek, terbaru lebih dulu. */
export function useProjectReports(slug: string): DailyReport[] {
  const state = useSnapshot();
  return useMemo(
    () =>
      [...merged(state).values()]
        .filter((r) => r.projectSlug === slug)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [state, slug],
  );
}

export function useReport(id: string): DailyReport | undefined {
  const state = useSnapshot();
  return useMemo(() => merged(state).get(id), [state, id]);
}

/** True setelah hidrasi, untuk menghindari tampilan data awal yang berkedip. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}
