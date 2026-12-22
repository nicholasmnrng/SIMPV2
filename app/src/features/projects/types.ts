export type ReportKind = "harian" | "mingguan";

export type QueueStatus =
  "menunggu-persetujuan" | "revisi-dikirim-ulang" | "menunggu-pengesahan";

export interface SimItem {
  group: string;
  code: string;
  description: string;
  location: string;
  unit: string;
  /** Jumlah desimal yang sah untuk satuan ini (unit/titik = 0). */
  decimals: number;
  volume: number;
  unitPrice: number;
  startWeek: number;
  endWeek: number;
  /**
   * Parameter simulasi realisasi: keterlambatan dalam minggu terhadap jadwal
   * (negatif = lebih cepat). Hanya dipakai untuk membangkitkan data sintetis.
   */
  simLagWeeks: number;
}

export interface QueueEntry {
  id: string;
  kind: ReportKind;
  number: string;
  /** Tanggal laporan harian, atau awal periode mingguan. */
  date: string;
  /** Akhir periode untuk laporan mingguan. */
  endDate?: string;
  author: string;
  authorRole: string;
  status: QueueStatus;
  submittedAt: string;
  summary: string;
}

export interface DocEntry {
  id: string;
  date: string;
  itemCode: string;
  location: string;
  caption: string;
  author: string;
  /** Simulasi kondisi foto yang gagal dimuat. */
  failed?: boolean;
}

export interface SimProject {
  slug: string;
  code: string;
  name: string;
  location: string;
  contractor: string;
  startDate: string;
  durationWeeks: number;
  /** Minggu terakhir yang hasil ukurnya sudah disahkan (0 = belum ada). */
  closedWeek: number;
  /** Laporan harian disetujui sampai tanggal ini (dasar progres sementara). */
  approvedThrough: string;
  items: SimItem[];
  queue: QueueEntry[];
  docs: DocEntry[];
}
