import { BrandMark } from "@/components/app-shell/brand-mark";

/** Tata letak lebar untuk tabel kerja (RAB) di luar shell simulasi. */
export default function WorkLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="flex h-14 items-center gap-3 border-b bg-card px-4">
        <BrandMark />
        <div className="leading-tight">
          <p className="text-[15px] font-semibold">SIMP 2.0</p>
          <p className="text-[12px] text-muted-foreground">Monitoring proyek</p>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-[1920px] flex-1 flex-col px-3 py-3 sm:px-4 lg:px-6 lg:py-4">
        {children}
      </main>
    </div>
  );
}
