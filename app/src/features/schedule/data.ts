/**
 * Data simulasi Time Schedule. Tidak mengubah data RAB: hanya menambahkan
 * kalender kontrak dan distribusi awal yang merujuk ID stabil item RAB.
 */
import { buildDashboard } from "@/features/dashboard/build-dashboard";
import { findContractProject } from "@/features/projects/contract-fixtures";
import { SIM_REFERENCE_DATE } from "@/features/projects/sim-data";
import { findRabProject } from "@/features/rab/data";
import type { CalendarInput } from "./calendar";
import {
  type Cell,
  cellsFromPercents,
  evenCells,
  type ItemCells,
  type Schedule,
} from "./engine";

/**
 * Kalender proyek draf. Draf transmisi memakai fixture Excel contoh
 * (16 Juli 2026, 150 hari kalender, 22 minggu). Uji beban: proyek panjang
 * melewati pergantian tahun.
 */
const DRAFT_CALENDARS: Record<string, CalendarInput> = {
  // Konfigurasi periode proyek mengikuti sheet TS Excel perusahaan:
  // Bulan I = Mg 1–5, II = 6–9, III = 10–13, IV = 14–17, V = 18–22.
  "draf-transmisi-pipa": {
    start: "2026-07-16",
    durationDays: 150,
    monthGrouping: { weeks: [5, 4, 4, 4, 5] },
  },
  // Proyek panjang: kelompok bulan kalender (alternatif konfigurasi).
  "draf-uji-320-item": {
    start: "2027-02-11",
    durationDays: 400,
    monthGrouping: "bulan-kalender",
  },
};

export function calendarInput(slug: string): CalendarInput | null {
  const draft = DRAFT_CALENDARS[slug];
  if (draft) return draft;
  const p = findContractProject(slug);
  if (!p) return null;
  // Proyek aktif simulasi mulai hari Senin; durasi = minggu × 7 hari kalender.
  // Tanpa konfigurasi periode: fallback "empat-minggu" (lihat calendar.ts).
  return { start: p.startDate, durationDays: p.durationWeeks * 7 };
}

const P = "draf-transmisi-pipa";
/**
 * Draf 38 item: sebagian terisi. Mencakup jadwal tidak berurutan (mobilisasi
 * 50% Mg 1 + 50% Mg 22), pecahan (1/3, 1/14), item belum lengkap (timbunan
 * 60%) dan item yang belum dijadwalkan (sebagian besar aksesoris).
 */
const DRAFT_38: [string, ItemCells][] = [
  [`${P}:I.1`, cellsFromPercents([[1, "100"]])],
  [
    `${P}:I.2`,
    cellsFromPercents([
      [1, "50"],
      [22, "50"],
    ]),
  ],
  [`${P}:I.3`, evenCells(2, 3)],
  [`${P}:I.4`, cellsFromPercents([[3, "100"]])],
  [`${P}:II.1`, evenCells(4, 17)],
  [
    `${P}:II.2`,
    cellsFromPercents([
      [18, "20"],
      [19, "20"],
      [20, "20"],
    ]),
  ],
  [`${P}:III.1`, evenCells(5, 7)],
  [`${P}:III.2`, evenCells(6, 9)],
  [`${P}:IV.A.1`, evenCells(6, 8)],
  [`${P}:IV.A.2`, evenCells(8, 16)],
  [`${P}:V.1`, cellsFromPercents([[2, "100"]])],
];

/**
 * Realisasi resmi kumulatif per minggu (persen proyek) dari hasil ukur mingguan
 * yang sudah disahkan pada simulasi dashboard. Null untuk minggu yang belum
 * disahkan; null seluruhnya bila proyek tidak punya data pengukuran (draf).
 * Progres harian sementara tidak pernah dicampur ke sini. Hanya untuk versi
 * kontrak aktif proyek yang sama: draf atau versi lain tidak pernah mengambil
 * realisasi proyek lain. Sementara (T01) bersumber dari simulasi dashboard;
 * kelak keduanya memakai sumber realisasi resmi bersama dari pengesahan mingguan.
 */
export function officialCumulative(
  slug: string,
  version: string,
  weekCount: number,
): (number | null)[] | null {
  const rab = findRabProject(slug);
  if (
    !rab ||
    rab.contract.status !== "aktif" ||
    rab.contract.version !== version
  )
    return null;
  const p = findContractProject(slug);
  if (!p) return null;
  const curve = buildDashboard(p, SIM_REFERENCE_DATE).curve;
  return Array.from({ length: weekCount }, (_, i) => {
    const pt = curve.find((c) => c.week === i + 1);
    return pt?.official ?? null;
  });
}

export function initialSchedule(
  slug: string,
  rowIds: readonly string[],
): Schedule {
  if (slug === P) return new Map(DRAFT_38);
  const p = findContractProject(slug);
  if (!p) return new Map();
  // Kontrak aktif: jadwal lengkap dari rencana simulasi yang sama dengan dashboard.
  const known = new Set(rowIds);
  const out = new Map<string, ReadonlyMap<number, Cell>>();
  for (const it of p.items) {
    const id = `${p.slug}:i:${it.code}`;
    if (known.has(id)) out.set(id, evenCells(it.startWeek, it.endWeek));
  }
  return out;
}
