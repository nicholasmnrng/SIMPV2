import { WORKFORCE_ROLES } from "@/config/workforce";
import type { DailyReport } from "@/features/reports/types";
import { cellLine } from "../metrics";
import {
  type CellValue,
  columnName,
  num,
  type Picture,
  type Sheet,
  SheetBuilder,
  type Style,
} from "../sheet";
import type { DocumentHead } from "./parts";

/*
 * EX-01 • Rekap lainnya: tenaga kerja, material, kendala dan foto dari laporan
 * harian yang disetujui. Terpisah dari formulir baku dan selalu menyebut rentang
 * tanggal serta sumbernya.
 */

export interface AttachmentPhoto {
  picture: Picture | null;
  date: string;
  item: string;
  location: string;
  caption: string;
}

export interface AttachmentInput {
  head: Pick<DocumentHead, "projectName" | "footer">;
  /** "1–31 Juli 2026". */
  range: string;
  source: string;
  /** Laporan disetujui urut tanggal, dengan tanggal siap tampil. */
  reports: { date: string; report: DailyReport }[];
  photos: AttachmentPhoto[];
}

const GRAY = "D9D9D9";
const all: Style = { top: "thin", right: "thin", bottom: "thin", left: "thin" };
const th: Style = {
  ...all,
  size: 10,
  bold: true,
  h: "center",
  wrap: true,
  fill: GRAY,
};
/** Excel membatasi tinggi baris 409 poin; isi yang lebih panjang berlanjut. */
const MAX_ROW = 300;
const td: Style = { ...all, size: 10, wrap: true, v: "top" };

/** Lembar dengan judul, proyek, rentang dan sumber. */
function page(
  input: AttachmentInput,
  name: string,
  title: string,
  cols: number[],
  landscape: boolean,
) {
  const b = new SheetBuilder(name, cols, {
    landscape,
    scale: 100,
    margins: [0.5, 0.4, 0.5, 0.5],
    centered: true,
    footer: input.head.footer,
  });
  const width = (landscape ? 841.89 : 595.28) - 0.9 * 72;
  b.sheet.print.scale = Math.min(
    100,
    // Cadangan 3%: kolom terakhir tidak boleh pindah halaman di Excel.
    Math.floor((width / b.width(1, cols.length)) * 97),
  );
  const end = columnName(cols.length);
  const line = (value: string, style: Style) => {
    const r = b.row(b.heightOf(value, "A", end, style) + 1);
    b.put(`A${r}:${end}${r}`, value, { ...style, wrap: true });
  };
  line(title, { size: 14, bold: true, h: "center" });
  line(input.head.projectName, { size: 11, bold: true, h: "center" });
  line(`Periode ${input.range}`, { size: 10, h: "center" });
  line(input.source, { size: 9, h: "center" });
  b.row(6);
  return { b, end };
}

/** Teks panjang dibagi ke baris lanjutan; kolom pertama diulang sebagai penanda. */
function continued(b: SheetBuilder, values: CellValue[]): CellValue[][] {
  const limit = Math.floor((MAX_ROW - 3) / cellLine(td.size ?? 10));
  const lines = values.map((v, i) =>
    "text" in v
      ? b.lines(v.text, columnName(i + 1), columnName(i + 1), td)
      : [],
  );
  const count = Math.max(1, ...lines.map((l) => Math.ceil(l.length / limit)));
  if (count === 1) return [values];
  const [first] = values;
  const label = first && "text" in first ? first.text : "";
  return Array.from({ length: count }, (_, k) =>
    values.map((v, i): CellValue => {
      if (i === 0) return { text: k ? `${label} (lanjutan)` : label };
      const own = lines[i] ?? [];
      if (own.length <= limit) return k ? { text: "" } : v;
      return { text: own.slice(k * limit, (k + 1) * limit).join("\n") };
    }),
  );
}

function table(
  b: SheetBuilder,
  heads: string[],
  rows: CellValue[][],
  empty: string,
): Sheet {
  const end = columnName(heads.length);
  const cell = (i: number) => columnName(i + 1);
  const top = b.row(
    Math.max(16, ...heads.map((h, i) => b.heightOf(h, cell(i), cell(i), th))),
  );
  heads.forEach((h, i) => b.put(`${cell(i)}${top}`, h, th));
  for (const values of rows.flatMap((r) => continued(b, r))) {
    const r = b.row(
      Math.max(
        15,
        ...values.map((v, i) =>
          "text" in v ? b.heightOf(v.text, cell(i), cell(i), td) : 15,
        ),
      ),
    );
    values.forEach((v, i) =>
      b.put(`${cell(i)}${r}`, v, {
        ...td,
        ...("n" in v
          ? { h: "center" as const, format: { kind: "blank" as const, dp: 0 } }
          : {}),
      }),
    );
  }
  if (!rows.length) {
    const r = b.row(18);
    b.put(`A${r}:${end}${r}`, empty, { ...td, h: "center" });
  }
  return b.finish(`A1:${end}${b.last}`, [top, top]);
}

