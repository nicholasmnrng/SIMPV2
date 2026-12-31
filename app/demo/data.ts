/**
 * Data simulasi SIM-PIPA-01. RAB dan rencana berasal dari
 * references/SIMP-Demo-500m.xlsx; berkas ini hanya memuat realisasinya.
 * Semua nama orang, instansi dan perusahaan rekaan.
 */
export const CODE = "SIM-PIPA-01";
export const NAME = "Pemasangan Jaringan Pipa Air Bersih 500 m";
export const START = "2026-10-01";
export const END = "2026-10-31";

export const PEOPLE = {
  admin: { name: "Dian Permata", email: "demo.admin@simp.local" },
  tl: { name: "Rudi Hartanto", email: "demo.teamleader@simp.local" },
  pic: { name: "Andi Saputra", email: "demo.pic@simp.local" },
  ins: { name: "Budi Santoso", email: "demo.inspector@simp.local" },
  eng: { name: "Maya Lestari", email: "demo.engineer@simp.local" },
  owner: { name: "Hendra Wijaya", email: "demo.owner@simp.local" },
} as const;
export type Who = keyof typeof PEOPLE;
export const WHO = Object.keys(PEOPLE) as Who[];

export const IDENTITY = {
  Lokasi: "Desa Contoh, Kabupaten Simulasi",
  "Tahun anggaran": "2026",
  Instansi: "Dinas Pekerjaan Umum Kabupaten Simulasi",
  "Nomor kontrak": "SIM/PIPA/01/IX/2026",
  "Tanggal kontrak": "2026-09-28",
  "Tanggal mulai": START,
  "Tanggal selesai": END,
  "Nilai kontrak awal": "111000000",
  "Tarif PPN": "11",
  Konsultan: "CV Konsultan Simulasi",
  Kontraktor: "PT Kontraktor Simulasi",
} as const;

export const KOP = {
  "Nama instansi": "Pemerintah Kabupaten Simulasi",
  "Dinas atau unit kerja": "Dinas Pekerjaan Umum",
  "Alamat instansi": "Jalan Contoh Nomor 1, Kabupaten Simulasi",
  "Kegiatan atau sub kegiatan":
    "Pembangunan jaringan pipa air bersih (simulasi)",
  "Kota tanda tangan": "Kota Simulasi",
} as const;
export const SIGNERS = [
  "Pejabat Simulasi A",
  "Pejabat Simulasi B",
  "Pejabat Simulasi C",
  "Pejabat Simulasi D",
] as const;

/** Kode lengkap pekerjaan pada RAB. */
export const ITEMS = {
  mob: { path: "I.1", label: "Mobilisasi peralatan" },
  ukur: { path: "I.2", label: "Pengukuran jalur pipa" },
  galian: { path: "II.1", label: "Galian tanah" },
  adaan: { path: "II.2", label: "Pengadaan pipa HDPE" },
  pasang: { path: "II.3", label: "Pemasangan pipa HDPE" },
  urug: { path: "II.4", label: "Urugan kembali" },
  uji: { path: "II.5", label: "Pengujian tekanan" },
  bersih: { path: "II.6", label: "Pembersihan lokasi" },
} as const;
export type Item = keyof typeof ITEMS;

export interface Work {
  by: "pic" | "ins";
  item: Item;
  volume: string;
  location: string;
  text: string;
}
export interface Day {
  date: string;
  works: Work[];
  /** Hari nihil (LH-09). */
  stopped?: string;
  weather?: [string, string, string];
  materials?: {
    name: string;
    quantity: string;
    unit: string;
    status: "diterima" | "ditolak";
    reason?: string;
  }[];
  issues?: {
    problem: string;
    location: string;
    impact: string;
    solution: string;
    status: "terbuka" | "selesai";
  }[];
  workforce?: Record<string, number>;
  notes?: string;
}

const w = (
  by: Work["by"],
  item: Item,
  volume: string,
  location: string,
  text: string,
): Work => ({ by, item, volume, location, text });
const PIPE = "Pipa HDPE Ø 63 mm";

