import { CONTRACT_FIXTURE_PROJECTS } from "@/features/projects/contract-fixtures";
import { SIM_PROJECTS } from "@/features/projects/sim-data";
import type { SimProject } from "@/features/projects/types";
import { toRoman } from "./calc";
import { decimalText, PRICE_DP, VOLUME_DP } from "./decimal";
import type { RabContract, RabProject, RabRow } from "./types";

/**
 * Konfigurasi kontrak simulasi per proyek. Tarif pajak dan nilai kontrak
 * resmi (sesuai dokumen) adalah data kontrak, bukan konstanta atau hasil
 * pembulatan kode. Nilai resmi sintetis sengaja mencakup tiga kasus
 * rekonsiliasi: sama, lebih kecil dan lebih besar dari hasil hitung.
 */
const CONTRACTS: Record<string, Omit<RabContract, "status">> = {
  "spam-zona-timur": {
    version: "Kontrak awal • v1",
    number: "SIM/014/PPK-AM/VII/2026",
    taxLabel: "PPN",
    taxRatePct: "11",
    // Sama dengan hasil hitung (selisih nol).
    officialValue: "6.115.944.600",
  },
  "lab-terpadu-blok-c": {
    version: "Kontrak awal • v1",
    number: "SIM/021/PPK-GD/VIII/2026",
    taxLabel: "PPN",
    taxRatePct: "11",
    // Lebih kecil Rp250 dari hasil hitung 2.159.588.250.
    officialValue: "2.159.588.000",
  },
  "jalan-mekarwangi-ruas-3": {
    version: "Kontrak awal • v1",
    number: "SIM/033/PPK-JL/XI/2026",
    taxLabel: "PPN",
    taxRatePct: "11",
    // Lebih besar Rp34.000 dari hasil hitung 2.043.066.000.
    officialValue: "2.043.100.000",
  },
  // Fixture U08: versi aktif hasil revisi jadwal yang sudah berlaku (lihat
  // features/cco/seed.ts); harga dan volume sama dengan kontrak awal.
  "uji-u08-pipa-transmisi": {
    version: "Revisi jadwal 1 • v2",
    number: "SIM/041/PPK-AB/XI/2026",
    taxLabel: "PPN",
    taxRatePct: "11",
    officialValue: "923.520.000",
  },
};

/** RAB kontrak aktif dibentuk dari item proyek simulasi yang sama dengan dashboard dan laporan. */
export function rabFromSimProject(p: SimProject): RabProject {
  const rows: RabRow[] = [];
  const groupIds = new Map<string, string>();
  for (const it of p.items) {
    let gid = groupIds.get(it.group);
    if (!gid) {
      const m = /^([^.\s]+)\.\s*(.*)$/.exec(it.group);
      gid = `${p.slug}:g:${m?.[1] ?? it.group}`;
      groupIds.set(it.group, gid);
      rows.push({
        id: gid,
        parentId: null,
        kind: "kelompok",
        code: m?.[1] ?? it.group,
        description: m?.[2] ?? it.group,
        unit: "",
        volume: "",
        unitPrice: "",
      });
    }
    rows.push({
      id: `${p.slug}:i:${it.code}`,
      parentId: gid,
      kind: "item",
      code: it.code.split(".").at(-1) ?? it.code,
      description: it.description,
      unit: it.unit,
      volume: decimalText(it.volume, VOLUME_DP),
      unitPrice: decimalText(it.unitPrice, PRICE_DP),
    });
  }
  const contract = CONTRACTS[p.slug] ?? {
    version: "Kontrak awal • v1",
    number: "-",
    taxLabel: "PPN",
    taxRatePct: "0",
    officialValue: null,
  };
  return {
    slug: p.slug,
    code: p.code,
    name: p.name,
    contract: { ...contract, status: "aktif" },
    rows,
  };
}

