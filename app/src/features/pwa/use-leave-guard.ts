"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import {
  formEdited,
  hasUnsaved,
  registerUnsaved,
  settleUnsaved,
} from "@/shared/unsaved";
import { setHistoryGuard } from "./history-guard";
import { stepsBetween } from "./history-steps";

const LEAVE =
  "Isian di halaman ini belum tersimpan dan akan hilang. Tetap tinggalkan halaman?";

/** Tautan yang benar-benar meninggalkan halaman ini di tab yang sama. */
function leavingLink(e: MouseEvent): HTMLAnchorElement | null {
  if (e.defaultPrevented || e.button !== 0) return null;
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null;
  const a = e.target instanceof Element ? e.target.closest("a[href]") : null;
  if (!(a instanceof HTMLAnchorElement)) return null;
  if (!/^https?:$/.test(a.protocol)) return null;
  if ((a.target && a.target !== "_self") || a.hasAttribute("download"))
    return null;
  const here = window.location;
  const samePage = a.pathname === here.pathname && a.search === here.search;
  return a.origin === here.origin && samePage ? null : a;
}

/** Navigation API belum ada di tipe DOM TypeScript dan di semua peramban. */
interface EntryList extends EventTarget {
  currentEntry: { index: number } | null;
}
const entryList = () => (window as { navigation?: EntryList }).navigation;

const place = () => ({
  page: window.location.pathname + window.location.search,
  index: entryList()?.currentEntry?.index ?? null,
});

/** Simpan dulu; bila masih ada yang tertinggal, pengguna yang memutuskan. */
const mayLeave = async () =>
  (await settleUnsaved("pindah")) || window.confirm(LEAVE);

/**
 * UX-01: tautan, tombol Kembali/Maju dan penutupan tab tidak membuang isian
 * tanpa bertanya.
 */
export function useLeaveGuard() {
  const pathname = usePathname();
  const here = useRef<ReturnType<typeof place> | null>(null);

  // Cadangan untuk peramban tanpa Navigation API.
  useEffect(() => {
    here.current = place();
  }, [pathname]);

  useEffect(() => {
    let passing = false;
    let asking = false;
    const click = (e: MouseEvent) => {
      if (passing) return;
      const link = leavingLink(e);
      if (!link || !hasUnsaved("pindah")) return;
      e.preventDefault();
      e.stopPropagation();
      if (asking) return;
      asking = true;
      void mayLeave().then((ok) => {
        asking = false;
        if (!ok) return;
        passing = true;
        link.click();
        passing = false;
      });
    };

    // Saat popstate, peramban sudah berpindah entri. Kembalikan dulu ke halaman
    // ini tanpa memberi tahu router, lalu ulangi langkahnya bila diizinkan.
    let steps = 0;
    let returning = false;
    let leaving = false;
    const traverse = (e: PopStateEvent) => {
      if (returning) {
        returning = false;
        e.stopImmediatePropagation();
        if (asking) return;
        asking = true;
        const by = steps;
        void mayLeave().then((ok) => {
          asking = false;
          if (!ok) return;
          leaving = true;
          window.history.go(by);
        });
        return;
      }
      const from = here.current;
      const to = place();
      if (leaving || !from || to.page === from.page || !hasUnsaved("pindah")) {
        leaving = false;
        here.current = to;
        return;
      }
      e.stopImmediatePropagation();
      steps = stepsBetween(from.index, to.index);
      returning = true;
      window.history.go(-steps);
    };
    const entryChange = (e: Event) => {
      const type = (e as Event & { navigationType?: string }).navigationType;
      if (type !== "traverse") here.current = place();
    };

    const unload = (e: BeforeUnloadEvent) => {
      if (formEdited()) e.preventDefault();
    };
    const unregister = registerUnsaved({ isDirty: () => formEdited() });
    const entries = entryList();
    document.addEventListener("click", click, true);
    const release = setHistoryGuard(traverse);
    window.addEventListener("beforeunload", unload);
    entries?.addEventListener("currententrychange", entryChange);
    return () => {
      unregister();
      document.removeEventListener("click", click, true);
      release();
      window.removeEventListener("beforeunload", unload);
      entries?.removeEventListener("currententrychange", entryChange);
    };
  }, []);
}
