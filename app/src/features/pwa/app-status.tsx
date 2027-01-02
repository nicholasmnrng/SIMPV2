"use client";

import { RefreshCw, WifiOff } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { useAppUpdate } from "./use-app-update";
import { useLeaveGuard } from "./use-leave-guard";

function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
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
