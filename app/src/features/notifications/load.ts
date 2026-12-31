import "server-only";
import { loadAccount } from "@/features/identity/account";
import { loadVersion } from "@/features/rab/contract";
import { loadTasks, type ReportTask } from "@/features/reports/tasks";
import { createSupabaseServerClient } from "@/shared/supabase/server";
import { notificationScope } from "./scope";

export interface ProjectNotifications {
  code: string;
  name: string;
  tasks: ReportTask[];
}

export type NotificationState =
  | { kind: "unconfigured" | "signed-out" | "unavailable" }
  | {
      kind: "ok";
      userId: string;
      /** false = peran pengguna ini tidak menerima notifikasi. */
      receives: boolean;
      projects: ProjectNotifications[];
    };

/**
 * Notifikasi pengguna yang sedang masuk di semua proyek aktifnya. Dihitung dari
 * status laporan setiap kali dibaca (RLS berlaku), jadi hilang sendiri setelah
 * ditindaklanjuti dan tidak perlu disimpan.
 */
export async function loadNotifications(): Promise<NotificationState> {
  const state = await loadAccount();
  if (state.kind !== "signed-in") return state;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { kind: "unconfigured" };
  const watched = state.account.projects.flatMap((project) => {
    const scope = notificationScope(project);
    return scope ? [{ project, scope }] : [];
  });
  const loaded = await Promise.all(
    watched.map(async ({ project, scope }) => {
      const { today } = project;
      const version = await loadVersion(supabase, project.id, { date: today });
      if (version === undefined) return null;
      const start = version?.start_date;
      const end = version?.end_date;
      const tasks =
        start && end && start <= today
          ? await loadTasks(supabase, project.id, scope, {
              from: start,
              to: end < today ? end : today,
            })
          : [];
      return tasks && { code: project.code, name: project.name, tasks };
    }),
  );
  const projects = loaded.filter((p) => p !== null);
  // Sebagian proyek gagal dibaca: jangan tampilkan jumlah yang keliru.
  if (projects.length < loaded.length) return { kind: "unavailable" };
  return {
    kind: "ok",
    userId: state.account.id,
    receives: watched.length > 0,
    projects: projects.filter((p) => p.tasks.length > 0),
  };
}
