import {
  ClipboardList,
  FileSpreadsheet,
  Images,
  LayoutDashboard,
  Settings,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  label: string;
  icon: LucideIcon;
  /** Path relatif terhadap proyek. Null = belum tersedia pada prototipe ini. */
  segment: string | null;
}

/** Menu proyek sesuai PRD bagian 02. Hanya Dashboard yang dibangun pada T01A. */
export const PROJECT_NAV: readonly NavItem[] = [
  { label: "Dashboard", icon: LayoutDashboard, segment: "" },
  { label: "RAB & Jadwal", icon: FileSpreadsheet, segment: null },
  { label: "Laporan", icon: ClipboardList, segment: null },
  { label: "Dokumentasi", icon: Images, segment: null },
  { label: "Pengaturan", icon: Settings, segment: null },
];
