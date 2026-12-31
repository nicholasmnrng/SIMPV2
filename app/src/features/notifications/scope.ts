import type { AccountProject } from "@/features/identity/account";
import type { TaskScope } from "@/features/reports/tasks";

/**
 * LH-12: PIC menerima laporan yang belum diisi atau dikirim dan permintaan
 * revisi; Team Leader menerima antrean persetujuan. Peran lain, termasuk Owner,
 * tidak menerima notifikasi. null = proyek ini tidak diperiksa.
 */
export function notificationScope(
  project: Pick<AccountProject, "status" | "roles">,
): TaskScope | null {
  if (project.status !== "aktif") return null;
  const pic = project.roles.some((r) => r.role === "inspector" && r.isPic);
  const leader = project.roles.some((r) => r.role === "team_leader");
  return pic || leader
    ? { toFill: pic, toRevise: pic, toApprove: leader }
    : null;
}
