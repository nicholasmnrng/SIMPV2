/**
 * Daftar jabatan tenaga kerja harian sesuai template laporan Excel kantor
 * (PRD LH-05: subtotal manajemen dan lapangan). Tambah jabatan cukup dengan
 * menambah baris; id dipakai sebagai kunci data dan tidak boleh diubah.
 */
export type WorkforceGroup = "manajemen" | "lapangan";

export interface WorkforceRole {
  id: string;
  label: string;
  group: WorkforceGroup;
}

export const WORKFORCE_ROLES: readonly WorkforceRole[] = [
  { id: "manajemen-proyek", label: "Manajemen Proyek", group: "manajemen" },
  { id: "manager-lapangan", label: "Manager Lapangan", group: "manajemen" },
  { id: "staff-administrasi", label: "Staff Administrasi", group: "manajemen" },
  { id: "drafter", label: "Drafter", group: "manajemen" },
  { id: "surveyor", label: "Surveyor", group: "lapangan" },
  { id: "operator", label: "Operator", group: "lapangan" },
  { id: "pelaksana", label: "Pelaksana", group: "lapangan" },
  { id: "mandor", label: "Mandor", group: "lapangan" },
  { id: "tukang", label: "Tukang", group: "lapangan" },
  { id: "pekerja", label: "Pekerja", group: "lapangan" },
  { id: "flagman", label: "Flagman", group: "lapangan" },
];

export const WORKFORCE_GROUP_LABEL: Record<WorkforceGroup, string> = {
  manajemen: "Manajemen",
  lapangan: "Lapangan",
};
