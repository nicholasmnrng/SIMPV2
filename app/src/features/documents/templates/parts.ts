import type { DocumentSettings, Signatory } from "../settings";
import {
  columnName,
  type Picture,
  type SheetBuilder,
  type Style,
} from "../sheet";

/** Naik bila tata letak templat berubah; ikut tersimpan pada arsip terbitan. */
export const TEMPLATE_VERSION = "K5.9";

/** Data kop yang sama untuk semua templat. */
export interface DocumentHead {
  settings: DocumentSettings;
  agencyLogo: Picture | null;
  contractorLogo: Picture | null;
  projectName: string;
  location: string;
  fiscalYear: string;
  contractNo: string;
  /** Tanggal siap tampil. */
  contractDate: string;
  versionLabel: string;
  taxLabel: string;
  /** Persen berskala 4 desimal; null = belum ditetapkan. */
  taxRate: bigint | null;
  /** Rupiah berskala 2 desimal; null = belum ditetapkan. */
  officialValue: bigint | null;
  /** Ketentuan pembulatan yang menjelaskan selisih nilai resmi; null = tidak ada. */
  rounding: string | null;
  /** Tanda dokumen belum resmi ("DRAF …"); null = resmi. */
  mark: string | null;
  footer: string;
}

/**
 * Kop lembar minggu lain di berkas minggu `owner`: hanya sumber rumus "minggu
 * lalu". Kaki halaman menyebut kode dan revisi minggunya sendiri.
 */
export function supportHead(
  head: DocumentHead,
  source: { document: string; revision: number | null; owner: string },
): DocumentHead {
  const revision =
    source.revision === null ? "Belum terbit" : `R${source.revision}`;
  return {
    ...head,
    mark: `LEMBAR PENDUKUNG PERHITUNGAN ${source.owner} • BUKAN DOKUMEN RESMI`,
    footer: `${source.document} • ${revision} • Pendukung perhitungan ${source.owner}, bukan dokumen resmi`,
  };
}

export const MARK: Style = {
  size: 12,
  bold: true,
  h: "center",
  color: "C00000",
  shrink: true,
};

/** Rentang kolom untuk `n` orang dengan lebar paling seimbang. */
function spans(b: SheetBuilder, c1: number, c2: number, n: number) {
  interface Split {
    cost: number;
    cols: [number, number][];
  }
  const memo = new Map<string, Split>();
  // Jumlah kuadrat lebar terkecil = tidak ada kolom yang jauh lebih sempit.
  const best = (from: number, left: number): Split => {
    if (left === 1) return { cost: b.width(from, c2) ** 2, cols: [[from, c2]] };
    const key = `${from}:${left}`;
    let found = memo.get(key);
    if (found) return found;
    found = { cost: Infinity, cols: [] };
    for (let to = from; to <= c2 - left + 1; to++) {
      const rest = best(to + 1, left - 1);
      const cost = b.width(from, to) ** 2 + rest.cost;
      if (cost < found.cost) found = { cost, cols: [[from, to], ...rest.cols] };
    }
    memo.set(key, found);
    return found;
  };
  return best(c1, n).cols;
}

/**
 * Blok tanda tangan: keterangan, peran dan instansi per kelompok berurutan yang
 * sama, lalu nama, jabatan dan NIP per orang. Mengembalikan baris awal dan akhir.
 */
export function signatures(
  b: SheetBuilder,
  c1: number,
  c2: number,
  people: readonly Signatory[],
  size: number,
  gap = 4,
): [number, number] {
  const line = size * 1.3;
  const first = b.last + 1;
  const cols = spans(b, c1, c2, Math.max(1, people.length));
  const base: Style = { size, h: "center", wrap: true };
  const ref = (a: number, z: number, r: number) =>
    `${columnName(a)}${r}:${columnName(z)}${r}`;
  const cell = (i: number, j = i) => {
    const a = cols[i]?.[0] ?? c1;
    const z = cols[j]?.[1] ?? c2;
    return { a, z, names: [columnName(a), columnName(z)] as const };
  };
  const groups: { from: number; to: number; person: Signatory }[] = [];
  people.forEach((p, i) => {
    const g = groups.at(-1);
    if (
      g &&
      g.person.heading === p.heading &&
      g.person.role === p.role &&
      g.person.organization === p.organization
    )
      g.to = i;
    else groups.push({ from: i, to: i, person: p });
  });
  const groupRow = (pick: (p: Signatory) => string, style: Style) => {
    const height = Math.max(
      line,
      ...groups.map((g) =>
        b.heightOf(pick(g.person), ...cell(g.from, g.to).names, style),
      ),
    );
    const r = b.row(height);
    for (const g of groups) {
      const { a, z } = cell(g.from, g.to);
      b.put(ref(a, z, r), pick(g.person), style);
    }
  };
  const personRow = (pick: (p: Signatory) => string, style: Style) => {
    if (!people.some(pick)) return;
    const height = Math.max(
      line,
      ...people.map((p, i) => b.heightOf(pick(p), ...cell(i).names, style)),
    );
    const r = b.row(height);
    people.forEach((p, i) => {
      const { a, z } = cell(i);
      b.put(ref(a, z, r), pick(p), style);
    });
  };
  groupRow((p) => `${p.heading} :`, base);
  groupRow((p) => p.role, { ...base, bold: true });
  groupRow((p) => p.organization, { ...base, bold: true });
  for (let i = 0; i < gap; i++) b.row(line);
  personRow((p) => p.name || "(..............................)", {
    ...base,
    bold: true,
    underline: true,
    v: "bottom",
  });
  personRow((p) => p.position, base);
  // NIP tidak dipecah ke dua baris; hurufnya mengecil bila kolom sempit.
  if (people.some((p) => p.nip)) {
    const r = b.row(line);
    people.forEach((p, i) => {
      const { a, z } = cell(i);
      b.put(ref(a, z, r), p.nip ? `NIP. ${p.nip}` : "", {
        size,
        h: "center",
        shrink: true,
      });
    });
  }
  return [first, b.last];
}