/** Laporan 2 Oktober diisi lewat layar (lihat seed.spec.ts). */
export const SHOWCASE = "2026-10-02";

export const DAYS: Day[] = [
  {
    date: "2026-10-01",
    works: [
      w(
        "pic",
        "mob",
        "1",
        "Gudang lapangan STA 0+000",
        "Mobilisasi alat gali, mesin sambung pipa dan stamper.",
      ),
      w(
        "ins",
        "ukur",
        "250",
        "STA 0+000 – 0+250",
        "Pengukuran dan pematokan as jalur pipa.",
      ),
    ],
    workforce: {
      surveyor: 2,
      operator: 1,
      pelaksana: 1,
      mandor: 1,
      pekerja: 4,
    },
  },
  {
    date: "2026-10-03",
    works: [
      w(
        "pic",
        "galian",
        "10",
        "STA 0+025 – 0+075",
        "Galian parit pipa lebar 0,40 m kedalaman 0,50 m.",
      ),
      w(
        "ins",
        "adaan",
        "80",
        "Gudang lapangan STA 0+000",
        "Pipa tiba dan diperiksa diameter, tebal dan tandanya.",
      ),
    ],
    materials: [{ name: PIPE, quantity: "80", unit: "m", status: "diterima" }],
  },
  {
    date: "2026-10-05",
    works: [
      w(
        "pic",
        "galian",
        "12",
        "STA 0+075 – 0+135",
        "Galian parit pipa di bahu jalan.",
      ),
    ],
  },
  {
    date: "2026-10-06",
    works: [
      w(
        "pic",
        "galian",
        "8",
        "STA 0+135 – 0+175",
        "Galian dihentikan pukul 14.30 karena hujan.",
      ),
    ],
    weather: ["baik", "baik", "hujan"],
    issues: [
      {
        problem: "Pengiriman pipa HDPE tahap 2 terlambat dari pemasok.",
        location: "Gudang lapangan STA 0+000",
        impact: "Pemasangan pipa belum dapat dimulai sesuai jadwal.",
        solution: "Kontraktor meminta pengiriman paling lambat 8 Oktober.",
        status: "terbuka",
      },
    ],
  },
  {
    date: "2026-10-07",
    works: [],
    stopped:
      "Hujan lebat sepanjang hari, parit tergenang dan pekerjaan dihentikan sementara.",
    weather: ["hujan", "hujan", "hujan"],
  },
  {
    date: "2026-10-08",
    works: [
      w(
        "pic",
        "galian",
        "10",
        "STA 0+175 – 0+225",
        "Pemompaan genangan lalu galian parit dilanjutkan.",
      ),
      w(
        "ins",
        "adaan",
        "130",
        "Gudang lapangan STA 0+000",
        "Pipa tahap 2 tiba; pipa retak dipisahkan dan dikembalikan.",
      ),
    ],
    materials: [
      { name: PIPE, quantity: "130", unit: "m", status: "diterima" },
      {
        name: PIPE,
        quantity: "6",
        unit: "m",
        status: "ditolak",
        reason: "Retak pada ujung pipa.",
      },
    ],
    issues: [
      {
        problem: "Pengiriman pipa HDPE tahap 2 terlambat dari pemasok.",
        location: "Gudang lapangan STA 0+000",
        impact: "Pemasangan pipa mundur tiga hari.",
        solution: "Pipa sudah tiba; regu pemasangan ditambah mulai 9 Oktober.",
        status: "selesai",
      },
    ],
  },
  {
    date: "2026-10-09",
    works: [
      w(
        "pic",
        "galian",
        "5",
        "STA 0+225 – 0+250",
        "Galian parit pipa dan perapian dasar galian.",
      ),
      w(
        "ins",
        "pasang",
        "40",
        "STA 0+000 – 0+040",
        "Penyambungan dan penurunan pipa ke parit.",
      ),
    ],
  },
  {
    date: "2026-10-10",
    works: [
      w(
        "pic",
        "pasang",
        "54",
        "STA 0+040 – 0+094",
        "Penyambungan dan penurunan pipa ke parit.",
      ),
      w(
        "ins",
        "urug",
        "15",
        "STA 0+000 – 0+075",
        "Urugan kembali dan pemadatan lapis demi lapis.",
      ),
    ],
  },
  {
    date: "2026-10-12",
    works: [
      w(
        "ins",
        "adaan",
        "100",
        "Gudang lapangan STA 0+000",
        "Pipa tahap 3 tiba dan lolos pemeriksaan.",
      ),
      w("pic", "galian", "10", "STA 0+250 – 0+300", "Galian parit pipa."),
      w(
        "pic",
        "pasang",
        "30",
        "STA 0+090 – 0+120",
        "Pemasangan pipa, termasuk sambungan yang belum diakui minggu lalu.",
      ),
    ],
    materials: [{ name: PIPE, quantity: "100", unit: "m", status: "diterima" }],
    notes: "Regu pemasangan ditambah untuk mengejar keterlambatan.",
  },
  {
    date: "2026-10-13",
    works: [
      w("pic", "pasang", "35", "STA 0+120 – 0+155", "Pemasangan pipa."),
      w(
        "ins",
        "urug",
        "8",
        "STA 0+075 – 0+115",
        "Urugan kembali dan pemadatan.",
      ),
    ],
  },
  {
    date: "2026-10-14",
    works: [
      w("pic", "galian", "10", "STA 0+300 – 0+350", "Galian parit pipa."),
      w("ins", "pasang", "30", "STA 0+155 – 0+185", "Pemasangan pipa."),
    ],
    weather: ["baik", "gerimis", "baik"],
  },
  {
    date: "2026-10-15",
    works: [
      w(
        "ins",
        "adaan",
        "90",
        "Gudang lapangan STA 0+000",
        "Pipa tahap 4 tiba dan lolos pemeriksaan.",
      ),
      w("pic", "pasang", "30", "STA 0+185 – 0+215", "Pemasangan pipa."),
      w(
        "ins",
        "urug",
        "9",
        "STA 0+115 – 0+160",
        "Urugan kembali dan pemadatan.",
      ),
    ],
    materials: [{ name: PIPE, quantity: "90", unit: "m", status: "diterima" }],
  },
  {
    date: "2026-10-16",
    works: [
      w("pic", "galian", "10", "STA 0+350 – 0+400", "Galian parit pipa."),
      w("ins", "pasang", "35", "STA 0+215 – 0+250", "Pemasangan pipa."),
    ],
  },
  {
    date: "2026-10-17",
    works: [
      w("pic", "galian", "5", "STA 0+400 – 0+425", "Galian parit pipa."),
      w("pic", "pasang", "30", "STA 0+250 – 0+280", "Pemasangan pipa."),
      w(
        "ins",
        "urug",
        "18",
        "STA 0+160 – 0+250",
        "Urugan kembali dan pemadatan.",
      ),
    ],
  },
  {
    date: "2026-10-19",
    works: [
      w("pic", "galian", "8", "STA 0+425 – 0+465", "Galian parit pipa."),
      w("ins", "pasang", "30", "STA 0+280 – 0+310", "Pemasangan pipa."),
      w(
        "pic",
        "urug",
        "8",
        "STA 0+250 – 0+290",
        "Urugan kembali dan pemadatan.",
      ),
    ],
  },
  {
    date: "2026-10-20",
    works: [
      w(
        "ins",
        "adaan",
        "100",
        "Gudang lapangan STA 0+000",
        "Pipa tahap akhir tiba dan lolos pemeriksaan.",
      ),
      w("pic", "pasang", "30", "STA 0+310 – 0+340", "Pemasangan pipa."),
    ],
    materials: [{ name: PIPE, quantity: "100", unit: "m", status: "diterima" }],
  },
  {
    date: "2026-10-21",
    works: [
      w(
        "pic",
        "galian",
        "7",
        "STA 0+465 – 0+500",
        "Galian parit pipa selesai.",
      ),
      w("ins", "pasang", "30", "STA 0+340 – 0+370", "Pemasangan pipa."),
      w(
        "pic",
        "urug",
        "8",
        "STA 0+290 – 0+330",
        "Urugan kembali dan pemadatan.",
      ),
    ],
  },
  {
    date: "2026-10-22",
    works: [
      w("pic", "pasang", "30", "STA 0+370 – 0+400", "Pemasangan pipa."),
      w(
        "ins",
        "urug",
        "8",
        "STA 0+330 – 0+370",
        "Urugan kembali dan pemadatan.",
      ),
    ],
    weather: ["baik", "baik", "gerimis"],
  },
  {
    date: "2026-10-23",
    works: [
      w("pic", "pasang", "30", "STA 0+400 – 0+430", "Pemasangan pipa."),
      w(
        "ins",
        "urug",
        "8",
        "STA 0+370 – 0+410",
        "Urugan kembali dan pemadatan.",
      ),
    ],
  },
  {
    date: "2026-10-24",
    works: [
      w("ins", "pasang", "20", "STA 0+430 – 0+450", "Pemasangan pipa."),
      w(
        "pic",
        "urug",
        "8",
        "STA 0+410 – 0+450",
        "Urugan kembali dan pemadatan.",
      ),
    ],
  },
  {
    date: "2026-10-26",
    works: [w("pic", "pasang", "30", "STA 0+450 – 0+480", "Pemasangan pipa.")],
  },
  {
    date: "2026-10-27",
    works: [
      w(
        "pic",
        "pasang",
        "20",
        "STA 0+480 – 0+500",
        "Pemasangan pipa selesai sampai titik akhir.",
      ),
      w(
        "ins",
        "urug",
        "5",
        "STA 0+450 – 0+475",
        "Urugan kembali dan pemadatan.",
      ),
    ],
  },
  {
    date: "2026-10-28",
    works: [
      w(
        "ins",
        "urug",
        "5",
        "STA 0+475 – 0+500",
        "Urugan kembali dan pemadatan selesai.",
      ),
    ],
  },
  {
    date: "2026-10-29",
    works: [
      w(
        "pic",
        "uji",
        "1",
        "STA 0+000 – 0+500",
        "Uji tekanan jaringan; tidak ditemukan kebocoran.",
      ),
    ],
    workforce: { pelaksana: 1, mandor: 1, tukang: 2, pekerja: 4 },
  },
  {
    date: "2026-10-30",
    works: [
      w(
        "ins",
        "bersih",
        "0.5",
        "STA 0+000 – 0+250",
        "Pembersihan sisa galian dan perapian bahu jalan.",
      ),
    ],
    workforce: { pelaksana: 1, mandor: 1, pekerja: 6 },
  },
  {
    date: "2026-10-31",
    works: [
      w(
        "ins",
        "bersih",
        "0.5",
        "STA 0+250 – 0+500",
        "Pembersihan akhir dan demobilisasi alat.",
      ),
    ],
    workforce: { pelaksana: 1, mandor: 1, pekerja: 6 },
    notes: "Seluruh pekerjaan selesai pada akhir masa kontrak.",
  },
];

/** Rentang minggu kontrak dan hasil yang wajib tercapai (persen, kumulatif). */
export const WEEKS = [
  { no: 1, from: "2026-10-01", to: "2026-10-04", plan: 15, actual: 14.5 },
  { no: 2, from: "2026-10-05", to: "2026-10-11", plan: 45, actual: 35.8 },
  { no: 3, from: "2026-10-12", to: "2026-10-18", plan: 75, actual: 68.7 },
  { no: 4, from: "2026-10-19", to: "2026-10-25", plan: 93, actual: 90.2 },
  { no: 5, from: "2026-10-26", to: "2026-10-31", plan: 100, actual: 100 },
] as const;

/** Selisih hasil ukur minggu 2: 94 m tercatat harian, 90 m diakui. */
export const WEEK2_MEASURED = {
  item: "Pemasangan pipa",
  value: "90",
  reason:
    "Hasil ukur bersama: 4 m belum tersambung sempurna, dihitung pada minggu berikutnya.",
};
