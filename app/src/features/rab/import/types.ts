import type { RabField, RabRow } from "../types";

/** Satu temuan impor yang menunjuk sel (IM-02). */
export interface ImportIssue {
  level: "error" | "warning";
  sheet: string;
  /** Alamat sel, mis. "G27"; null bila temuan berlaku untuk sheet/berkas. */
  cell: string | null;
  /** Nilai sel seperti tertulis di Excel; null bila tidak relevan. */
  value: string | null;
  problem: string;
  hint: string;
}

export interface RabSheetResult {
  sheet: string;
  headerRow: number;
  /** Kolom Excel tiap isian, mis. { code: "B", description: "D", … }. */
  columns: Record<RabField, string>;
  rows: RabRow[];
  /** Nomor baris Excel per baris RAB (urutan sama dengan rows). */
  excelRows: number[];
  /** Nilai JUMLAH di Excel (teks desimal bertitik) untuk pembanding; null bila tidak ada. */
  excelTotal: string | null;
  excelTotalCell: string | null;
}

export interface ScheduleCheck {
  sheet: string;
  weeks: number;
  /** Jumlah pekerjaan yang targetnya diperiksa. */
  items: number;
}

/** Hasil analisis berkas; dikirim dari server ke pratinjau (dapat diserialkan). */
export interface ImportAnalysis {
  fileName: string;
  sha256: string;
  /** Sheet berformat RAB (volume dan harga) dan sheet jadwal (TS). */
  rabSheets: string[];
  scheduleSheets: string[];
  rab: RabSheetResult | null;
  schedule: ScheduleCheck | null;
  issues: ImportIssue[];
  /** Jumlah temuan sebelum dipotong untuk tampilan. */
  errorCount: number;
  warningCount: number;
}
