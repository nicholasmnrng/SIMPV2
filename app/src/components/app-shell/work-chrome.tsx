"use client";

import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { NotificationBell } from "@/features/notifications/components/notification-bell";
import { cn } from "@/lib/utils";
import { MobileNav } from "./mobile-nav";
import { isActive, type NavItem } from "./nav-config";
import { SidebarFrame, SidebarHeading } from "./sidebar-content";
import { SidebarLink } from "./sidebar-link";
import { setSidebarCollapsed, useSidebarCollapsed } from "./sidebar-state";
import {
  ACCOUNT_BASE,
  generalNav,
  type NavAccount,
  projectAt,
  projectBase,
  projectNav,
  roleText,
  sectionTitle,
} from "./work-nav";

const SIDEBAR_ID = "sidebar-utama";

function WorkMenu({
  account,
  collapsed = false,
  onNavigate,
}: {
  account: NavAccount;
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const project = projectAt(account, pathname);
  const role = roleText(account.isAdmin, project);
  const links = (items: readonly NavItem[], base: string) => (
    <ul className="flex flex-col gap-0.5">
      {items.map((item) => (
        <li key={item.label}>
          <SidebarLink
            item={item}
            href={`${base}${item.segment ?? ""}`}
            active={isActive(item, base, pathname)}
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
        </li>
      ))}
    </ul>
  );
  return (
    <SidebarFrame
      collapsed={collapsed}
      footer={
        collapsed ? null : (
          <div className="border-t border-sidebar-border px-6 py-3 leading-tight">
            <p className="text-sm font-medium break-words text-white">
              {account.fullName}
            </p>
            {role ? (
              <p className="mt-0.5 text-[12px] text-sidebar-muted">{role}</p>
            ) : null}
          </div>
        )
      }
    >
      <nav aria-label="Menu utama">
        {links(generalNav(account.isAdmin), ACCOUNT_BASE)}
      </nav>
      {project ? (
        <nav
          aria-label="Menu proyek"
          className="mt-4 border-t border-sidebar-border pt-4"
        >
          {collapsed ? null : <SidebarHeading>{project.code}</SidebarHeading>}
          {links(
            projectNav(account.isAdmin, project.roles),
            projectBase(project.code),
          )}
        </nav>
      ) : null}
    </SidebarFrame>
  );
}

const asideClass = (collapsed: boolean) =>
  cn(
    "hidden bg-sidebar lg:row-span-2 lg:block print:hidden",
    collapsed ? "w-16" : "w-[232px]",
  );
const headerClass =
  "flex h-14 items-center gap-2 border-b bg-card px-3 sm:px-4 lg:px-6 print:hidden";

/** Tempat sidebar dan kepala halaman selama akun dibaca, agar isi tidak bergeser. */
export function WorkChromeFallback() {
  const collapsed = useSidebarCollapsed();
  return (
    <>
      <aside className={asideClass(collapsed)}>
        <div className="sticky top-0 h-dvh">
          <SidebarFrame collapsed={collapsed} />
        </div>
      </aside>
      <header className={headerClass} />
    </>
  );
}

/** Sidebar, laci HP dan kepala halaman untuk pengguna yang sudah masuk. */
export function WorkChrome({ account }: { account: NavAccount | null }) {
  const collapsed = useSidebarCollapsed();
  const pathname = usePathname();
  if (!account) return <WorkChromeFallback />;
  const Icon = collapsed ? PanelLeftOpen : PanelLeftClose;
  return (
    <TooltipProvider>
      <aside id={SIDEBAR_ID} className={asideClass(collapsed)}>
        <div className="sticky top-0 h-dvh">
          <WorkMenu account={account} collapsed={collapsed} />
        </div>
      </aside>
      <header className={headerClass}>
        <MobileNav
          content={(close) => <WorkMenu account={account} onNavigate={close} />}
        />
        <Button
          variant="ghost"
          size="icon"
          className="-ml-2 hidden lg:inline-flex"
          aria-label={collapsed ? "Lebarkan menu" : "Ciutkan menu"}
          title={collapsed ? "Lebarkan menu" : "Ciutkan menu"}
          aria-expanded={!collapsed}
          aria-controls={SIDEBAR_ID}
          onClick={() => setSidebarCollapsed(!collapsed)}
        >
          <Icon aria-hidden className="size-5" />
        </Button>
        <p className="min-w-0 truncate text-[15px] font-medium text-muted-foreground">
          {sectionTitle(account, pathname)}
        </p>
        <NotificationBell />
      </header>
    </TooltipProvider>
  );
}
