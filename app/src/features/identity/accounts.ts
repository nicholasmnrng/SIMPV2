import "server-only";
import { createSupabaseAdminClient } from "@/shared/supabase/admin";
import { createSupabaseServerClient } from "@/shared/supabase/server";

export interface AccountRow {
  id: string;
  fullName: string;
  email: string;
  isAdmin: boolean;
  createdAt: string;
}

type Gate =
  | { kind: "unconfigured" }
  | { kind: "signed-out" }
  | { kind: "forbidden" }
  | { kind: "unavailable" };

export type AccountsState = Gate | { kind: "ok"; accounts: AccountRow[] };

/**
 * Pemanggil harus Administrator (diperiksa lewat sesinya sendiri dan RLS)
 * sebelum klien peran layanan dipakai.
 */
export async function requireAdmin(): Promise<
  Gate | { kind: "admin"; userId: string }
> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { kind: "unconfigured" };
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { kind: "signed-out" };
  const { data, error } = await supabase.rpc("is_admin");
  if (error) {
    console.error("identity.requireAdmin", error.code);
    return { kind: "unavailable" };
  }
  return data ? { kind: "admin", userId: auth.user.id } : { kind: "forbidden" };
}

export async function loadAccounts(): Promise<AccountsState> {
  const gate = await requireAdmin();
  if (gate.kind !== "admin") return gate;
  const admin = createSupabaseAdminClient();
  if (!admin) return { kind: "unconfigured" };

  const [users, profiles] = await Promise.all([
    admin.auth.admin.listUsers({ page: 1, perPage: 500 }),
    admin.from("profiles").select("id, full_name, is_admin"),
  ]);
  if (users.error || profiles.error) {
    console.error("identity.loadAccounts", {
      users: users.error?.code,
      profiles: profiles.error?.code,
    });
    return { kind: "unavailable" };
  }
  const byId = new Map(profiles.data.map((p) => [p.id, p]));
  return {
    kind: "ok",
    accounts: users.data.users
      .map((u) => ({
        id: u.id,
        fullName: byId.get(u.id)?.full_name ?? "—",
        email: u.email ?? "",
        isAdmin: byId.get(u.id)?.is_admin ?? false,
        createdAt: u.created_at,
      }))
      .sort((a, b) => a.fullName.localeCompare(b.fullName, "id")),
  };
}
