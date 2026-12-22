import { FlaskConical } from "lucide-react";
import type * as React from "react";
import { StatusBadge } from "@/components/ui/status-badge";
import { BottomNav } from "./bottom-nav";
import { BrandMark } from "./brand-mark";
import { HeaderTitle } from "./header-title";
import { MobileNav } from "./mobile-nav";
import { RoleSwitcher } from "./role-switcher";
import { SidebarContent } from "./sidebar-content";

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[232px_minmax(0,1fr)]">
      <a
        href="#konten"
        className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Langsung ke konten
      </a>
      <aside className="hidden bg-sidebar lg:block">
        <div className="sticky top-0 h-dvh">
          <SidebarContent />
        </div>
      </aside>
      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 sm:px-4 lg:px-6">
          <MobileNav />
          <div className="flex items-center gap-2 lg:hidden">
            <BrandMark className="size-7" />
            <span className="hidden text-[15px] font-semibold whitespace-nowrap min-[400px]:inline">
              SIMP 2.0
            </span>
          </div>
          <HeaderTitle />
          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <StatusBadge tone="warning" icon={FlaskConical}>
              <span className="hidden sm:inline">Data simulasi</span>
              <span className="sm:hidden">Simulasi</span>
            </StatusBadge>
            <RoleSwitcher />
          </div>
        </header>
        <main id="konten" tabIndex={-1} className="flex-1 outline-none">
          {children}
        </main>
        <BottomNav />
      </div>
    </div>
  );
}
