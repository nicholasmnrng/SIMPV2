import { contractVolumes } from "@/features/measurement/contract-basis";
import { addVolumes, type Volumes } from "@/features/measurement/progress";
import { itemValue } from "@/features/rab/calc";
import {
  formatScaled,
  parseDecimal,
  PRICE_DP,
  VALUE_DP,
  VOLUME_DP,
} from "@/features/rab/decimal";
import type { RabRow } from "@/features/rab/types";
import {
  type CellValue,
  type NumberFormat,
  num,
  type Sheet,
  SheetBuilder,
  type Style,
} from "../sheet";
import { type DocumentHead, MARK, signatures } from "./parts";

/*
 * Templat M (mingguan) dan B (bulanan): 17 kolom, rumus dan tata cetak master.
 * Setiap angka dihitung aplikasi secara eksak dan disertai rumus Excel.
 */

/** Bagian yang berbeda antara mingguan dan bulanan; warna judul seperti master. */
const WORDS = {
  mingguan: {
    title: "MINGGU",
    report: "MINGGUAN",
    code: "MGG",
    accent: { fill: "FFD966" },
  },
  bulanan: {
    title: "BULAN",
    report: "BULANAN",
    code: "BLN",
    accent: { fill: "C00000", color: "FFFFFF" },
  },
} as const;

export interface ProgressPeriod {
  /** Nama sheet, mis. "M5" atau "B1". */
  sheet: string;
  no: number;
  week: number;
  month: number;
  start: string;
  end: string;
  dayNo: number;
  totalDays: number;
  before: Volumes;
  during: Volumes;
  /** Sheet periode sebelumnya di berkas yang sama; "lalu" menjadi tautan ke sana. */
  previous: string | null;
  /** Persen berskala 10 desimal; null = tidak tersedia pada tanggal tutup ini. */
  target: bigint | null;
  mark: string | null;
}

export interface ProgressInput {
  kind: keyof typeof WORDS;
  head: DocumentHead;
  rows: readonly RabRow[];
  period: ProgressPeriod;
}

const COLS = [
  1.6, 6, 2.3, 8, 6.7, 28.6, 9, 11.4, 1.1, 17.9, 20.2, 8.7, 11.2, 9, 11.9, 10.1,
  11.7, 8.8, 19.3, 10.4, 10.4, 14.9, 1,
];
const RATIO_DP = 14;
const RATIO = 10n ** BigInt(RATIO_DP);
const GRAY = "D9D9D9";

const dash = (dp: number): NumberFormat => ({ kind: "dash", dp });
const PERCENT: NumberFormat = { kind: "percent", dp: 2 };

/** Desimal yang ditampilkan: dua seperti master, lebih bila angkanya lebih rinci. */
function decimals(v: bigint, dp: number): number {
  let shown = dp;
  let rest = v;
  while (shown > 2 && rest % 10n === 0n) {
    rest /= 10n;
    shown -= 1;
  }
  return shown;
}

