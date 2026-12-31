"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { settleUnsaved } from "@/shared/unsaved";

const BUILD = process.env.NEXT_PUBLIC_BUILD_ID ?? "lokal";
/** Jarak pemeriksaan versi baru saat aplikasi dibuka kembali. */
const CHECK_MS = 5 * 60_000;

function versionOf(worker: ServiceWorker): Promise<string> {
  return new Promise((done) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = (e) => done(String(e.data));
    worker.postMessage("VERSI", [channel.port2]);
  });
}

/** Formulir biasa yang sedang diisi (tanpa state React) ikut dilindungi. */
const formEdited = () =>
  [
    ...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
      "form input:not([type=hidden]), form textarea",
    ),
  ].some((f) =>
    f instanceof HTMLInputElement && ["checkbox", "radio"].includes(f.type)
      ? f.checked !== f.defaultChecked
      : f.value !== f.defaultValue,
  );

export type UpdateState = "tidak-ada" | "tersedia" | "tertahan" | "memasang";

/**
 * Pasang service worker dan tawarkan versi baru. Versi baru hanya diaktifkan
 * atas pilihan pengguna dan setelah isian tersimpan; tab lain tidak dimuat ulang.
 */
export function useAppUpdate() {
  const [state, setState] = useState<UpdateState>("tidak-ada");
  const waiting = useRef<ServiceWorker | null>(null);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    let registration: ServiceWorkerRegistration | null = null;
    let checked = Date.now();
    let stopped = false;

    const offer = async (worker: ServiceWorker | null) => {
      if (!worker || !navigator.serviceWorker.controller) return;
      // Halaman ini sudah memakai versi tersebut: cukup ganti pekerjanya.
      if ((await versionOf(worker)) === BUILD) {
        worker.postMessage("AKTIFKAN");
        return;
      }
      if (stopped) return;
      waiting.current = worker;
      setState("tersedia");
    };
    const found = () => {
      const next = registration?.installing;
      next?.addEventListener("statechange", () => {
        if (next.state === "installed") void offer(next);
      });
    };
    const check = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - checked < CHECK_MS) return;
      checked = Date.now();
      registration?.update().catch(() => {});
    };

    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((r) => {
        if (stopped) return;
        registration = r;
        r.addEventListener("updatefound", found);
        if (r.installing) found();
        void offer(r.waiting);
      })
      .catch(() => {
        // Tanpa HTTPS atau diblokir peramban: aplikasi tetap berjalan biasa.
      });
    const timer = setInterval(check, CHECK_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      registration?.removeEventListener("updatefound", found);
    };
  }, []);

  const apply = useCallback(async () => {
    setState("memasang");
    if (!(await settleUnsaved("muat-ulang")) || formEdited()) {
      setState("tertahan");
      return;
    }
    const worker = waiting.current;
    const reload = () => window.location.reload();
    // Tab lain sudah mengaktifkannya: tinggal muat ulang.
    if (!worker || worker.state !== "installed") return reload();
    navigator.serviceWorker.addEventListener("controllerchange", reload, {
      once: true,
    });
    worker.postMessage("AKTIFKAN");
  }, []);

  return { state, apply };
}
