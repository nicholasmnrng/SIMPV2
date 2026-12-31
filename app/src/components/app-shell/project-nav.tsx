"use client";

import { useParams, usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { isActive, navFor, roleFromPath } from "./nav-config";
import { sidebarItem, SidebarLink } from "./sidebar-link";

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
          return (
            <li key={item.label}>
              {href ? (
                <SidebarLink
                  item={item}
                  href={href}
                  active={active}
                  onNavigate={onNavigate}
                />
              ) : (
                <span
                  aria-disabled="true"
                  className={cn(
                    sidebarItem,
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
