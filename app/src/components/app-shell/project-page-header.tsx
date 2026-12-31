"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { BackLink } from "./back-link";

export interface ProjectTab {
  href: string;
  label: string;
  active: boolean;
}

/**
 * Kepala halaman proyek untuk semua peran. Di layar sempit bagian proyek berada
 * dalam satu baris yang dapat digeser, dengan bagian aktif selalu terlihat.
 */
export function ProjectPageHeader({
  name,
  badge,
  meta,
  tabs,
}: {
  name: string;
  badge?: React.ReactNode;
  meta?: React.ReactNode;
  tabs: readonly ProjectTab[];
}) {
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = nav.current;
    const active = el?.querySelector<HTMLElement>("[aria-current=page]");
    if (el && active)
      el.scrollLeft =
        active.offsetLeft - (el.clientWidth - active.offsetWidth) / 2;
  }, []);
  return (
    <header className="flex flex-col">
      <div className="flex flex-col lg:flex-row lg:items-center lg:gap-4">
        <BackLink href="/akun" className="lg:pointer-fine:min-h-8">
          Proyek saya
        </BackLink>
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <h1 className="text-xl font-semibold tracking-tight">{name}</h1>
          {badge}
        </div>
      </div>
      {meta ? (
        <p className="mt-1 text-sm text-muted-foreground">{meta}</p>
      ) : null}
      <nav
        ref={nav}
        aria-label="Bagian proyek"
        className="relative mt-1 flex gap-1 overflow-x-auto overscroll-x-contain border-b [scrollbar-width:none]"
      >
        {tabs.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            aria-current={t.active ? "page" : undefined}
            className={cn(
              "flex min-h-11 shrink-0 items-center border-b-2 px-2 text-sm whitespace-nowrap focus-visible:-outline-offset-2 lg:pointer-fine:min-h-9",
              t.active
                ? "border-brand font-semibold"
                : "border-transparent font-medium text-primary hover:bg-accent",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
