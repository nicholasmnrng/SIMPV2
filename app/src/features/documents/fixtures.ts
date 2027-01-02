import type { DailyReport } from "@/features/reports/types";
import { emptyWeather, emptyWorkforce } from "@/features/reports/context";
import type { RabRow } from "@/features/rab/types";
import type { ScheduleEntries } from "@/features/schedule/engine";
import { FULL } from "@/features/schedule/engine";
import type { DocumentHead } from "./templates/parts";

/** Data sintetis untuk tes templat (U09); tidak dipakai aplikasi. */

export function sampleRows(items = 34): RabRow[] {
  const out: RabRow[] = [];
  const names = [
    "Pengadaan pipa HDPE PN 10 diameter 160 mm",
    "Galian tanah biasa sampai kedalaman 2 m",
    "Pemasangan pipa HDPE termasuk penyambungan butt fusion, uji visual dan perapian jalur",
    "Timbunan pasir padat",
    "Beton K-175 (fc' 15 MPa) dengan molen",
  ];
  for (let i = 0; i < items; i++) {
    const g = Math.floor(i / 8);
    if (i % 8 === 0)
      out.push({
        id: `g${g}`,
        parentId: null,
        kind: "kelompok",
        code: ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"][g % 8] ?? "I",
        description: `PEKERJAAN KELOMPOK ${g + 1}`,
        unit: "",
        volume: "",
        unitPrice: "",
      });
    out.push({
      id: `i${i}`,
      parentId: `g${g}`,
      kind: "item",
      code: String((i % 8) + 1),
      description: `${names[i % names.length]}`,
      unit: i % 5 === 4 ? "m³" : "m",
      volume: i % 7 === 3 ? "622,125" : String(100 + i * 3),
      unitPrice: `${(i + 1) * 12345},67`,
    });
  }
  return out;
}

/** Setiap pekerjaan terbagi rata pada empat minggu berurutan. */
export function sampleEntries(
  rows: readonly RabRow[],
  weeks: number,
): ScheduleEntries {
  const out: ScheduleEntries = {};
  rows
    .filter((r) => r.kind === "item")
    .forEach((r, i) => {
      const from = 1 + ((i * 3) % Math.max(1, weeks - 3));
      out[r.id] = Object.fromEntries(
        [0, 1, 2, 3].map((k) => [String(from + k), String(FULL / 4n)]),
      );
    });
  return out;
}

export function sampleHead(patch: Partial<DocumentHead> = {}): DocumentHead {
  const signer = (
    heading: string,
    role: string,
    organization: string,
    name: string,
    position = "",
    nip = "",
  ) => ({ heading, role, organization, name, position, nip });
  return {
    settings: {
      agency: "Pemerintah Kabupaten Contoh",
      unit: "Dinas Pekerjaan Umum Contoh",
      address: "Jl. Uji Sintetis No. 1, Kota Contoh",
      consultant: "CV Konsultan Contoh",
      contractor: "PT Kontraktor Contoh",
      activity: "Sub kegiatan pembangunan jaringan air minum",
      city: "Kota Contoh",
      agencyLogo: "",
      contractorLogo: "",
      signatories: [
        signer(
          "Disetujui Oleh",
          "Pejabat Pembuat Komitmen",
          "Dinas Contoh",
          "Nama Pejabat A",
          "",
          "000000000000000001",
        ),
        signer(
          "Diperiksa Oleh",
          "Pengendali Lapangan",
          "Dinas Contoh",
          "Nama Pengendali B",
          "Pengendali 1",
        ),
        signer(
          "Diperiksa Oleh",
          "Pengendali Lapangan",
          "Dinas Contoh",
          "Nama Pengendali C",
          "Pengendali 2",
        ),
        signer(
          "Diperiksa Oleh",
          "Konsultan Supervisi",
          "CV Konsultan Contoh",
          "Nama Konsultan D",
          "Team Leader",
        ),
        signer(
          "Dibuat Oleh",
          "Kontraktor Pelaksana",
          "PT Kontraktor Contoh",
          "Nama Direktur E",
          "Direktur",
        ),
      ],
    },
    agencyLogo: null,
    contractorLogo: null,
    projectName: "Pembangunan Jaringan Pipa Contoh Perumahan Sejahtera",
    location: "Kota Contoh",
    fiscalYear: "2026",
    contractNo: "000/UJI/2026",
    contractDate: "10 Juli 2026",
    versionLabel: "Kontrak awal",
    taxLabel: "PPN",
    taxRate: 110_000n,
    officialValue: null,
    rounding: null,
    mark: null,
    footer: "UJI-01 • sintetis",
    ...patch,
  };
}

export function sampleReport(patch: Partial<DailyReport> = {}): DailyReport {
  return {
    id: "r",
    projectSlug: "UJI-01",
    date: "2026-07-16",
    number: "LH-001",
    status: "disetujui",
    pic: "PIC Contoh",
    condition: "ada-kegiatan",
    conditionReason: "",
    activities: [
      {
        id: "a1",
        itemCode: "I.2",
        location: "Sta 0+100",
        description: "Galian dengan alat berat",
        volume: "12,5",
        author: "Inspector Contoh",
        photos: [],
      },
    ],
    workforce: {
      ...emptyWorkforce(),
      operator: 3,
      pekerja: 8,
      mandor: 1,
      drafter: 1,
    },
    workStart: "07:30",
    workEnd: "16:30",
    weather: {
      ...emptyWeather(),
      pagi: { condition: "baik", start: "", end: "" },
      siang: { condition: "gerimis", start: "12:00", end: "13:15" },
      sore: { condition: "hujan", start: "15:00", end: "16:30" },
    },
    hasMaterial: true,
    materials: [
      {
        id: "m1",
        name: "Pipa HDPE",
        quantity: "120",
        unit: "m",
        status: "diterima",
        reason: "",
      },
      {
        id: "m2",
        name: "Semen",
        quantity: "4",
        unit: "zak",
        status: "ditolak",
        reason: "kemasan basah",
      },
    ],
    hasIssue: true,
    issues: [
      {
        id: "i1",
        problem: "Air tanah tinggi",
        location: "Sta 0+100",
        impact: "Galian melambat",
        solution: "Pompa ditambah",
        status: "terbuka",
      },
    ],
    notes: "Cuaca berubah sejak siang.",
    resubmitted: false,
    updatedAt: "2026-07-16T10:00:00Z",
    history: [],
    ...patch,
  };
}
