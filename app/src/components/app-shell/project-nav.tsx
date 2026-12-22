"use client";

import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { isActive, navFor, roleFromPath } from "./nav-config";

interface ProjectNavProps {
  onNavigate?: () => void;
}

export function ProjectNav({ onNavigate }: ProjectNavProps) {
  const params = useParams<{ slug?: string }>();
  const pathname = usePathname();
  const base = params.slug ? `/proyek/${params.slug}` : null;
  const items = navFor(roleFromPath(pathname));

  return (
    <nav aria-label="Menu proyek">
      <ul className="flex flex-col gap-0.5">
        {items.map((item) => {
          const Icon = item.icon;
          const href =
            base != null && item.segment != null
              ? `${base}${item.segment}`
              : null;
          const active =
            href != null && base != null && isActive(item, base, pathname);
          const common =
            "flex min-h-10 items-center gap-3 rounded-md px-3 text-[15px] pointer-coarse:min-h-11";
          return (
            <li key={item.label}>
              {href ? (
                <Link
                  href={href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    common,
                    "font-medium text-sidebar-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:outline-sidebar-ring",
                    active &&
                      "bg-sidebar-accent text-sidebar-accent-foreground shadow-[inset_3px_0_0_var(--brand)]",
                  )}
                >
                  <Icon aria-hidden className="size-[18px]" />
                  {item.label}
                </Link>
              ) : (
                <span
                  aria-disabled="true"
                  className={cn(
                    common,
                    "cursor-not-allowed text-sidebar-muted",
                  )}
                >
                  <Icon aria-hidden className="size-[18px]" />
                  {item.label}
                  <span className="sr-only"> (belum tersedia)</span>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