export function progressSheet({
  kind,
  head,
  rows,
  period,
}: ProgressInput): Sheet {
  const w = WORDS[kind];
  const { settings } = head;
  const b = new SheetBuilder(period.sheet, COLS, {
    landscape: true,
    scale: 60,
    margins: [0.197, 0.118, 0.45, 0.4],
    centered: true,
    footer: head.footer,
  });
  const code = `${w.code}-${String(period.no).padStart(2, "0")}`;

  // ---- Kop (baris 1–12) ----
  b.row(period.mark ? 18 : 8.25);
  if (period.mark) b.put("B1:V1", period.mark, MARK);
  const agency: Style = { size: 18, bold: true, h: "center", wrap: true };
  const heads = [
    b.heightOf(settings.agency, "F", "F", agency),
    b.heightOf(settings.unit, "F", "F", { ...agency, size: 16 }),
    b.heightOf(settings.address, "F", "F", { ...agency, size: 9, bold: false }),
  ] as const;
  const contractor: Style = { ...agency, size: 18 };
  const grow = Math.max(
    0,
    (heads[0] - 59.85) / 3,
    (heads[1] - 39.9) / 2,
    (heads[2] - 39) / 2,
    (b.heightOf(settings.contractor, "U", "V", contractor) - 78.9) / 4,
  );
  for (let r = 2; r <= 8; r++) b.row(19.8 + grow);
  b.put("B2:E8", null, { right: "thin" })
    .put("F2:F4", settings.agency, agency)
    .put("F5:F6", settings.unit, { ...agency, size: 16 })
    .put("F7:F8", settings.address, {
      size: 9,
      h: "center",
      wrap: true,
    })
    .put("S2:T8", null, { left: "medium", right: "medium" })
    .put("U2:V4", "KONTRAKTOR PELAKSANA", {
      size: 12,
      bold: true,
      h: "center",
      wrap: true,
      bottom: "thin",
    })
    .put("U5:V8", settings.contractor, contractor)
    .picture("B2:E8", head.agencyLogo)
    .picture("S2:T8", head.contractorLogo);
  const facts: [string, CellValue | string][] = [
    ["Konsultan Supervisi", settings.consultant || "—"],
    ["Nomor Kontrak", head.contractNo || "—"],
    ["Tanggal Kontrak", head.contractDate || "—"],
    [
      `Nilai ${head.versionLabel}`,
      head.officialValue === null
        ? "—"
        : `Rp ${formatScaled(head.officialValue, PRICE_DP, { min: 2, max: 2 })}`,
    ],
  ];
  facts.forEach(([label, value], i) => {
    const r = i + 2;
    b.put(`G${r}:H${r}`, label, {
      size: 14,
      shrink: true,
      left: "medium",
    }).put(`I${r}`, ":", { size: 14 });
    b.put(`J${r}:R${r}`, value, { size: 14, shrink: true });
  });
  for (let r = 6; r <= 8; r++) b.put(`G${r}`, null, { left: "medium" });
  b.frame("B2:V8", "medium");

  b.row(28.2);
  b.put("B9:V9", `LAPORAN ${w.report}`, {
    size: 20,
    bold: true,
    h: "center",
    ...w.accent,
  }).frame("B9:V9", "medium");
  const label: Style = { size: 14, bold: true, h: "center", wrap: true };
  const box: Style = {
    size: 14,
    h: "center",
    wrap: true,
    shrink: true,
    top: "thin",
    right: "thin",
    bottom: "thin",
    left: "thin",
  };
  const project = `PEKERJAAN ${head.projectName.toUpperCase()}`;
  const activity = settings.activity.toUpperCase();
  b.row(Math.max(30, b.heightOf(activity, "B", "K", label)));
  b.row(Math.max(34.8, b.heightOf(project, "B", "K", label)));
  b.row(32.25);
  b.put("B10:K10", activity, { ...label, bottom: "medium" })
    .put("B11:K11", project, { ...label, bottom: "medium" })
    .put("B12:K12", head.location.toUpperCase(), label)
    .put("L10:T10", "WAKTU PELAKSANAAN", {
      ...label,
      size: 12,
      bottom: "medium",
    })
    .put("U10:V10", `BOBOT S/D ${w.title} INI`, {
      ...label,
      size: 12,
      bottom: "medium",
    });
  const elapsed: [string, string, string | bigint][] = [
    ["L", "START", period.start],
    ["N", "FINISH", period.end],
    ["P", "BULAN KE", BigInt(period.month)],
    ["Q", "MINGGU KE", BigInt(period.week)],
    ["R", "HARI KE", BigInt(period.dayNo)],
    ["S", "JUMLAH HARI", BigInt(period.totalDays)],
    ["T", "SISA HARI", BigInt(period.totalDays - period.dayNo)],
  ];
  for (const [c, title, value] of elapsed) {
    const to = c === "L" ? "M" : c === "N" ? "O" : c;
    const own = kind === "mingguan" ? c === "Q" : c === "P";
    b.put(`${c}11:${to}11`, title, { ...box, bold: own });
    b.put(`${c}12:${to}12`, typeof value === "string" ? value : num(value, 0), {
      ...box,
      bold: own,
      format: { kind: "integer" },
      wrap: false,
    });
  }
  b.put("U12", "Kode Lap :", { size: 12, h: "center" })
    .put("V12", code, { size: 18, bold: true, underline: true, h: "center" })
    .frame("B10:K12", "medium")
    .frame("L10:T12", "medium")
    .frame("U10:V12", "medium");
  b.row(6);

  // ---- Kepala tabel (baris 14–17, diulang di setiap halaman) ----
  for (const h of [33.75, 21, 27, 20.25]) b.row(h);
  const th: Style = {
    size: 12,
    h: "center",
    wrap: true,
    fill: GRAY,
    top: "thin",
    right: "thin",
    bottom: "thin",
    left: "thin",
  };
  const small: Style = { ...th, size: 10, wrap: false, shrink: true };
  b.put("B14:B16", "NO", th)
    .put("C14:F16", "URAIAN PEKERJAAN", th)
    .put("G14:G16", "SAT", th)
    .put("H14:H16", "VOLUME", th)
    .put("I14:K14", head.versionLabel.toUpperCase(), th)
    .put("I15:J15", "HARGA SATUAN", th)
    .put("I16:J16", "(Rp)", th)
    .put("K15", "JUMLAH HARGA", th)
    .put("K16", "(Rp)", th)
    .put("L14:L16", "BOBOT (%)", th)
    .put("M14:R14", `PROGRES KEMAJUAN ${w.report}`, th)
    .put("M15:N15", `PROGRES ${w.title} LALU`, small)
    .put("O15:P15", `PROGRES ${w.title} INI`, small)
    .put("Q15:R15", `PROGRES S/D ${w.title} INI`, small)
    .put("M16", `${w.title} LALU`, small)
    .put("N16", "BOBOT (%)", small)
    .put("O16", `${w.title} INI`, small)
    .put("P16", "BOBOT (%)", small)
    .put("Q16", `S/D ${w.title} INI`, small)
    .put("R16", "BOBOT (%)", small)
    .put("S14:S16", "JUMLAH HARGA", th)
    .put("T14:U14", "BOBOT (%)", th)
    .put("T15", "KUMULATIF", { ...th, wrap: false, shrink: true })
    .put("U15", "TERTIMBANG", { ...th, wrap: false, shrink: true })
    .put("T16", "(%)", th)
    .put("U16", "(%)", th)
    .put("V14:V16", "KETERANGAN", { ...th, shrink: true });
  [
    "B17",
    "C17:F17",
    "G17",
    "H17",
    "I17:J17",
    ...["K", "L", "M", "N", "O", "P", "Q", "R", "S", "T", "U", "V"].map(
      (c) => `${c}17`,
    ),
  ].forEach((ref, i) =>
    b.put(ref, `(${i + 1})`, { ...th, top: "double", bottom: "medium" }),
  );
  b.frame("B14:V17", "medium");

  // ---- Isi ----
  const cell: Style = { size: 14, left: "thin", right: "thin", bottom: "hair" };
  const numeric: Style = {
    ...cell,
    v: "bottom",
    h: "right",
    shrink: true,
    format: dash(2),
  };
  const contract = contractVolumes(rows);
  const cumulative = addVolumes(period.before, period.during);
  const work = rows.reduce(
    (sum, r) => (r.kind === "item" ? sum + (itemValue(r) ?? 0n) : sum),
    0n,
  );
  const price = (r: RabRow) => {
    const p = parseDecimal(r.unitPrice, PRICE_DP);
    return p.ok ? p.scaled : 0n;
  };
  // Persen proyek: nilai × 100 ÷ total, dibagi sekali pada tahap akhir.
  const share = (value: bigint) =>
    work > 0n ? (value * 100n * RATIO) / work : 0n;
  const fraction = (a: bigint, z: bigint) => (z > 0n ? (a * RATIO) / z : 0n);

  const firstRow = b.last + 1;
  // Jumlah baris isi sudah pasti sehingga rumus dapat menunjuk baris JUMLAH.
  const lastRow = firstRow + rows.length;
  const T = lastRow + 2;
  let spent = 0n;
  let sumBefore = 0n;
  let sumDuring = 0n;

  const blank = (height: number) => {
    const r = b.row(height);
    for (const c of "BGHKLMNOPQRSTUV") b.put(`${c}${r}`, null, cell);
    b.put(`C${r}:F${r}`, null, cell).put(`I${r}:J${r}`, null, cell);
    b.put(`B${r}`, null, { left: "medium" });
    b.put(`V${r}`, null, { left: "medium", right: "medium" });
    return r;
  };
  for (const row of rows) {
    const group = row.kind === "kelompok";
    const name: Style = { ...cell, wrap: true, bold: group, h: "left" };
    const r = blank(
      Math.max(group ? 27 : 28.8, b.heightOf(row.description, "C", "F", name)),
    );
    b.put(`B${r}`, row.code, {
      ...cell,
      bold: group,
      h: "center",
      shrink: true,
      left: "medium",
    });
    b.put(`C${r}:F${r}`, row.description, name);
    if (group) continue;
    const volume = contract.get(row.id) ?? 0n;
    const before = period.before.get(row.id) ?? 0n;
    const during = period.during.get(row.id) ?? 0n;
    const total = cumulative.get(row.id) ?? 0n;
    const cost = price(row);
    const value = volume * cost;
    const quantity = (v: bigint, formula?: string) =>
      [
        num(v, VOLUME_DP, formula),
        { ...numeric, format: dash(decimals(v, VOLUME_DP)) },
      ] as const;
    const money = (v: bigint, formula: string) => num(v, VALUE_DP, formula);
    const percent = (v: bigint, formula: string) =>
      num(share(v), RATIO_DP, formula);
    b.put(`G${r}`, row.unit, {
      ...cell,
      h: "center",
      v: "bottom",
      shrink: true,
    });
    b.put(`H${r}`, ...quantity(volume));
    b.put(`I${r}:J${r}`, num(cost, PRICE_DP), numeric);
    // Harga berada di sel I (gabungan I:J).
    b.put(`K${r}`, money(value, `H${r}*I${r}`), numeric);
    b.put(`L${r}`, percent(value, `K${r}/$K$${T}*100`), {
      ...numeric,
      bold: true,
    });
    b.put(
      `M${r}`,
      ...quantity(
        before,
        period.previous ? `'${period.previous}'!Q${r}` : undefined,
      ),
    );
    b.put(
      `N${r}`,
      percent(before * cost, `(I${r}*M${r})/$K$${T}*100`),
      numeric,
    );
    b.put(`O${r}`, ...quantity(during));
    b.put(
      `P${r}`,
      percent(during * cost, `(I${r}*O${r})/$K$${T}*100`),
      numeric,
    );
    b.put(`Q${r}`, ...quantity(total, `M${r}+O${r}`));
    b.put(`R${r}`, percent(total * cost, `(I${r}*Q${r})/$K$${T}*100`), numeric);
    b.put(`S${r}`, money(total * cost, `I${r}*Q${r}`), numeric);
    b.put(
      `T${r}`,
      num(fraction(total, volume), RATIO_DP, `IF(H${r}=0,0,Q${r}/H${r})`),
      { ...numeric, format: PERCENT },
    );
    b.put(
      `U${r}`,
      num(fraction(total * cost, work), RATIO_DP, `S${r}/$K$${T}`),
      { ...numeric, format: PERCENT },
    );
    b.put(
      `V${r}`,
      {
        text:
          total === 0n
            ? "BELUM DIKERJAKAN"
            : total >= volume
              ? "OK / SELESAI"
              : "SEMENTARA DIKERJAKAN",
        formula: `IF(Q${r}=0,"BELUM DIKERJAKAN",IF(Q${r}>=H${r},"OK / SELESAI","SEMENTARA DIKERJAKAN"))`,
      },
      {
        ...cell,
        size: 12,
        h: "center",
        wrap: true,
        left: "medium",
        right: "medium",
      },
    );
    spent += total * cost;
    sumBefore += before * cost;
    sumDuring += during * cost;
  }
  blank(18);
  b.row(3.75);
  b.put(`B${lastRow + 1}:V${lastRow + 1}`, null, {
    top: "double",
    left: "medium",
    right: "medium",
  });

  // ---- Rekapitulasi ----
  const foot: Style = { size: 12, top: "thin", bottom: "thin", shrink: true };
  const bold: Style = {
    ...foot,
    bold: true,
    h: "right",
    format: dash(2),
    left: "thin",
    right: "thin",
  };
  const range = (c: string) => `SUM(${c}${firstRow}:${c}${lastRow})`;
  // Baris T…T+2 tetap; penyesuaian dan nilai resmi hanya ada bila kontrak dibulatkan.
  const totals: [string, CellValue | string, boolean][] = [
    ["JUMLAH", num(work, VALUE_DP, range("K")), true],
  ];
  const { taxRate } = head;
  if (taxRate === null)
    totals.push([head.taxLabel, "—", false], ["TOTAL", "—", true]);
  else {
    const rate = formatScaled(taxRate, 4);
    const tax = work * taxRate;
    const decimalRate = rate.replace(",", ".");
    totals.push(
      [
        `${head.taxLabel} ${rate}%`,
        num(tax, VALUE_DP + 6, `K${T}*${decimalRate}/100`),
        false,
      ],
      [
        "TOTAL",
        num(work * 10n ** 6n + tax, VALUE_DP + 6, `K${T}+K${T + 1}`),
        true,
      ],
    );
    if (head.rounding !== null && head.officialValue !== null) {
      const official = head.officialValue * 10n ** BigInt(VALUE_DP + 6 - 2);
      totals.push(
        [
          `PENYESUAIAN PEMBULATAN (${head.rounding})`,
          num(
            official - work * 10n ** 6n - tax,
            VALUE_DP + 6,
            `K${T + 4}-K${T + 2}`,
          ),
          false,
        ],
        ["NILAI KONTRAK RESMI", num(head.officialValue, PRICE_DP), true],
      );
    }
  }
  for (const [title, value, strong] of totals) {
    const added = totals.length > 3 && title.startsWith("PENYESUAIAN");
    const label: Style = added ? { ...foot, shrink: false, wrap: true } : foot;
    const r = b.row(
      added ? Math.max(15.6, b.heightOf(title, "C", "J", label)) : 15.6,
    );
    b.put(`B${r}`, null, { ...foot, left: "medium", right: "thin" })
      .put(`C${r}:J${r}`, title, label)
      .put(`K${r}`, value, { ...bold, bold: strong });
    if (r > T + 2) b.put(`L${r}:V${r}`, null, foot);
  }
  const middle: Style = { ...bold, h: "center" };
  const span = (c: string) => `${c}${T}:${c}${T + 2}`;
  b.put(span("L"), num(share(work), RATIO_DP, range("L")), middle);
  b.put(span("N"), num(share(sumBefore), RATIO_DP, range("N")), middle);
  b.put(span("P"), num(share(sumDuring), RATIO_DP, range("P")), middle);
  b.put(span("R"), num(share(spent), RATIO_DP, range("R")), middle);
  b.put(span("S"), num(spent, VALUE_DP, range("S")), middle);
  b.put(span("U"), num(fraction(spent, work), RATIO_DP, range("U")), {
    ...middle,
    format: PERCENT,
  });
  for (const c of "MOQT") b.put(span(c), null, foot);
  b.put("U11:V11", num(fraction(spent, work), RATIO_DP, `U${T}`), {
    size: 22,
    bold: true,
    h: "center",
    ...w.accent,
    format: PERCENT,
    bottom: "thin",
  }).frame("U10:V12", "medium");

  const spentRow = b.row(16.2);
  const italic: Style = { size: 12, bold: true, italic: true };
  b.put(`B${spentRow}:N${spentRow}`, null, {
    left: "medium",
    top: "double",
    bottom: "thin",
  })
    .put(`O${spentRow}:R${spentRow}`, "TOTAL HARGA REALISASI", {
      ...italic,
      top: "double",
      bottom: "thin",
    })
    .put(`S${spentRow}`, num(spent, VALUE_DP, `S${T}`), {
      ...bold,
      top: "double",
    })
    .put(`T${spentRow}`, null, { top: "double", bottom: "thin" })
    .put(`U${spentRow}`, null, { top: "double", bottom: "thin" });
  // Empat baris berikut: ini, kumulatif, rencana, deviasi (pecahan persen).
  const { target } = period;
  const targetFraction = target === null ? null : target * 100n;
  const reached = fraction(spent, work);
  const ratios: [string, CellValue | string][] = [
    [
      `PROGRES ${w.title} INI`,
      num(fraction(sumDuring, work), RATIO_DP, `P${T}/100`),
    ],
    [`PROGRES KUMULATIF ${w.title} INI`, num(reached, RATIO_DP, `U${T}`)],
    [
      "PROGRES RENCANA",
      targetFraction === null ? "—" : num(targetFraction, RATIO_DP),
    ],
    [
      "DEVIASI",
      targetFraction === null
        ? "—"
        : num(
            reached - targetFraction,
            RATIO_DP,
            `U${spentRow + 2}-U${spentRow + 3}`,
          ),
    ],
  ];
  for (const [title, value] of ratios) {
    const r = b.row(15.6);
    b.put(`B${r}:P${r}`, null, { left: "medium", bottom: "thin" })
      .put(`Q${r}:S${r}`, title, { ...italic, bottom: "thin" })
      .put(`T${r}`, ":", {
        size: 12,
        h: "center",
        bottom: "thin",
        left: "thin",
      })
      .put(`U${r}`, value, {
        size: 12,
        bold: true,
        h: "right",
        bottom: "thin",
        left: "thin",
        format: PERCENT,
      });
  }
  b.put(`V${T}:V${b.last}`, null, { left: "medium" });
  b.frame(`B${T}:V${b.last}`, "medium");

  const from = T;
  b.row(15.6);
  const place = b.row(20.4);
  b.put(`R${place}:V${place}`, `${settings.city || "…………"}, ${period.end}`, {
    size: 14,
    h: "center",
    shrink: true,
  });
  b.row(10);
  const [, end] = signatures(b, 2, 22, settings.signatories, 16);
  return b.finish(`A1:W${end}`, [14, 17], [[from, end]]);
}
