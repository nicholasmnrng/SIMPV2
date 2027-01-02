import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { buildCalendar } from "@/features/schedule/calendar";
import {
  sampleEntries,
  sampleHead,
  sampleReport,
  sampleRows,
} from "./fixtures";
import { evaluate } from "./formula.fixture";
import { toPdf } from "./pdf";
import { isInterlacedPng, readPicture } from "./picture";
import { defaultSettings, parseSettings, settingsErrors } from "./settings";
import {
  colPoints,
  type OfficeDocument,
  pageHeight,
  pagesOf,
  paperSize,
  type Sheet,
} from "./sheet";
import { attachmentSheets } from "./templates/attachments";
import { dailySheet } from "./templates/daily";
import { supportHead } from "./templates/parts";
import { progressSheet } from "./templates/progress";
import { scheduleSheets } from "./templates/schedule";
import { toXlsx } from "./xlsx";

/** U09 • Excel dan PDF berasal dari satu lembar; rumus harus menghasilkan angka yang sama. */

const rows = sampleRows();
const volumes = (k: bigint) =>
  new Map(
    rows
      .filter((r, i) => r.kind === "item" && i % 3 === 0)
      .map((r) => [r.id, k * 1_000_000n]),
  );
const week = (
  no: number,
  before: Map<string, bigint>,
  during: Map<string, bigint>,
  target: bigint | null = 5n * 10n ** 10n,
) =>
  progressSheet({
    kind: "mingguan",
    head: sampleHead(),
    rows,
    period: {
      sheet: `M${no}`,
      no,
      week: no,
      month: 1,
      start: "16 Juli 2026",
      end: "19 Juli 2026",
      dayNo: 4,
      totalDays: 150,
      before,
      during,
      previous: no > 1 ? `M${no - 1}` : null,
      target,
      mark: null,
    },
  });
const chain = [
  week(1, new Map(), volumes(20n)),
  week(2, volumes(20n), volumes(80n)),
];

function plan(days: number, done: number, items = rows) {
  const cal = buildCalendar({ start: "2026-07-16", durationDays: days });
  if (!cal.ok) throw new Error("kalender");
  const count = cal.calendar.weeks.length;
  return scheduleSheets({
    head: sampleHead(),
    rows: items,
    entries: sampleEntries(items, count),
    calendar: cal.calendar,
    start: "16 Juli 2026",
    end: "akhir",
    realization: Array.from({ length: count }, (_, i) =>
      i < done ? i + 1 : null,
    ),
    mark: null,
    note: null,
  });
}

const daily = (patch: Parameters<typeof sampleReport>[0] = {}) =>
  dailySheet({
    head: sampleHead(),
    report: sampleReport(patch),
    date: "16/07/2026",
    weekNo: 1,
    dayNo: 1,
    totalDays: 150,
    items: new Map([
      ["I.2", { description: "Galian tanah biasa", unit: "m³" }],
    ]),
    mark: null,
  });

const lampiran = () =>
  attachmentSheets({
    head: sampleHead(),
    range: "16–17 Jul 2026",
    source: "Sumber: 1 laporan",
    reports: [{ date: "16 Jul 2026", report: sampleReport() }],
    photos: [],
  });

const documentOf = (sheets: Sheet[]): OfficeDocument => ({
  title: "uji",
  sheets,
  printed: sheets.map((s) => s.name),
});

/** Seluruh teks sel satu lembar. */
const words = (s: Sheet) =>
  [...s.cells.values()]
    .flatMap((r) => [...r.values()])
    .flatMap((c) => (c.value && "text" in c.value ? c.value.text : []))
    .join("\n");

function unzip(b: Buffer): Map<string, string> {
  const out = new Map<string, string>();
  for (let i = 0; b.readUInt32LE(i) === 0x04034b50;) {
    const size = b.readUInt32LE(i + 18);
    const from = i + 30 + b.readUInt16LE(i + 26);
    out.set(
      b.toString("utf8", i + 30, from),
      inflateRawSync(b.subarray(from, from + size)).toString("utf8"),
    );
    i = from + size;
  }
  return out;
}

