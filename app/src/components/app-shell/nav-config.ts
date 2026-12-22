import {
  Camera,
  ClipboardList,
  FileSpreadsheet,
  House,
  Images,
  LayoutDashboard,
  Settings,
  UserRound,
  type LucideIcon,
} from "lucide-react";

export type SimRole = "team-leader" | "inspector";

export const ROLE_LABEL: Record<SimRole, string> = {
  "team-leader": "Team Leader",
  inspector: "Inspector",
};

export interface NavItem {
  label: string;
  icon: LucideIcon;
  /** Path relatif terhadap /proyek/[slug]. Null = belum tersedia. */
  segment: string | null;
  /** Aktif juga untuk sub-halaman. */
  prefix?: boolean;
}

/** Menu Team Leader sesuai PRD bagian 02. */
export const PROJECT_NAV: readonly NavItem[] = [
  { label: "Dashboard", icon: LayoutDashboard, segment: "" },
  {
    label: "RAB & Jadwal",
    icon: FileSpreadsheet,
    segment: "/rab",
    prefix: true,
  },
  { label: "Laporan", icon: ClipboardList, segment: null },
  { label: "Dokumentasi", icon: Images, segment: null },
  { label: "Pengaturan", icon: Settings, segment: null },
];

/** Menu Inspector (juga navigasi bawah HP). */
export const INSPECTOR_NAV: readonly NavItem[] = [
  { label: "Beranda", icon: House, segment: "/inspector" },
  {
    label: "Laporan",
    icon: ClipboardList,
    segment: "/inspector/laporan",
    prefix: true,
  },
  { label: "Foto", icon: Camera, segment: "/inspector/foto" },
  { label: "Profil", icon: UserRound, segment: "/inspector/profil" },
];

export function roleFromPath(pathname: string): SimRole {
  return /^\/proyek\/[^/]+\/inspector(\/|$)/.test(pathname)
    ? "inspector"
    : "team-leader";
}

export function navFor(role: SimRole): readonly NavItem[] {
  return role === "inspector" ? INSPECTOR_NAV : PROJECT_NAV;
}

export function isActive(
  item: NavItem,
  base: string,
  pathname: string,
): boolean {
  if (item.segment == null) return false;
  const href = `${base}${item.segment}`;
  return item.prefix
    ? pathname === href || pathname.startsWith(`${href}/`)
    : pathname === href;
}

/** Judul header per halaman. */
export function pageTitle(pathname: string): string {
  if (/\/inspector\/laporan\/[^/]+$/.test(pathname)) return "Laporan harian";
  if (/\/inspector\/laporan$/.test(pathname)) return "Laporan saya";
  if (/\/inspector\/foto$/.test(pathname)) return "Foto";
  if (/\/inspector\/profil$/.test(pathname)) return "Profil";
  if (/\/inspector$/.test(pathname)) return "Beranda Inspector";
  if (/\/periksa\//.test(pathname)) return "Periksa laporan";
  if (/\/rab$/.test(pathname)) return "RAB & Jadwal";
  return "Dashboard proyek";
}
