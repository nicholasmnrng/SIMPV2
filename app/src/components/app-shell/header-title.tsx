"use client";

import { usePathname } from "next/navigation";
import { pageTitle } from "./nav-config";

export function HeaderTitle() {
  return (
    <p className="hidden text-[15px] font-medium text-muted-foreground lg:block">
      {pageTitle(usePathname())}
    </p>
  );
}
