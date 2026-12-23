import type { RabContract, RabRow } from "@/features/rab/types";
import type { ScheduleEntries } from "@/features/schedule/engine";

/**
 * Jenis dokumen (PRD CC-02): usulan perubahan pekerjaan (CCO), pencatatan
 * addendum yang telah disahkan, atau revisi jadwal saja.
 */
export type ChangeKind = "cco" | "addendum" | "jadwal";

/**
 * Status dokumen, terpisah dari keberlakuan kontrak. Tidak ada status
 * persetujuan organisasi (belum ditetapkan PRD; K1/K4).
 * - draf: sedang disusun, dapat diubah.
 * - usulan: usulan CCO tercatat (hanya baca); berlaku setelah ada addendum.
 * - disahkan: dokumen pengesahan tercatat (hanya baca); siap diaktivasi bila lolos pemeriksaan.
 */
export type DocumentStatus = "draf" | "usulan" | "disahkan";

/** Keberlakuan, diturunkan dari aktivasi dan tanggal berlaku terhadap hari ini. */
export type ChangePhase =
  "draf" | "usulan" | "disahkan" | "terjadwal" | "berlaku" | "riwayat";

/** Perubahan satu item lama. Teks apa adanya agar input pengguna tidak hilang. "" = tidak berubah. */
export interface ItemEdit {
  add: string;
  reduce: string;
  price: string;
  removed: boolean;
}

/** Dasar versi saat draf dibuat (salinan tetap, tidak ikut berubah). */
export interface VersionBase {
  label: string;
  /** Tanggal berlaku versi dasar. */
  effectiveDate: string;
  rows: RabRow[];
  contract: Omit<RabContract, "status" | "version">;
  start: string;
  durationDays: number;
  /** Jadwal versi dasar (proporsi progres item). */
  schedule: ScheduleEntries;
}

export interface ContractChange {
  id: string;
  slug: string;
  kind: ChangeKind;
  number: string;
  docDate: string;
  effectiveDate: string;
  reason: string;
  /** Referensi dokumen pendukung simulasi (nama berkas). */
  supportDoc: string;
  /** Dokumen pengesahan simulasi; "" = belum ada. */
  approvalDoc: string;
  /** Durasi baru dalam hari kalender; "" = tetap. */
  durationDays: string;
  /** Nilai kontrak resmi dokumen versi baru (rupiah); "" = belum ditetapkan. */
  officialValue: string;
  base: VersionBase;
  edits: Record<string, ItemEdit>;
  added: RabRow[];
  status: DocumentStatus;
  /** Waktu aktivasi simulasi; null = belum diaktivasi. */
  activatedAt: string | null;
  /** Label versi kontrak yang dihasilkan, mis. "Addendum 1 • v3". */
  versionLabel: string;
  /** Usulan CCO asal (untuk addendum yang dicatat dari usulan). */
  sourceId: string | null;
  /** Jadwal awal versi ini bila berbeda dari jadwal dasar (data simulasi). */
  scheduleSeed?: ScheduleEntries;
  createdAt: string;
  updatedAt: string;
}
