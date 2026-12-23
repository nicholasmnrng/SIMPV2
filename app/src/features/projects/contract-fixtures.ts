import { SIM_PROJECTS } from "./sim-data";
import type { SimProject } from "./types";

/**
 * Proyek kontrak aktif sintetis yang hanya dipakai RAB & Jadwal serta CCO &
 * Addendum (tanpa dashboard, laporan atau Inspector). Formatnya sama dengan
 * proyek simulasi agar realisasi resmi, jadwal dan RAB dibangkitkan dari satu
 * sumber yang konsisten.
 *
 * Skenario U08 (PRD bagian 14): pipa HDPE C.1 berkontrak 1.000 m dijadwalkan
 * merata Mg 1–10 tanpa keterlambatan, sehingga hasil ukur yang disahkan sampai
 * Mg 5 (berakhir 20 Des 2026) tepat 500 m = 50%.
 */
export const U08_PROJECT: SimProject = {
  slug: "uji-u08-pipa-transmisi",
  code: "UJI-U08",
  name: "Simulasi U08 Jaringan Pipa Transmisi Desa Cibening (aktif)",
  location: "Desa Cibening",
  contractor: "PT Contoh Rekayasa Air (simulasi)",
  startDate: "2026-11-16",
  durationWeeks: 12,
  closedWeek: 5,
  approvedThrough: "2026-12-20",
  team: { pic: "Rina Kartika", members: [] },
  dailyHistory: [],
  items: [
    {
      group: "A. Pekerjaan Persiapan",
      code: "A.1",
      description: "Mobilisasi dan demobilisasi",
      location: "Base camp",
      unit: "ls",
      decimals: 2,
      volume: 1,
      unitPrice: 25_000_000,
      startWeek: 1,
      endWeek: 1,
      simLagWeeks: 0,
    },
    {
      group: "B. Pekerjaan Tanah",
      code: "B.1",
      description: "Galian tanah jalur pipa",
      location: "STA 0+000 – 1+000",
      unit: "m³",
      decimals: 2,
      volume: 1_800,
      unitPrice: 95_000,
      startWeek: 1,
      endWeek: 6,
      simLagWeeks: 0,
    },
    {
      group: "C. Pekerjaan Pipa",
      code: "C.1",
      description: "Pengadaan dan pemasangan pipa HDPE DN 200 PN 10",
      location: "STA 0+000 – 1+000",
      unit: "m",
      decimals: 2,
      volume: 1_000,
      unitPrice: 450_000,
      startWeek: 1,
      endWeek: 10,
      simLagWeeks: 0,
    },
    {
      group: "C. Pekerjaan Pipa",
      code: "C.2",
      description: "Uji tekanan hidrostatis pipa",
      location: "STA 0+000 – 1+000",
      unit: "m",
      decimals: 2,
      volume: 1_000,
      unitPrice: 15_000,
      startWeek: 8,
      endWeek: 11,
      simLagWeeks: 0,
    },
    {
      group: "D. Pekerjaan Pelengkap",
      code: "D.1",
      description: "Pengembalian perkerasan jalan desa",
      location: "STA 0+000 – 1+000",
      unit: "m²",
      decimals: 2,
      volume: 600,
      unitPrice: 285_000,
      startWeek: 6,
      endWeek: 12,
      simLagWeeks: 0,
    },
  ],
  queue: [],
  docs: [],
};

export const CONTRACT_FIXTURE_PROJECTS: readonly SimProject[] = [U08_PROJECT];

/** Proyek kontrak: proyek simulasi utama atau fixture kontrak. */
export function findContractProject(slug: string): SimProject | undefined {
  return (
    SIM_PROJECTS.find((p) => p.slug === slug) ??
    CONTRACT_FIXTURE_PROJECTS.find((p) => p.slug === slug)
  );
}