const t = (value: string): CellValue => ({ text: value || "—" });

export function attachmentSheets(input: AttachmentInput): Sheet[] {
  const { reports } = input;

  const workers = page(
    input,
    "Tenaga kerja",
    "REKAP TENAGA KERJA (orang-hari)",
    [16, ...WORKFORCE_ROLES.map(() => 11), 10],
    true,
  );
  const lastRole = columnName(WORKFORCE_ROLES.length + 1);
  const headTop = workers.b.last + 2;
  const workerRows = reports.map(({ date, report }, i): CellValue[] => {
    const counts = WORKFORCE_ROLES.map((x) =>
      BigInt(report.workforce[x.id] ?? 0),
    );
    const r = headTop + i;
    return [
      t(date),
      ...counts.map((n) => num(n, 0)),
      num(
        counts.reduce((s, n) => s + n, 0n),
        0,
        `SUM(B${r}:${lastRole}${r})`,
      ),
    ];
  });
  if (reports.length) {
    const totals = [...WORKFORCE_ROLES.map((x) => x.id), null].map((id) =>
      reports.reduce(
        (s, { report }) =>
          s +
          WORKFORCE_ROLES.reduce(
            (k, x) =>
              id === null || id === x.id
                ? k + BigInt(report.workforce[x.id] ?? 0)
                : k,
            0n,
          ),
        0n,
      ),
    );
    const until = headTop + reports.length - 1;
    workerRows.push([
      t("Jumlah"),
      ...totals.map((n, i) => {
        const c = columnName(i + 2);
        return num(n, 0, `SUM(${c}${headTop}:${c}${until})`);
      }),
    ]);
  }
  const EMPTY = "Tidak ada data pada periode ini.";
  const sheets = [
    table(
      workers.b,
      ["Tanggal", ...WORKFORCE_ROLES.map((x) => x.label), "Jumlah"],
      workerRows,
      EMPTY,
    ),
    table(
      page(
        input,
        "Material",
        "REKAP BAHAN DAN ALAT",
        [14, 34, 12, 10, 12, 30],
        false,
      ).b,
      ["Tanggal", "Bahan atau alat", "Volume", "Satuan", "Status", "Alasan"],
      reports.flatMap(({ date, report }) =>
        report.materials.map((m) => [
          t(date),
          t(m.name),
          t(m.quantity),
          t(m.unit),
          t(m.status === "ditolak" ? "Ditolak" : m.status ? "Diterima" : ""),
          t(m.reason),
        ]),
      ),
      EMPTY,
    ),
    table(
      page(input, "Kendala", "REKAP KENDALA", [14, 34, 20, 26, 34, 12], true).b,
      ["Tanggal", "Masalah", "Lokasi", "Dampak", "Penyelesaian", "Status"],
      reports.flatMap(({ date, report }) =>
        report.issues.map((x) => [
          t(date),
          t(x.problem),
          t(x.location),
          t(x.impact),
          t(x.solution),
          t(x.status === "selesai" ? "Selesai" : x.status ? "Terbuka" : ""),
        ]),
      ),
      EMPTY,
    ),
  ];

  // Foto: dua per baris dengan keterangan di bawahnya.
  const { b, end } = page(
    input,
    "Foto",
    "DOKUMENTASI FOTO",
    [44, 2, 44],
    false,
  );
  const keep: [number, number][] = [];
  for (let i = 0; i < input.photos.length; i += 2) {
    const pair = input.photos.slice(i, i + 2);
    // Jarak hanya di antara baris foto: jarak penutup dapat menjadi halaman kosong.
    if (i) b.row(8);
    const image = b.row(180);
    const notes = pair.map((p) =>
      [
        `${p.date} • ${p.item}`,
        p.location ? `Lokasi ${p.location}` : "",
        p.caption,
      ]
        .filter(Boolean)
        .join("\n"),
    );
    const note = b.row(
      Math.max(...notes.map((n) => b.heightOf(n, "A", "A", td))),
    );
    pair.forEach((p, k) => {
      const c = k ? "C" : "A";
      b.put(`${c}${image}`, p.picture ? "" : "Foto tidak dapat dimuat.", {
        ...all,
        size: 10,
        h: "center",
      })
        .picture(`${c}${image}`, p.picture)
        .put(`${c}${note}`, notes[k] ?? "", td);
    });
    keep.push([image, note]);
  }
  if (!input.photos.length) {
    const r = b.row(18);
    b.put(`A${r}:${end}${r}`, EMPTY, { ...td, h: "center" });
  }
  sheets.push(b.finish(`A1:${end}${b.last}`, null, keep));
  return sheets;
}
