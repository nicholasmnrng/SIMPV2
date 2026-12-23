import type { Database } from "@/shared/supabase/database.types";

export type ProjectRole = Database["public"]["Enums"]["project_role"];

export const PROJECT_ROLE_LABEL: Record<ProjectRole, string> = {
  team_leader: "Team Leader",
  inspector: "Inspector",
  engineer: "Engineer",
  owner: "Owner",
};

export interface MembershipPeriod {
  active_from: string;
  active_until: string | null;
}

/** Tanggal hari ini (YYYY-MM-DD) menurut zona proyek. */
export function todayInZone(timeZone: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/**
 * Keanggotaan aktif bila tanggal berada dalam periode inklusif. Sama dengan
 * public.has_project_role di database; dipakai untuk tampilan saja, hak akses
 * tetap ditentukan RLS.
 */
export function isActiveOn(m: MembershipPeriod, date: string): boolean {
  return (
    m.active_from <= date && (m.active_until == null || date <= m.active_until)
  );
}

export type MembershipState = "aktif" | "mendatang" | "berakhir";

/** Keadaan penugasan pada tanggal tertentu, untuk label daftar tim. */
export function membershipState(
  m: MembershipPeriod,
  date: string,
): MembershipState {
  if (date < m.active_from) return "mendatang";
  return isActiveOn(m, date) ? "aktif" : "berakhir";
}