type Spec = [code: string, desc: string, children: (Spec | ItemSpec)[]];
type ItemSpec = [desc: string, unit: string, volume: string, price: string];

function buildRows(prefix: string, specs: Spec[]): RabRow[] {
  const rows: RabRow[] = [];
  const walk = (s: Spec, parentId: string | null) => {
    const id = `${prefix}:${parentId ? `${parentId.split(":").at(-1)}.` : ""}${s[0]}`;
    rows.push({
      id,
      parentId,
      kind: "kelompok",
      code: s[0],
      description: s[1],
      unit: "",
      volume: "",
      unitPrice: "",
    });
    let n = 0;
    for (const c of s[2]) {
      if (c.length === 3) walk(c as Spec, id);
      else {
        n++;
        const [desc, unit, volume, price] = c as ItemSpec;
        rows.push({
          id: `${id}.${n}`,
          parentId: id,
          kind: "item",
          code: String(n),
          description: desc,
          unit,
          volume,
          unitPrice: price,
        });
      }
    }
  };
  specs.forEach((s) => walk(s, null));
  return rows;
}

/** Proyek draf 38 item, struktur mengikuti template kantor (romawi → huruf → angka). Data sintetis. */
const DRAFT_38: RabProject = {
  slug: "draf-transmisi-pipa",
  code: "PRJ-2027-002",
  name: "Pemasangan Jaringan Pipa Transmisi Air Baku Ruas Utara (draf)",
  contract: {
    status: "draf",
    version: "Draf kontrak awal",
    number: "Belum ada",
    taxLabel: "PPN",
    taxRatePct: "11",
    // Draf: nilai kontrak resmi belum ditetapkan dokumen (bukan nol).
    officialValue: null,
  },
  rows: buildRows("draf-transmisi-pipa", [
    [
      "I",
      "Pekerjaan Pendahuluan",
      [
        ["Papan nama proyek", "Bh", "1", "650.000"],
        ["Mobilisasi dan demobilisasi", "Ls", "1", "8.250.000"],
        ["Direksi keet", "Bulan", "6", "2.400.000"],
        ["Patok kayu", "Bh", "120", "18.500"],
      ],
    ],
    [
      "II",
      "Pekerjaan Tanah",
      [
        ["Galian tanah mekanis", "m³", "4.215,75", "38.750"],
        ["Timbunan tanah kembali", "m³", "3.102,4", "27.300,5"],
      ],
    ],
    [
      "III",
      "Pekerjaan Struktur",
      [
        ["Pemancangan kayu 8×8", "m'", "312", "96.000"],
        ["Beton mutu K-175", "m³", "18,375", "1.385.000"],
        ["Pembesian", "kg", "1.940,125", "17.800"],
        ["Bekisting", "m²", "96,5", "182.000"],
      ],
    ],
    [
      "IV",
      "Pekerjaan Pipa dan Aksesoris",
      [
        [
          "A",
          "Pipa Transmisi",
          [
            ["Pengadaan pipa PVC-O DN 800", "m'", "2.860", "4.125.000"],
            ["Pemasangan pipa PVC-O DN 800", "m'", "2.860", "186.500"],
            ["Pengadaan pipa baja DN 800", "m'", "420", "6.240.000"],
            ["Pemasangan pipa baja DN 800", "m'", "420", "596.000"],
            ["Pengadaan pipa baja DN 200", "m'", "36", "1.180.000"],
            ["Pemasangan pipa baja DN 200", "m'", "36", "334.000"],
            ["Pengecatan pipa", "m²", "1.056,3", "84.500"],
            ["Pengelasan sambungan", "titik", "70", "325.000"],
            ["Interkoneksi pipa", "titik", "2", "14.200.000"],
          ],
        ],
        [
          "B",
          "Aksesoris",
          [
            ["Elbow 45° baja DN 800", "Bh", "8", "10.850.000"],
            ["Elbow 22,5° baja DN 800", "Bh", "2", "4.070.000"],
            ["Elbow 11° PVC DN 800", "Bh", "6", "5.260.000"],
            ["Elbow 22° PVC DN 800", "Bh", "3", "4.675.000"],
            ["Flange baja DN 800", "Bh", "24", "4.610.000"],
            ["Flange socket DN 800", "Bh", "18", "19.570.000"],
            ["Flange adaptor DN 800", "Bh", "10", "28.920.000"],
            ["Rubber packing DN 800", "Bh", "24", "85.500"],
            ["Air valve DN 200", "Bh", "4", "18.120.000"],
            ["Flange baja DN 200", "Bh", "8", "331.500"],
            ["Tee reducer baja 800×200", "Bh", "4", "3.715.000"],
            ["Rubber packing DN 200", "Bh", "8", "11.475"],
            ["Elbow 90° baja DN 200", "Bh", "4", "87.600"],
            ["Gate valve DN 200", "Bh", "2", "6.205.000"],
            ["Street box DN 200", "Bh", "2", "177.500"],
            ["Mur baut", "set", "640", "4.610"],
            ["Klem pipa DN 800", "Bh", "33", "1.180.000"],
            ["Angkur L M20×400", "kg", "68", "425.300"],
          ],
        ],
      ],
    ],
    [
      "V",
      "Sistem Manajemen Keselamatan Konstruksi",
      [["SMKK", "Ls", "1", "16.400.000"]],
    ],
  ]),
};

