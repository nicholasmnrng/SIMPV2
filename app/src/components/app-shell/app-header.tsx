import { Suspense } from "react";
import { NotificationBell } from "@/features/notifications/components/notification-bell";
import { BrandMark } from "./brand-mark";

/** Kepala halaman akun dan halaman kerja. */
export function AppHeader() {
  return (
    <header className="flex h-14 items-center gap-3 border-b bg-card px-4">
      <BrandMark />
      <div className="leading-tight">
        <p className="text-[15px] font-semibold">SIMP 2.0</p>
        <p className="text-[12px] text-muted-foreground">Monitoring proyek</p>
      </div>
      <Suspense>
        <NotificationBell />
      </Suspense>
    </header>
  );
}
