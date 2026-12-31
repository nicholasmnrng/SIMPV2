import { AppHeader } from "@/components/app-shell/app-header";

/** Tata letak lebar untuk tabel kerja (RAB) di luar shell simulasi. */
export default function WorkLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <AppHeader />
      <main className="mx-auto flex w-full max-w-[1920px] flex-1 flex-col px-3 py-3 sm:px-4 lg:px-6 lg:py-4">
        {children}
      </main>
    </div>
  );
}
