import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { TaskPanel } from "@/features/reports/components/task-panel";
import { loadNotifications } from "../load";

/** LH-12: pekerjaan yang menunggu pengguna ini, per proyek. */
export async function NotificationsView() {
  const state = await loadNotifications();
  if (state.kind === "signed-out") redirect("/masuk");
  return (
    <div className="flex flex-col gap-4">
      <div>
        <Link
          href="/akun"
          className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          <ChevronLeft aria-hidden className="size-4" />
          Proyek saya
        </Link>
        <h1 className="text-lg font-semibold">Notifikasi</h1>
      </div>
      {state.kind !== "ok" ? (
        <p role="alert" className="rounded-lg border bg-card px-4 py-5 text-sm">
          Notifikasi belum dapat dimuat. Muat ulang halaman untuk mencoba lagi.
        </p>
      ) : state.projects.length === 0 ? (
        <p className="rounded-lg border bg-card px-4 py-5 text-sm text-muted-foreground">
          Tidak ada yang perlu ditindaklanjuti.
        </p>
      ) : (
        state.projects.map((p) => (
          <TaskPanel
            key={p.code}
            id={`notifikasi-${p.code}`}
            title={p.name}
            tasks={p.tasks}
            base={`/akun/proyek/${encodeURIComponent(p.code)}/laporan`}
          />
        ))
      )}
    </div>
  );
}