/** Proyek draf 320 item untuk uji beban tabel. Data sintetis deterministik. */
function buildLoadTest(): RabProject {
  const units = ["m'", "m²", "m³", "Bh", "kg", "titik"];
  const specs: Spec[] = [];
  for (let g = 1; g <= 8; g++) {
    const subs: Spec[] = [];
    for (let s = 1; s <= 4; s++) {
      const items: ItemSpec[] = [];
      for (let i = 1; i <= 10; i++) {
        const k = (g * 31 + s * 7 + i * 13) % 97;
        items.push([
          `Pekerjaan uji ${g}.${s}.${i} segmen ${k}`,
          units[k % units.length]!,
          decimalText(((k + 3) * 12.345) / (i % 3 === 0 ? 1 : 7), VOLUME_DP),
          decimalText(15_000 + k * 1_237.5, PRICE_DP),
        ]);
      }
      subs.push([
        String.fromCharCode(64 + s),
        `Sub kelompok ${g}${String.fromCharCode(64 + s)}`,
        items,
      ]);
    }
    specs.push([toRoman(g), `Kelompok uji ${g}`, subs]);
  }
  return {
    slug: "draf-uji-320-item",
    code: "UJI-320",
    name: "Simulasi beban RAB 320 item (draf)",
    contract: { ...DRAFT_38.contract, version: "Draf uji beban" },
    rows: buildRows("draf-uji-320-item", specs),
  };
}

export const DRAFT_RAB_PROJECTS: readonly RabProject[] = [
  DRAFT_38,
  buildLoadTest(),
];

export const RAB_PROJECTS: readonly RabProject[] = [
  ...SIM_PROJECTS.map(rabFromSimProject),
  ...CONTRACT_FIXTURE_PROJECTS.map(rabFromSimProject),
  ...DRAFT_RAB_PROJECTS,
];

export function findRabProject(slug: string): RabProject | undefined {
  return RAB_PROJECTS.find((p) => p.slug === slug);
}

export function isDraftProject(slug: string): boolean {
  return DRAFT_RAB_PROJECTS.some((p) => p.slug === slug);
}

/**
 * Proyek yang hanya tersedia di RAB & Jadwal (draf dan fixture kontrak):
 * belum memiliki dashboard, laporan atau Inspector.
 */
export function isRabOnlyProject(slug: string): boolean {
  return (
    isDraftProject(slug) ||
    CONTRACT_FIXTURE_PROJECTS.some((p) => p.slug === slug)
  );
}
