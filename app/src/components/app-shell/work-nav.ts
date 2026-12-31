import {
  CalendarRange,
  ClipboardList,
  FilePenLine,
  FileSpreadsheet,
  FolderKanban,
  FolderOpen,
  FolderPlus,
  LayoutDashboard,
  ScrollText,
  UserCog,
  Users,
} from "lucide-react";
import type { AccountProject } from "@/features/identity/account";
import { PROJECT_ROLE_LABEL } from "@/features/identity/membership";
import { isActive, type NavItem } from "./nav-config";

/** Akun seperlunya untuk menu. */
export interface NavAccount {
  fullName: string;
  isAdmin: boolean;
  projects: Pick<AccountProject, "code" | "name" | "roles">[];
}
export type NavProject = NavAccount["projects"][number];

/** Menu di luar proyek. Segmen relatif terhadap /akun. */
const GENERAL: readonly NavItem[] = [
  { label: "Proyek saya", icon: FolderKanban, segment: "" },
];
const ADMIN: readonly NavItem[] = [
  { label: "Kelola pengguna", icon: UserCog, segment: "/pengguna" },
  { label: "Tambah proyek", icon: FolderPlus, segment: "/proyek/baru" },
];

const REPORTS: NavItem = {
  label: "Laporan",
  icon: ClipboardList,
  segment: "/laporan",
  prefix: true,
};
const DOCUMENTS: NavItem = {
  label: "Dokumen",
  icon: FolderOpen,
  segment: "/dokumen",
  prefix: true,
};
const INTERNAL: readonly NavItem[] = [
  { label: "Dashboard", icon: LayoutDashboard, segment: "/dashboard" },
  { label: "Identitas kontrak", icon: ScrollText, segment: "/kontrak" },
  { label: "RAB", icon: FileSpreadsheet, segment: "/rab" },
  { label: "Jadwal", icon: CalendarRange, segment: "/jadwal" },
  { label: "CCO & Addendum", icon: FilePenLine, segment: "/cco" },
  REPORTS,
  DOCUMENTS,
];
const TEAM: NavItem = { label: "Tim proyek", icon: Users, segment: "" };
const OWNER: readonly NavItem[] = [
  { label: "Ringkasan resmi", icon: LayoutDashboard, segment: "/dashboard" },
  REPORTS,
  DOCUMENTS,
];

export const ACCOUNT_BASE = "/akun";
export const projectBase = (code: string) =>
  `/akun/proyek/${encodeURIComponent(code)}`;

export const generalNav = (isAdmin: boolean): readonly NavItem[] =>
  isAdmin ? [...GENERAL, ...ADMIN] : GENERAL;

/**
 * Menu proyek menurut peran aktif (PRD 03, UX-03). Hanya tampilan: hak akses
 * tetap diperiksa database di setiap halaman.
 */
export function projectNav(
  isAdmin: boolean,
  roles: NavProject["roles"],
): readonly NavItem[] {
  if (isAdmin || roles.some((r) => r.role === "team_leader"))
    return [...INTERNAL, TEAM];
  return roles.some((r) => r.role !== "owner") ? INTERNAL : OWNER;
}

/** "Inspector (PIC)", "Administrator". */
export function roleText(isAdmin: boolean, project: NavProject | null): string {
  return [
    ...(isAdmin ? ["Administrator"] : []),
    ...(project?.roles ?? []).map(
      (r) => `${PROJECT_ROLE_LABEL[r.role]}${r.isPic ? " (PIC)" : ""}`,
    ),
  ].join(", ");
}

/** Proyek pada alamat ini, bila termasuk proyek pengguna. */
export function projectAt(
  account: NavAccount,
  pathname: string,
): NavProject | null {
  return (
    account.projects.find((p) => {
      const base = projectBase(p.code);
      return pathname === base || pathname.startsWith(`${base}/`);
    }) ?? null
  );
}

/** Nama bagian yang sedang dibuka, untuk kepala halaman. */
export function sectionTitle(account: NavAccount, pathname: string): string {
  if (pathname === "/akun/notifikasi") return "Notifikasi";
  const project = projectAt(account, pathname);
  const [items, base] = project
    ? [projectNav(account.isAdmin, project.roles), projectBase(project.code)]
    : [generalNav(account.isAdmin), ACCOUNT_BASE];
  return items.find((i) => isActive(i, base, pathname))?.label ?? "";
}
