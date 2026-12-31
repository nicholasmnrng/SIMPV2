import { Suspense } from "react";
import { loadAccount } from "@/features/identity/account";
import { WorkChrome, WorkChromeFallback } from "./work-chrome";

async function AccountChrome() {
  const state = await loadAccount();
  if (state.kind !== "signed-in") return <WorkChrome account={null} />;
  const { fullName, isAdmin, projects } = state.account;
  return (
    <WorkChrome
      account={{
        fullName,
        isAdmin,
        projects: projects.map(({ code, name, roles }) => ({
          code,
          name,
          roles,
        })),
      }}
    />
  );
}

/** Kerangka aplikasi database: sidebar navy, kepala halaman dan isi. */
export function WorkShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-background lg:grid lg:grid-cols-[auto_minmax(0,1fr)] lg:grid-rows-[auto_1fr]">
      <a
        href="#konten"
        className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Langsung ke konten
      </a>
      <Suspense fallback={<WorkChromeFallback />}>
        <AccountChrome />
      </Suspense>
      <main
        id="konten"
        tabIndex={-1}
        className="flex min-w-0 flex-1 flex-col outline-none lg:col-start-2"
      >
        {children}
      </main>
    </div>
  );
}
