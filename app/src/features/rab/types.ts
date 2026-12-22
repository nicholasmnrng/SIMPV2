export type RabKind = "kelompok" | "item";

/** Satu baris RAB. Urutan array = urutan tampil (pre-order). */
export interface RabRow {
  id: string;
  parentId: string | null;
  kind: RabKind;
  /** Segmen kode lokal: "IV", "A", "1". Kode lengkap = gabungan induk. */
  code: string;
  description: string;
  /** Hanya untuk item. Teks apa adanya agar input pengguna tidak hilang. */
  unit: string;
  volume: string;
  unitPrice: string;
}

export type RabField = "code" | "description" | "unit" | "volume" | "unitPrice";

export interface RabContract {
  status: "aktif" | "draf";
  /** Label versi, mis. "Kontrak awal • v1". */
  version: string;
  number: string;
  /** Pajak dikonfigurasi per kontrak, tidak di-hardcode di kode. */
  taxLabel: string;
  /** Tarif dalam persen sebagai teks desimal, mis. "11". */
  taxRatePct: string;
  /**
   * Nilai kontrak resmi sesuai dokumen kontrak (rupiah, teks desimal maks. 2
   * desimal). Disimpan terpisah dari hasil hitung; null = belum ditetapkan.
   * Tidak pernah dipakai untuk menghitung volume, bobot atau progres.
   */
  officialValue: string | null;
}

export interface RabProject {
  slug: string;
  code: string;
  name: string;
  contract: RabContract;
  rows: RabRow[];
}
