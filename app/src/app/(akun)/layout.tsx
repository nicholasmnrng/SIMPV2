import { AppHeader } from "@/components/app-shell/app-header";

/** Tata letak halaman akun (masuk, proyek saya) di luar shell proyek. */
export default function AccountLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <AppHeader />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 py-6 sm:py-10">
        {children}
      </main>
    </div>
  );
}
