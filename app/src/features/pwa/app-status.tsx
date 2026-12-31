"use client";

import { RefreshCw, WifiOff } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { hasUnsaved, settleUnsaved } from "@/shared/unsaved";
import { useAppUpdate } from "./use-app-update";

const LEAVE =
  "Isian di halaman ini belum tersimpan dan akan hilang. Tetap tinggalkan halaman?";

function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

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

/** UX-01: simpan dulu, lalu pindah; bila gagal, pengguna yang memutuskan. */
function useLeaveGuard() {
  useEffect(() => {
    let passing = false;
    let settling = false;
    const click = (e: MouseEvent) => {
      if (passing) return;
      const link = leavingLink(e);
      if (!link || !hasUnsaved("pindah")) return;
      e.preventDefault();
      e.stopPropagation();
      if (settling) return;
      settling = true;
      void settleUnsaved("pindah").then((saved) => {
        settling = false;
        if (!saved && !window.confirm(LEAVE)) return;
        passing = true;
        link.click();
        passing = false;
      });
    };
    document.addEventListener("click", click, true);
    return () => document.removeEventListener("click", click, true);
  }, []);
}

/**
 * Isian dan halaman akun sebelumnya masih ada di memori tab setelah keluar.
 * Halaman masuk dibuka sebagai dokumen baru agar akun berikutnya mulai bersih.
 */
function useCleanSignOut() {
  const pathname = usePathname();
  const inside = useRef(false);
  useEffect(() => {
    if (pathname.startsWith("/akun")) inside.current = true;
    else if (pathname === "/masuk" && inside.current)
      window.location.replace("/masuk");
  }, [pathname]);
}

/** Status koneksi dan versi aplikasi, di atas setiap halaman. */
export function AppStatus() {
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
  const update = useAppUpdate();
  useLeaveGuard();
  useCleanSignOut();

  return (
    <div className="sticky top-0 z-50 print:hidden">
      <div aria-live="polite">
        {online ? null : (
          <p className="flex items-center justify-center gap-2 bg-warning-soft px-4 py-2 text-sm">
            <WifiOff aria-hidden className="size-4 shrink-0" />
            Koneksi terputus. Isian yang belum tersimpan tetap ada selama
            halaman ini terbuka.
          </p>
        )}
      </div>
      {update.state === "tidak-ada" ? null : (
        <section
          aria-label="Pembaruan aplikasi"
          className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b bg-card px-4 py-1.5 text-sm"
        >
          <p aria-live="polite">
            {update.state === "tertahan"
              ? "Pembaruan ditunda karena ada isian yang belum tersimpan. Simpan isian, lalu coba lagi."
              : "Versi baru SIMP tersedia."}
          </p>
          <Button
            variant="outline"
            className="h-11"
            disabled={update.state === "memasang"}
            onClick={() => void update.apply()}
          >
            <RefreshCw aria-hidden />
            {update.state === "memasang" ? "Memperbarui…" : "Perbarui"}
          </Button>
        </section>
      )}
    </div>
  );
}
