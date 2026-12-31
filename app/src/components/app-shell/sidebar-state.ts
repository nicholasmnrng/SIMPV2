"use client";

import { useSyncExternalStore } from "react";

const KEY = "simp-sidebar-ciut";
const CHANGED = "simp:sidebar";
/** Dipakai bila penyimpanan peramban diblokir. */
let memory = false;

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return memory;
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Pilihan menciutkan sidebar, diingat per perangkat. */
export const useSidebarCollapsed = () =>
  useSyncExternalStore(subscribe, read, () => false);

export function setSidebarCollapsed(collapsed: boolean) {
  memory = collapsed;
  try {
    localStorage.setItem(KEY, collapsed ? "1" : "0");
  } catch {
    // Tetap berlaku selama halaman terbuka.
  }
  window.dispatchEvent(new Event(CHANGED));
}
