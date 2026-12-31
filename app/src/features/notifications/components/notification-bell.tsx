"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { hasUnsaved } from "@/shared/unsaved";
import { NOTIFICATIONS_CHANGED } from "../signal";

const POLL_MS = 60_000;
const PAGE = "/akun/notifikasi";

/** null = tidak ditampilkan; undefined = belum dapat dibaca. */
async function readCount(
  signal: AbortSignal,
): Promise<{ user: string; count: number | null } | null | undefined> {
  try {
    const res = await fetch(`${PAGE}/jumlah`, {
      cache: "no-store",
      redirect: "manual",
      signal,
    });
    // Sesi berakhir: proxy mengalihkan ke halaman masuk.
    if (res.type === "opaqueredirect" || res.status === 401) return null;
    if (!res.ok) return undefined;
    const body: unknown = await res.json();
    if (typeof body !== "object" || body === null) return undefined;
    const user: unknown = Reflect.get(body, "user");
    const count: unknown = Reflect.get(body, "count");
    return typeof user === "string"
      ? { user, count: typeof count === "number" ? count : null }
      : undefined;
  } catch {
    return undefined;
  }
}

/** Lonceng dengan jumlah pekerjaan pengguna ini di semua proyeknya (LH-12). */
export function NotificationBell() {
  const pathname = usePathname();
  const router = useRouter();
  const [count, setCount] = useState<number | null>(null);
  const seen = useRef<{ user: string; count: number | null } | null>(null);

  useEffect(() => {
    if (pathname === "/masuk") return;
    let request: AbortController | null = null;
    const read = async () => {
      if (document.visibilityState !== "visible") return;
      request?.abort();
      const current = new AbortController();
      request = current;
      const next = await readCount(current.signal);
      if (current.signal.aborted || next === undefined) return;
      const before = seen.current;
      // Akun diganti lewat tab lain: jangan campur layar dua akun.
      if (before && next && before.user !== next.user) {
        if (!hasUnsaved("muat-ulang")) window.location.reload();
        return;
      }
      if (next) seen.current = next;
      setCount(next?.count ?? null);
      if (before && next && before.count !== next.count && pathname === PAGE)
        router.refresh();
    };
    void read();
    const onChange = () => void read();
    const timer = setInterval(onChange, POLL_MS);
    window.addEventListener("focus", onChange);
    window.addEventListener("online", onChange);
    window.addEventListener(NOTIFICATIONS_CHANGED, onChange);
    return () => {
      request?.abort();
      clearInterval(timer);
      window.removeEventListener("focus", onChange);
      window.removeEventListener("online", onChange);
      window.removeEventListener(NOTIFICATIONS_CHANGED, onChange);
    };
  }, [pathname, router]);

  if (count === null || pathname === "/masuk") return null;
  return (
    <Link
      href={PAGE}
      aria-label={
        count ? `Notifikasi, ${count} perlu ditindaklanjuti` : "Notifikasi"
      }
      className="relative ml-auto inline-flex size-11 items-center justify-center rounded-lg hover:bg-accent"
    >
      <Bell aria-hidden className="size-5" />
      {count ? (
        <span
          aria-hidden
          className="absolute top-0.5 right-0 min-w-5 rounded-full bg-danger px-1 text-center text-[12px] leading-5 font-semibold text-white"
        >
          {count > 99 ? "99+" : count}
        </span>
      ) : null}
    </Link>
  );
}