const all: [string, Sheet[]][] = [
  ["mingguan", chain],
  ["bulanan", [week(1, volumes(20n), volumes(50n), null)]],
  ["jadwal", plan(150, 6)],
  ["jadwal panjang", plan(300, 30)],
  ["harian", [daily()]],
  ["lampiran", lampiran()],
];

describe.each(all)("lembar %s", (_, sheets) => {
  it("rumus menghasilkan angka aplikasi", () => {
    for (const s of sheets)
      for (const row of s.cells.values())
        for (const { value } of row.values()) {
          if (!value?.formula) continue;
          const got = evaluate(sheets, s, value.formula);
          if ("text" in value) expect(got).toBe(value.text);
          else
            expect(got, `${s.name}: ${value.formula}`).toBeCloseTo(
              Number(value.n) / 10 ** value.dp,
              4,
            );
        }
  });

  it("gabungan sel tidak bertumpuk", () => {
    for (const s of sheets) {
      const used = new Set<string>();
      for (const m of s.merges)
        for (let r = m.r1; r <= m.r2; r++)
          for (let c = m.c1; c <= m.c2; c++) {
            expect(used.has(`${r}:${c}`), `${s.name} ${r}:${c}`).toBe(false);
            used.add(`${r}:${c}`);
          }
    }
  });

  it("Excel tanpa rumus rusak dan tautan eksternal; PDF sejumlah halaman lembar", async () => {
    const doc = documentOf(sheets);
    const files = unzip(toXlsx(doc));
    for (const [name, xml] of files) {
      expect(name).not.toContain("externalLink");
      expect(xml).not.toMatch(/#(REF|DIV\/0|VALUE|NAME|N\/A)|TargetMode/);
      expect(xml).not.toMatch(/<f>[^<]*\[/);
    }
    const pdf = (await toPdf(doc)).toString("latin1");
    expect(pdf.startsWith("%PDF-")).toBe(true);
    expect(pdf.match(/\/Type \/Page\b/g)).toHaveLength(
      sheets.reduce((n, s) => n + pagesOf(s).length, 0),
    );
  });
});

/** Halaman tanpa isi: hanya kaki halaman yang tercetak. */
const emptyPages = (s: Sheet) =>
  pagesOf(s).filter(
    ([from, to]) =>
      !s.pictures.some((p) => p.at.r1 <= to && p.at.r2 >= from) &&
      ![...s.cells].some(
        ([r, row]) =>
          r >= from && r <= to && [...row.values()].some((c) => c.value),
      ),
  );

describe("isi templat", () => {
  it.each([5, 14, 35, 50, 70, 150])(
    "kop Time Schedule %i hari berada di dalam halaman",
    (days) => {
      for (const s of plan(days, 1)) {
        const { area } = s.print;
        for (const label of [
          "WAKTU PELAKSANAAN",
          "TANGGAL MULAI",
          "TANGGAL AKHIR",
          "KONTRAK",
        ]) {
          const at = [...s.cells].flatMap(([r, row]) =>
            [...row].flatMap(([c, cell]) =>
              cell.value &&
              "text" in cell.value &&
              cell.value.text.startsWith(`${label} : `)
                ? [{ r, c }]
                : [],
            ),
          );
          expect(at).toHaveLength(1);
          const { r, c } = at[0] ?? { r: 0, c: 0 };
          const box = s.merges.find((m) => m.r1 === r && m.c1 === c);
          expect(box?.c2 ?? c).toBeGreaterThanOrEqual(c);
          expect(box?.c2 ?? c).toBeLessThan(area.c2);
        }
      }
    },
  );

  it.each(all)("%s: istilah baku dan tanpa halaman kosong", (_, sheets) => {
    for (const s of sheets) {
      expect(words(s)).not.toMatch(/KOMULATIF|PROGRESS/i);
      expect(emptyPages(s)).toEqual([]);
    }
  });

  it("lampiran foto tidak menambah halaman kosong dan tidak kehilangan foto", () => {
    const picture = {
      data: new Uint8Array(),
      type: "png" as const,
      width: 4,
      height: 3,
    };
    for (let count = 1; count <= 14; count++)
      for (const caption of ["Singkat", "keterangan panjang ".repeat(12)]) {
        const sheet = attachmentSheets({
          head: sampleHead(),
          range: "1 hari",
          source: "uji",
          reports: [],
          photos: Array.from({ length: count }, (_, i) => ({
            picture,
            date: "16 Jul 2026",
            item: "I.2 Galian",
            location: "Sta",
            caption: `${caption} FOTO-${i}-`,
          })),
        }).at(-1);
        if (!sheet) throw new Error("lembar foto tidak ada");
        expect(emptyPages(sheet), `${count} foto`).toEqual([]);
        expect(sheet.pictures).toHaveLength(count);
        for (let i = 0; i < count; i++)
          expect(words(sheet)).toContain(`FOTO-${i}-`);
      }
  });

  it("kaki setiap lembar minggu memakai kode dan revisinya sendiri", () => {
    const head = { ...sampleHead(), footer: "UJI • Mingguan • M05 • R1" };
    const support = (document: string, revision: number | null) =>
      supportHead(head, { document, revision, owner: "M05" });
    const first = support("UJI • Mingguan • M01", 3);
    expect(first.footer).toContain("M01 • R3 • Pendukung perhitungan M05");
    expect(support("UJI • Mingguan • M02", null).footer).toContain(
      "M02 • Belum terbit • Pendukung",
    );
    expect(first.mark).toContain("BUKAN DOKUMEN RESMI");
    expect(head.footer).toBe("UJI • Mingguan • M05 • R1");
  });

  it("K5.9 • penyesuaian dan nilai resmi hanya tercetak bila dibulatkan", () => {
    const sheet = (patch: Parameters<typeof sampleHead>[0]) =>
      progressSheet({
        kind: "mingguan",
        head: sampleHead(patch),
        rows,
        period: {
          sheet: "M1",
          no: 1,
          week: 1,
          month: 1,
          start: "",
          end: "",
          dayNo: 4,
          totalDays: 150,
          before: new Map<string, bigint>(),
          during: new Map<string, bigint>(),
          previous: null,
          target: null,
          mark: null,
        },
      });
    const plain = JSON.stringify(sheet({}), (_, v: unknown) =>
      typeof v === "bigint" ? String(v) : v,
    );
    expect(plain).not.toContain("PEMBULATAN");
    expect(plain).not.toContain("NILAI KONTRAK RESMI");
    const rounded = sheet({
      officialValue: 100_000_000_00n,
      rounding: "Dibulatkan ke bawah ke kelipatan Rp1.000 • Pasal 7",
    });
    const printed = words(rounded);
    expect(printed).toContain("PENYESUAIAN PEMBULATAN (Dibulatkan ke bawah");
    expect(printed).toContain("NILAI KONTRAK RESMI");
  });

  it("judul bulanan merah tua bertulisan putih seperti master B1", () => {
    const common = {
      head: sampleHead(),
      rows,
      period: {
        sheet: "B1",
        no: 1,
        week: 5,
        month: 1,
        start: "",
        end: "",
        dayNo: 31,
        totalDays: 150,
        before: new Map<string, bigint>(),
        during: new Map<string, bigint>(),
        previous: null,
        target: null,
        mark: null,
      },
    };
    const title = (kind: "mingguan" | "bulanan") =>
      progressSheet({ kind, ...common })
        .cells.get(9)
        ?.get(2)?.style;
    expect(title("bulanan")).toMatchObject({ fill: "C00000", color: "FFFFFF" });
    expect(title("mingguan")).toMatchObject({ fill: "FFD966" });
  });

  it("Time Schedule memakai huruf besar, muat selebar A4 dan mengisi halaman", () => {
    const [sheet] = plan(150, 6, sampleRows(14));
    if (!sheet) throw new Error("lembar kosong");
    const { print } = sheet;
    // Tata letak master hanya 36%.
    expect(print.scale).toBeGreaterThanOrEqual(45);
    expect(pagesOf(sheet)).toHaveLength(1);
    const used = sheet.rows.reduce((s, h) => s + h, 0) / pageHeight(print);
    expect(used).toBeGreaterThan(0.8);
    expect(used).toBeLessThan(0.99);
    // 34 pekerjaan memakai tata letak ringkas agar Kurva S tidak terbelah.
    for (const s of [...plan(150, 6), ...plan(300, 30)])
      expect(pagesOf(s)).toHaveLength(1);
    for (const s of [...plan(150, 6), ...plan(300, 30), ...plan(40, 2)]) {
      const width = s.cols.reduce((sum, w) => sum + colPoints(w), 0);
      const room =
        paperSize(true)[0] - (s.print.margins[0] + s.print.margins[1]) * 72;
      expect((width * s.print.scale) / 100).toBeLessThanOrEqual(room * 0.99);
    }
  });

  it("target yang tidak tersedia tertulis —, bukan 0", () => {
    const s = week(1, new Map(), volumes(20n), null);
    expect(
      words(s)
        .split("\n")
        .filter((w) => w === "—").length,
    ).toBeGreaterThan(1);
  });

  it("nilai kontrak tidak dibulatkan dan selisihnya tidak ditutup", () => {
    const s = week(1, new Map(), new Map());
    const texts = words(s).toUpperCase();
    expect(texts).not.toContain("DIBULATKAN");
    expect(texts).not.toContain("PEMBULATAN");
  });

  it("proyek panjang terbagi beberapa lembar dengan kumulatif bersambung", () => {
    expect(plan(150, 0)).toHaveLength(1);
    const long = plan(300, 0);
    expect(long.length).toBeGreaterThan(1);
    expect(new Set(long.map((s) => s.name)).size).toBe(long.length);
  });

  it("isian harian yang banyak dan panjang berlanjut tanpa hilang", () => {
    const long = Array.from({ length: 120 }, (_, i) => `kata${i}`).join(" ");
    const s = daily({
      activities: Array.from({ length: 40 }, (_, i) => ({
        id: `a${i}`,
        itemCode: "I.2",
        location: `Sta ${i}`,
        description: `Pekerjaan-${i}-selesai`,
        volume: "1",
        author: "Inspector Contoh",
        photos: [],
      })),
      issues: Array.from({ length: 12 }, (_, i) => ({
        id: `i${i}`,
        problem: `Kendala-${i}-uji`,
        location: "Sta",
        impact: "Dampak",
        solution: "Tindak lanjut",
        status: "terbuka" as const,
      })),
      notes: long,
    });
    const shown = words(s);
    for (let i = 0; i < 40; i++)
      expect(shown).toContain(`Pekerjaan-${i}-selesai`);
    for (let i = 0; i < 12; i++) expect(shown).toContain(`Kendala-${i}-uji`);
    expect(shown).toContain("kata0 ");
    expect(shown).toContain("kata119");
    expect(pagesOf(s).length).toBeGreaterThan(1);
  });

  it("lampiran: isian terpanjang berlanjut dan muat pada kertas di Excel", () => {
    const long = (tail: string) => `${"kata ".repeat(395)}${tail}`;
    const report = sampleReport();
    const [issue] = report.issues;
    const [material] = report.materials;
    if (!issue || !material) throw new Error("contoh kosong");
    const sheets = attachmentSheets({
      head: sampleHead(),
      range: "1 hari",
      source: "uji",
      reports: [
        {
          date: "16 Jul 2026",
          report: {
            ...report,
            issues: [
              {
                ...issue,
                problem: long("AKHIR-MASALAH"),
                impact: long("AKHIR-DAMPAK"),
                solution: long("AKHIR-SOLUSI"),
              },
            ],
            materials: [{ ...material, reason: long("AKHIR-ALASAN") }],
          },
        },
      ],
      photos: [],
    });
    const shown = sheets.map(words).join("\n");
    for (const tail of ["MASALAH", "DAMPAK", "SOLUSI", "ALASAN"])
      expect(shown).toContain(`AKHIR-${tail}`);
    expect(shown).toContain("16 Jul 2026 (lanjutan)");
    for (const s of sheets) {
      // Excel memotong isi baris yang lebih tinggi dari 409 poin.
      expect(Math.max(...s.rows)).toBeLessThan(409);
      const { landscape, margins, scale } = s.print;
      const room = paperSize(landscape)[0] - (margins[0] + margins[1]) * 72;
      const used = s.cols.reduce((sum, w) => sum + colPoints(w), 0);
      expect((used * scale) / 100).toBeLessThanOrEqual(room * 0.98);
    }
  });

  it("enam penanda tangan mendapat kolom yang cukup untuk NIP", () => {
    const head = sampleHead();
    const [first] = head.settings.signatories;
    if (!first) throw new Error("contoh kosong");
    const s = progressSheet({
      kind: "bulanan",
      head: {
        ...head,
        settings: {
          ...head.settings,
          signatories: Array.from({ length: 6 }, (_, i) => ({
            ...first,
            role: `Peran ${i}`,
            nip: `19000000000000000${i}`,
          })),
        },
      },
      rows,
      period: {
        sheet: "B1",
        no: 1,
        week: 5,
        month: 1,
        start: "",
        end: "",
        dayNo: 31,
        totalDays: 150,
        before: new Map(),
        during: new Map(),
        previous: null,
        target: null,
        mark: null,
      },
    });
    const line = [...s.cells].find(([, row]) =>
      [...row.values()].some(
        (c) =>
          c.value && "text" in c.value && c.value.text.startsWith("NIP. 19"),
      ),
    )?.[0];
    // Satu baris huruf 16 poin; lebih tinggi berarti ada NIP yang terpecah.
    expect(s.rows[(line ?? 0) - 1]).toBeLessThan(25);
  });

  it("cuaca malam dicetak bila diisi dan kosong bila tidak ada", () => {
    const filled = daily({
      weather: {
        ...sampleReport().weather,
        malam: { condition: "hujan", start: "19:05", end: "20:10" },
      },
    });
    expect(words(filled)).toMatch(/19[:.]05/);
    expect(words(daily())).not.toMatch(/19[:.]05/);
  });

  it("teks berawalan = tetap teks di Excel", () => {
    const s = daily({ notes: "=1+1 catatan" });
    const xml = [...unzip(toXlsx(documentOf([s]))).values()].join("");
    expect(xml).toContain("=1+1 catatan");
    expect(xml).not.toContain("<f>1+1 catatan");
  });

  it("tanda draf ikut tercetak", () => {
    const s = dailySheet({
      head: sampleHead(),
      report: sampleReport(),
      date: "16/07/2026",
      weekNo: 1,
      dayNo: 1,
      totalDays: 150,
      items: new Map(),
      mark: "DRAF • BELUM DISETUJUI",
    });
    expect(words(s)).toContain("DRAF • BELUM DISETUJUI");
  });
});

describe("pengaturan dokumen", () => {
  it("isian awal dari kontrak tetap menuntut nama pejabat", () => {
    const s = defaultSettings({
      location: "Kota",
      agency: "Instansi",
      consultant: "Konsultan",
      contractor: "Kontraktor",
    });
    expect(Object.keys(settingsErrors(s))).toEqual([
      "city",
      "signatories.0.name",
      "signatories.1.name",
      "signatories.2.name",
      "signatories.3.name",
    ]);
    expect(settingsErrors(sampleHead().settings)).toEqual({});
  });

  it("isi asing dirapikan ke bentuk pasti", () => {
    const s = parseSettings({
      agency: "  Dinas \n Contoh ",
      city: 5,
      signatories: Array.from({ length: 9 }, () => ({ name: "A" })),
      lain: true,
    });
    expect(s.agency).toBe("Dinas Contoh");
    expect(s.city).toBe("");
    expect(s.signatories).toHaveLength(6);
    expect(s).not.toHaveProperty("lain");
  });
});

describe("gambar", () => {
  const png = (interlace: number) => {
    const b = Buffer.alloc(40);
    b.writeUInt32BE(0x89504e47, 0);
    b.writeUInt32BE(320, 16);
    b.writeUInt32BE(200, 20);
    b[28] = interlace;
    return new Uint8Array(b);
  };
  it("membaca ukuran PNG dan JPEG serta menolak isi lain", () => {
    expect(readPicture(png(0))).toMatchObject({
      type: "png",
      width: 320,
      height: 200,
    });
    expect(isInterlacedPng(png(0))).toBe(false);
    expect(isInterlacedPng(png(1))).toBe(true);
    const jpeg = Uint8Array.from([
      0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 50, 0, 80, 1,
      1, 0x11, 0,
    ]);
    expect(readPicture(jpeg)).toMatchObject({
      type: "jpeg",
      width: 80,
      height: 50,
    });
    expect(readPicture(new TextEncoder().encode("%PDF-1.7 bukan gambar"))).toBe(
      null,
    );
  });
});
