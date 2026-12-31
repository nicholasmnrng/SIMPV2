"use client";

import Link from "next/link";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { NavItem } from "./nav-config";

export const sidebarItem =
  "flex min-h-10 items-center gap-3 rounded-md px-3 text-[15px] pointer-coarse:min-h-11";

/** Satu menu sidebar. Saat diciutkan, nama tetap terbaca dan tampil sebagai tooltip. */
export function SidebarLink({
  item,
  href,
  active,
  collapsed = false,
  onNavigate,
}: {
  item: NavItem;
  href: string;
  active: boolean;
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const Icon = item.icon;
  const link = (
    <Link
      href={href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        sidebarItem,
        "font-medium text-sidebar-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:outline-sidebar-ring",
        active &&
          "bg-sidebar-accent text-sidebar-accent-foreground shadow-[inset_3px_0_0_var(--brand)]",
      )}
    >
      <Icon aria-hidden className="size-[18px] shrink-0" />
      <span className={collapsed ? "sr-only" : undefined}>{item.label}</span>
    </Link>
  );
  if (!collapsed) return link;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{link}</TooltipTrigger>
      <TooltipContent side="right" sideOffset={6}>
        {item.label}
      </TooltipContent>
    </Tooltip>
  );
}
