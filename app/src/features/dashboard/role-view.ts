import type { AccountProject } from "@/features/identity/account";

/** Tampilan dashboard sesuai peran aktif pada proyek (PRD 03, UX-01–UX-03). */
export type DashboardRole = "tim" | "inspector" | "owner";

/** Engineer tanpa peran pemutus: antrean pemeriksaan teknis dan catatan (UX-03). */
export const isTechnicalReviewer = (
  isAdmin: boolean,
  roles: AccountProject["roles"],
) =>
  !isAdmin &&
  roles.some((r) => r.role === "engineer") &&
  !roles.some((r) => r.role === "team_leader");

/**
 * Orang dengan beberapa peran memakai tampilan dengan tugas terluas. Pemilihan
 * ini hanya soal tampilan; hak data tetap diperiksa database.
 */
export function dashboardRole(
  isAdmin: boolean,
  roles: AccountProject["roles"],
): DashboardRole {
  const has = (role: AccountProject["roles"][number]["role"]) =>
    roles.some((r) => r.role === role);
  if (isAdmin || has("team_leader") || has("engineer")) return "tim";
  return has("inspector") ? "inspector" : "owner";
}
