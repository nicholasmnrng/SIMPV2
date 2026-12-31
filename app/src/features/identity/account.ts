import "server-only";
import { createSupabaseServerClient } from "@/shared/supabase/server";
import type { Database } from "@/shared/supabase/database.types";
import { isActiveOn, todayInZone, type ProjectRole } from "./membership";

type ProjectStatus = Database["public"]["Enums"]["project_status"];

export interface AccountProject {
  id: string;
  code: string;
  name: string;
  status: ProjectStatus;
  /** Tanggal hari ini menurut zona proyek. */
  today: string;
  /** Peran aktif pengguna hari ini (zona proyek). Kosong untuk Administrator tanpa penugasan. */
  roles: { role: ProjectRole; isPic: boolean }[];
}

export interface Account {
  id: string;
  email: string;
  fullName: string;
  isAdmin: boolean;
  projects: AccountProject[];
}

export type AccountState =
  | { kind: "unconfigured" }
  | { kind: "signed-out" }
  | { kind: "unavailable" }
  | { kind: "signed-in"; account: Account };

/**
 * Lapisan akses data akun: pengguna tervalidasi, profil dan proyek yang boleh
 * dilihat. Daftar proyek dibatasi RLS di database, bukan di sini.
 */
export async function loadAccount(): Promise<AccountState> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { kind: "unconfigured" };

  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return { kind: "signed-out" };
  const user = auth.user;

  const [profile, projects] = await Promise.all([
    supabase
      .from("profiles")
      .select("full_name, is_admin")
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("projects")
      .select(
        "id, code, name, status, timezone, project_members(role, is_pic, active_from, active_until, user_id)",
      )
      .eq("project_members.user_id", user.id)
      .order("code"),
  ]);
  if (profile.error || projects.error || !profile.data) {
    console.error("identity.loadAccount", {
      profile: profile.error?.code,
      projects: projects.error?.code,
    });
    return { kind: "unavailable" };
  }

  return {
    kind: "signed-in",
    account: {
      id: user.id,
      email: user.email ?? "",
      fullName: profile.data.full_name,
      isAdmin: profile.data.is_admin,
      projects: projects.data.map((p) => {
        const today = todayInZone(p.timezone);
        return {
          id: p.id,
          code: p.code,
          name: p.name,
          status: p.status,
          today,
          roles: p.project_members
            .filter((m) => m.user_id === user.id && isActiveOn(m, today))
            .map((m) => ({ role: m.role, isPic: m.is_pic })),
        };
      }),
    },
  };
}
