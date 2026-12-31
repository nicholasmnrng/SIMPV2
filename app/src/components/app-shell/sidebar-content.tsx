import { cn } from "@/lib/utils";
import { BrandMark } from "./brand-mark";
import { ProjectNav } from "./project-nav";

/** Bidang navy dengan merek di atas; dipakai sidebar laptop dan laci HP. */
export function SidebarFrame({
  collapsed = false,
  footer,
  children,
}: {
  collapsed?: boolean;
  footer?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex h-14 shrink-0 items-center gap-3 border-b border-sidebar-border px-4">
        <BrandMark />
        <div className={cn("leading-tight", collapsed && "sr-only")}>
          <p className="text-[15px] font-semibold text-white">SIMP 2.0</p>
          <p className="text-[12px] text-sidebar-muted">Monitoring proyek</p>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto px-3 py-4">{children}</div>
      {footer}
    </div>
  );
}

export function SidebarHeading({ children }: { children: React.ReactNode }) {
  return (
    <p className="px-3 pb-2 text-[12px] font-medium tracking-wide text-sidebar-muted uppercase">
      {children}
    </p>
  );
}

export function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <SidebarFrame>
      <SidebarHeading>Proyek</SidebarHeading>
      <ProjectNav onNavigate={onNavigate} />
    </SidebarFrame>
  );
}
