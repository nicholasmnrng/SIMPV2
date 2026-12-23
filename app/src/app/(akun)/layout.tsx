import { BrandMark } from "@/components/app-shell/brand-mark";

/** Tata letak halaman akun (masuk, proyek saya) di luar shell proyek. */
export default function AccountLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="flex h-14 items-center gap-3 border-b bg-card px-4">
        <BrandMark />
        <div className="leading-tight">
          <p className="text-[15px] font-semibold">SIMP 2.0</p>
          <p className="text-[12px] text-muted-foreground">Monitoring proyek</p>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 py-6 sm:py-10">
        {children}
      </main>
    </div>
  );
}
