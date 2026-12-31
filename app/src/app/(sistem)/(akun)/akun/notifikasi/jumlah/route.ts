import { loadNotifications } from "@/features/notifications/load";

/** Jumlah untuk lonceng di kepala halaman; null = peran tanpa notifikasi. */
export async function GET() {
  const state = await loadNotifications();
  const headers = { "Cache-Control": "private, no-store" };
  if (state.kind !== "ok")
    return Response.json(
      { error: state.kind },
      { status: state.kind === "signed-out" ? 401 : 503, headers },
    );
  const count = state.projects.reduce((n, p) => n + p.tasks.length, 0);
  return Response.json(
    { user: state.userId, count: state.receives ? count : null },
    { headers },
  );
}
