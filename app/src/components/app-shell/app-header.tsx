import { BrandMark } from "./brand-mark";

/** Kepala halaman masuk. */
export function AppHeader() {
  return (
    <header className="flex h-14 items-center gap-3 border-b bg-card px-4">
      <BrandMark />
      <div className="leading-tight">
        <p className="text-[15px] font-semibold">SIMP 2.0</p>
        <p className="text-[12px] text-muted-foreground">Monitoring proyek</p>
      </div>
    </header>
  );
}
