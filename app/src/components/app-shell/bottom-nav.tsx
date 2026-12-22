"use client";

import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { INSPECTOR_NAV, isActive, roleFromPath } from "./nav-config";

/**
 * Navigasi bawah HP untuk Inspector. Disembunyikan di formulir laporan agar
 * bar aksi formulir tidak bertumpuk dengan navigasi.
 */
export function BottomNav() {
  const params = useParams<{ slug?: string }>();
  const pathname = usePathname();
  if (!params.slug || roleFromPath(pathname) !== "inspector") return null;
  if (/\/inspector\/laporan\/[^/]+$/.test(pathname)) return null;
  const base = `/proyek/${params.slug}`;

  return (
    <>
      <div
        aria-hidden
        className="h-[calc(4rem+env(safe-area-inset-bottom))] lg:hidden"
      />
      <nav
        aria-label="Navigasi utama"
        data-sticky-bottom=""
        className="fixed inset-x-0 bottom-0 z-30 border-t bg-card pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <ul className="mx-auto grid h-16 max-w-lg grid-cols-4">
          {INSPECTOR_NAV.map((item) => {
            const Icon = item.icon;
            const active = isActive(item, base, pathname);
            return (
              <li key={item.label}>
                <Link
                  href={`${base}${item.segment}`}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-full flex-col items-center justify-center gap-0.5 text-[12px] font-medium text-muted-foreground",
                    active && "text-primary",
                  )}
                >
                  <span
                    className={cn(
                      "flex h-7 w-14 items-center justify-center rounded-full",
                      active && "bg-secondary",
                    )}
                  >
                    <Icon aria-hidden className="size-5" />
                  </span>
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
