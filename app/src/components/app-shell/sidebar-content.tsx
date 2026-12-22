import { BrandMark } from "./brand-mark";
import { ProjectNav } from "./project-nav";

export function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex h-14 items-center gap-3 border-b border-sidebar-border px-4">
        <BrandMark />
        <div className="leading-tight">
          <p className="text-[15px] font-semibold text-white">SIMP 2.0</p>
          <p className="text-[12px] text-sidebar-muted">Monitoring proyek</p>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto px-3 py-4">
        <p className="px-3 pb-2 text-[12px] font-medium tracking-wide text-sidebar-muted uppercase">
          Proyek
        </p>
        <ProjectNav onNavigate={onNavigate} />
      </div>
    </div>
  );
}
