"use client";

import { useSyncExternalStore } from "react";

/** True setelah hidrasi: isian sebelum saat itu tidak tercatat oleh React. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}
