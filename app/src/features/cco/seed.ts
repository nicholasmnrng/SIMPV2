/**
 * Contoh perubahan kontrak sintetis per proyek. Mencakup: usulan CCO (proyek
 * Zona Timur), revisi jadwal yang sudah berlaku, addendum disahkan dengan
 * tanggal berlaku mendatang (U08: 1.000 → 1.200 m) dan draf yang berkonflik
 * dengan realisasi (U08: 450 m). Proyek lain sengaja tanpa perubahan.
 */
import { U08_PROJECT } from "@/features/projects/contract-fixtures";
import { findRabProject } from "@/features/rab/data";
import { initialSchedule } from "@/features/schedule/data";
import {
  evenCells,
  type Schedule,
  serializeSchedule,
} from "@/features/schedule/engine";
import { baseFromProject } from "./data";
import { EMPTY_EDIT } from "./engine";
import type { ContractChange, ItemEdit } from "./types";

const SEED_TIME = "2026-12-01T08:00:00+07:00";

const edit = (e: Partial<ItemEdit>): ItemEdit => ({ ...EMPTY_EDIT, ...e });

function spamSeeds(): ContractChange[] {
  const slug = "spam-zona-timur";
  const project = findRabProject(slug);
  const base = project && baseFromProject(project, "2026-07-06");
  if (!project || !base) return [];
  const i = (code: string) => `${slug}:i:${code}`;
  return [
    {
      id: `${slug}:cco-01`,
      slug,
      kind: "cco",
      number: "CCO-01/PPK-AM/XII/2026",
      docDate: "2026-12-10",
      effectiveDate: "2027-01-04",
      reason:
        "Penambahan jaringan distribusi Gang Melati dan 60 sambungan rumah hasil pendataan ulang, serta penyesuaian harga pengembalian perkerasan.",
      supportDoc: "BA-07 Pemeriksaan lapangan Gang Melati (simulasi).pdf",
      approvalDoc: "",
      durationDays: "224",
      officialValue: "",
      base,
      edits: {
        [i("C.1")]: edit({ add: "240" }),
        [i("C.4")]: edit({ add: "60" }),
        [i("E.1")]: edit({ price: "298.500" }),
      },
      added: [
        {
          id: `${slug}:n:cco01-c5`,
          parentId: `${slug}:g:C`,
          kind: "item",
          code: "5",
          description: "Pengadaan dan pemasangan pipa HDPE DN 63 Gang Melati",
          unit: "m",
          volume: "380",
          unitPrice: "168.000",
        },
      ],
      status: "usulan",
      activatedAt: null,
      versionLabel: "Usulan CCO-01",
      sourceId: null,
      createdAt: SEED_TIME,
      updatedAt: "2026-12-10T15:00:00+07:00",
    },
  ];
}

function u08Seeds(): ContractChange[] {
  const slug = U08_PROJECT.slug;
  const project = findRabProject(slug);
  if (!project) return [];
  const ids = project.rows.map((r) => r.id);
  const i = (code: string) => `${slug}:i:${code}`;
  // Jadwal kontrak awal (v1) sebelum revisi: pipa dipasang Mg 1–8.
  const v1: Schedule = new Map([
    [i("A.1"), evenCells(1, 1)],
    [i("B.1"), evenCells(1, 5)],
    [i("C.1"), evenCells(1, 8)],
    [i("C.2"), evenCells(7, 10)],
    [i("D.1"), evenCells(5, 12)],
  ]);
  const current = serializeSchedule(initialSchedule(slug, ids));
  const v1Base = baseFromProject(
    {
      ...project,
      contract: { ...project.contract, version: "Kontrak awal • v1" },
    },
    U08_PROJECT.startDate,
    serializeSchedule(v1),
  );
  const v2Base = baseFromProject(project, "2026-11-30", current);
  if (!v1Base || !v2Base) return [];
  return [
    {
      id: `${slug}:rj-01`,
      slug,
      kind: "jadwal",
      number: "RJ-01/PPK-AB/XI/2026",
      docDate: "2026-11-25",
      effectiveDate: "2026-11-30",
      reason:
        "Izin galian jalan desa terbit bertahap; pemasangan pipa diperpanjang sampai Mg 10 dan pengembalian perkerasan mengikuti.",
      supportDoc: "Surat izin galian Desa Cibening (simulasi).pdf",
      approvalDoc: "BA Revisi Jadwal RJ-01 (simulasi)",
      durationDays: "",
      officialValue: "",
      base: v1Base,
      edits: {},
      added: [],
      status: "disahkan",
      activatedAt: "2026-11-27T09:00:00+07:00",
      versionLabel: "Revisi jadwal 1 • v2",
      sourceId: null,
      scheduleSeed: current,
      createdAt: "2026-11-25T08:00:00+07:00",
      updatedAt: "2026-11-27T09:00:00+07:00",
    },
    {
      id: `${slug}:add-01`,
      slug,
      kind: "addendum",
      number: "01/ADD/PPK-AB/XII/2026",
      docDate: "2026-12-18",
      effectiveDate: "2027-01-04",
      reason:
        "Perpanjangan jalur pipa HDPE 200 m ke Dusun Sukaresmi sesuai hasil pengukuran ulang.",
      supportDoc: "Gambar perpanjangan jalur DSN-SR-02 (simulasi).pdf",
      approvalDoc: "Addendum 01/ADD/PPK-AB/XII/2026 (simulasi)",
      durationDays: "98",
      officialValue: "",
      base: v2Base,
      edits: { [i("C.1")]: edit({ add: "200" }) },
      added: [],
      status: "disahkan",
      activatedAt: null,
      versionLabel: "Addendum 1 • v3",
      sourceId: null,
      createdAt: "2026-12-12T10:00:00+07:00",
      updatedAt: "2026-12-18T14:00:00+07:00",
    },
    {
      id: `${slug}:add-02`,
      slug,
      kind: "addendum",
      number: "02/ADD/PPK-AB/XII/2026",
      docDate: "2026-12-21",
      effectiveDate: "2027-01-11",
      reason:
        "Usulan pemangkasan jalur pipa karena sebagian ruas dialihkan ke proyek kabupaten.",
      supportDoc: "",
      approvalDoc: "",
      durationDays: "",
      officialValue: "",
      base: v2Base,
      edits: { [i("C.1")]: edit({ reduce: "550" }) },
      added: [],
      status: "draf",
      activatedAt: null,
      versionLabel: "Addendum 2 • v4",
      sourceId: null,
      createdAt: "2026-12-21T09:00:00+07:00",
      updatedAt: "2026-12-21T09:30:00+07:00",
    },
  ];
}

let cache: Record<string, ContractChange[]> | null = null;

/** Perubahan contoh per proyek (dibangun sekali). */
export function seedChanges(slug: string): ContractChange[] {
  if (!cache) {
    cache = {};
    for (const c of [...spamSeeds(), ...u08Seeds()])
      (cache[c.slug] ??= []).push(c);
  }
  return cache[slug] ?? [];
}
