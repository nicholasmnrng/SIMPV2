"use client";

import { useSyncExternalStore } from "react";
import { findProject } from "@/features/projects/sim-data";

/**
 * Identitas Inspector aktif per proyek (simulasi login). Default PIC; anggota
 * tim dapat dipilih di Profil untuk mode kolaborasi.
 */
const KEY = "simp.sim.user.v1";
const listeners = new Set<() => void>();
let cache: Record<string, string> | null = null;

function read(): Record<string, string> {
  if (cache) return cache;
  try {
    cache = JSON.parse(window.localStorage.getItem(KEY) ?? "{}") as Record<
      string,
      string
    >;
  } catch {
    cache = {};
  }
  return cache;
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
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

export function setActiveUser(slug: string, name: string): void {
  const next = { ...read(), [slug]: name };
  cache = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // tetap berlaku untuk sesi ini
  }
  listeners.forEach((l) => l());
}

export function clearActiveUsers(): void {
  cache = {};
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // abaikan
  }
  listeners.forEach((l) => l());
}

/** Nama pengguna aktif; selalu anggota tim proyek, default PIC. */
export function useActiveUser(slug: string): string {
  const stored = useSyncExternalStore(
    subscribe,
    () => read()[slug] ?? null,
    () => null,
  );
  const team = findProject(slug)?.team;
  if (!team) return "";
  return stored && [team.pic, ...team.members].includes(stored)
    ? stored
    : team.pic;
}
