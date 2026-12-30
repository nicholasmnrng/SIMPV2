import type { DailyStatus } from "@/features/projects/types";

export type { DailyStatus };

export type Condition =
  "" | "ada-kegiatan" | "libur" | "tidak-ada-kegiatan" | "dihentikan";

export const CONDITION_LABEL: Record<Exclude<Condition, "">, string> = {
  "ada-kegiatan": "Ada kegiatan",
  libur: "Libur",
  "tidak-ada-kegiatan": "Tidak ada kegiatan",
  dihentikan: "Dihentikan sementara",
};

export type PhotoStatus = "mengunggah" | "terunggah" | "gagal";

export interface ReportPhoto {
  id: string;
  name: string;
  caption: string;
  /** Pratinjau kecil (JPEG data URL). Kosong untuk foto dari data awal simulasi. */
  dataUrl?: string;
  status: PhotoStatus;
  attempts: number;
  /** null = foto tanpa lokasi; kosong = belum diketahui atau data simulasi. */
  location?: PhotoLocation | null;
}

/** Bukti lokasi foto (keputusan pengguna 2026-12-31). */
export interface PhotoLocation {
  latitude: number;
  longitude: number;
  /** Meter; hanya dari lokasi perangkat. */
  accuracy: number | null;
  /** foto = tertulis di berkas foto; perangkat = lokasi HP saat memotret. */
  source: "foto" | "perangkat";
}

export interface Activity {
  id: string;
  itemCode: string;
  location: string;
  description: string;
  /** Teks input apa adanya (koma desimal diterima). */
  volume: string;
  author: string;
  photos: ReportPhoto[];
}

export type WeatherPeriod = "pagi" | "siang" | "sore" | "malam";
export const WEATHER_PERIODS: readonly WeatherPeriod[] = [
  "pagi",
  "siang",
  "sore",
  "malam",
];
export type WeatherCondition = "" | "baik" | "gerimis" | "hujan";

export interface WeatherEntry {
  condition: WeatherCondition;
  start: string;
  end: string;
}

export interface MaterialEntry {
  id: string;
  name: string;
  quantity: string;
  unit: string;
  status: "" | "diterima" | "ditolak";
  reason: string;
}

export interface IssueEntry {
  id: string;
  problem: string;
  location: string;
  impact: string;
  solution: string;
  status: "" | "terbuka" | "selesai";
}

export type HistoryAction =
  "dibuat" | "dikirim" | "revisi-diminta" | "dikirim-ulang" | "disetujui";

export interface HistoryEvent {
  at: string;
  actor: string;
  action: HistoryAction;
  note?: string;
}

export interface DailyReport {
  id: string;
  projectSlug: string;
  date: string;
  number: string;
  status: DailyStatus;
  pic: string;
  condition: Condition;
  conditionReason: string;
  activities: Activity[];
  workforce: Record<string, number>;
  workStart: string;
  workEnd: string;
  weather: Record<WeatherPeriod, WeatherEntry>;
  hasMaterial: boolean | null;
  materials: MaterialEntry[];
  hasIssue: boolean | null;
  issues: IssueEntry[];
  notes: string;
  revisionNote?: string;
  resubmitted: boolean;
  submittedAt?: string;
  updatedAt: string;
  history: HistoryEvent[];
}

/** Konteks item untuk satu tanggal laporan (dihitung dari data simulasi bersama). */
export interface ItemContext {
  code: string;
  description: string;
  location: string;
  unit: string;
  decimals: number;
  contractVolume: number;
  /** Realisasi tercatat sampai kemarin. */
  previousVolume: number;
}

export interface ReportIdentity {
  projectSlug: string;
  projectName: string;
  projectCode: string;
  date: string;
  number: string;
  dayNumber: number;
  weekNumber: number;
  remainingDays: number;
  pic: string;
  members: string[];
}

export interface ReportContext {
  identity: ReportIdentity;
  items: ItemContext[];
}
