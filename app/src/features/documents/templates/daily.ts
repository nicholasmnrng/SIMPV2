import { WORKFORCE_ROLES } from "@/config/workforce";
import {
  CONDITION_LABEL,
  type DailyReport,
  WEATHER_PERIODS,
  type WeatherPeriod,
} from "@/features/reports/types";
import {
  num,
  pageHeight,
  type Sheet,
  SheetBuilder,
  type Style,
} from "../sheet";
import { type DocumentHead, MARK, signatures } from "./parts";

/*
 * Templat H: formulir harian satu halaman per hari. Isi yang tidak muat pada
 * baris formulir dipindah utuh ke halaman lanjutan dengan kop yang sama.
 */

export interface DailyInput {
  head: DocumentHead;
  report: DailyReport;
  /** Tanggal tampil "16/07/2026". */
  date: string;
  weekNo: number;
  dayNo: number;
  totalDays: number;
  /** Kode pekerjaan → uraian dan satuan pada kontrak tanggal ini. */
  items: ReadonlyMap<string, { description: string; unit: string }>;
  mark: string | null;
}

const COLS = [
  1.5, 12.7, 3.7, 5.7, 5.7, 5.7, 6.7, 6.7, 6.7, 9.1, 6.7, 6.7, 3.4, 8, 7.3, 7.1,
];
const GRAY = "C0C0C0";
const LINE = 13.8;
/** Baris formulir pada master. */
const ACTIVITY_ROWS = 16;
const MATERIAL_ROWS = 6;
const ISSUE_ROWS = 4;
const NOTE_ROWS = 3;

const WEATHER_LABEL: Record<WeatherPeriod, string> = {
  pagi: "Pagi",
  siang: "Siang",
  sore: "Sore",
  malam: "Malam",
};
const EMPTY_HOURS = "Jam ….... s/d …….";
const clock = (v: string) => v.replace(":", ".") || "…….";

const head10: Style = {
  size: 10,
  bold: true,
  h: "center",
  wrap: true,
  fill: GRAY,
  top: "thin",
  right: "thin",
  bottom: "thin",
  left: "thin",
};
const form: Style = { size: 11, bottom: "hair" };
const small: Style = { size: 10, bottom: "hair" };

/** Baris siap cetak untuk satu bagian; sisanya masuk halaman lanjutan. */
interface Row {
  no: string;
  left: string;
  right?: string;
  /** Baris pertama satu entri: tidak boleh terpisah dari judulnya. */
  start: boolean;
}

export function dailySheet(input: DailyInput): Sheet {
  const { head, report } = input;
  const { settings } = head;
  const b = new SheetBuilder(`H-${report.number.replace(/\D/g, "")}`, COLS, {
    landscape: false,
    scale: 88,
    margins: [0.512, 0.236, 0.45, 0.45],
    centered: true,
    footer: head.footer,
  });
  const pageStarts: number[] = [];

  /** Kop dan identitas; sama di halaman pertama dan lanjutan. */
  const header = () => {
    const r = b.row(input.mark ? 16 : 6);
    pageStarts.push(r);
    if (input.mark) b.put(`B${r}:P${r}`, input.mark, MARK);
    const project = `PEKERJAAN ${head.projectName.toUpperCase()}`;
    const title: Style = { size: 11, bold: true, h: "center", wrap: true };
    const need = b.heightOf(project, "L", "P", title);
    const step = Math.max(12.75, need / 5);
    const top = r + 1;
    for (let i = 0; i < 4; i++) b.row(step);
    b.row(Math.max(18, step));
    const low = b.last;
    b.put(`B${top}:B${low - 1}`, null, { fill: GRAY })
      .put(`B${low}`, `No : ${report.number}`, { size: 10, shrink: true })
      .put(`C${top}:F${low}`, null, {})
      .put(`G${top}:I${low}`, null, {})
      .put(`J${top}:K${low}`, "LAPORAN HARIAN", { ...title, size: 14 })
      .put(`L${top}:P${low}`, project, title)
      .picture(`C${top}:F${low}`, head.agencyLogo)
      .picture(`G${top}:I${low}`, head.contractorLogo)
      .frame(`B${top}:B${low - 1}`, "medium")
      .frame(`B${low}`, "medium")
      .frame(`C${top}:I${low}`, "medium")
      .frame(`J${top}:K${low}`, "medium")
      .frame(`L${top}:P${low}`, "medium");
    const facts = [
      ["No. Kontrak", head.contractNo || "—"],
      ["Tgl. Kontrak", head.contractDate || "—"],
      ["Waktu Pelaksanaan", `${input.totalDays} Hari kalender`],
    ];
    const start = b.last + 1;
    for (const [label = "", value = ""] of facts) {
      const at = b.row(18);
      b.put(`B${at}:C${at}`, label, { size: 10, left: "medium", shrink: true });
      b.put(`D${at}:K${at}`, `: ${value}`, { size: 10, shrink: true });
    }
    const box: Style = {
      size: 10,
      h: "center",
      shrink: true,
      top: "thin",
      right: "thin",
      bottom: "thin",
      left: "thin",
    };
    b.put(`L${start}:P${start}`, "PERIODE", { ...box, bold: true })
      .put(`L${start + 1}:M${start + 1}`, "Tanggal", box)
      .put(`N${start + 1}`, "Minggu ke", box)
      .put(`O${start + 1}`, "Hari Ke", box)
      .put(`P${start + 1}`, "Sisa Hari", box)
      .put(`L${start + 2}:M${start + 2}`, input.date, box)
      .put(`N${start + 2}`, num(BigInt(input.weekNo), 0), box)
      .put(`O${start + 2}`, num(BigInt(input.dayNo), 0), box)
      .put(`P${start + 2}`, num(BigInt(input.totalDays - input.dayNo), 0), box)
      .frame(`L${start}:P${start + 2}`, "medium");
    return top;
  };

  const wrap = (value: string, a: string, z: string, style: Style) =>
    b.lines(value, a, z, style);
  /** Entri menjadi baris; kolom kiri dan kanan dibungkus sendiri-sendiri. */
  const split = (
    no: string,
    left: string,
    [a, z]: [string, string],
    right?: string,
    [ra, rz]: [string, string] = ["J", "P"],
    style: Style = small,
  ): Row[] => {
    const l = left ? wrap(left, a, z, style) : [];
    const r = right ? wrap(right, ra, rz, style) : [];
    return Array.from({ length: Math.max(1, l.length, r.length) }, (_, i) => ({
      no: i ? "" : no,
      left: l[i] ?? "",
      right: r[i] ?? "",
      start: i === 0,
    }));
  };

  // ---- Isi menjadi baris ----
  const activityText: Row[] = [];
  const addActivity = (no: string, value: string) =>
    activityText.push(
      ...split(no, value, ["J", "P"], undefined, undefined, form),
    );
  if (report.condition)
    addActivity(
      "",
      report.condition === "ada-kegiatan"
        ? `Jam kerja ${clock(report.workStart)} s/d ${clock(report.workEnd)}`
        : [CONDITION_LABEL[report.condition], report.conditionReason]
            .filter(Boolean)
            .join(": "),
    );
  report.activities.forEach((a, i) => {
    const item = input.items.get(a.itemCode);
    addActivity(
      String(i + 1),
      [
        [a.itemCode, item?.description].filter(Boolean).join(" "),
        a.description,
        a.location ? `Lokasi ${a.location}` : "",
        a.volume ? `Volume ${a.volume} ${item?.unit ?? ""}`.trim() : "",
      ]
        .filter(Boolean)
        .join("; "),
    );
  });
  // Diterima di kiri dan ditolak di kanan, masing-masing dengan volumenya.
  const materials = (status: "diterima" | "ditolak") =>
    report.materials
      .filter((m) => (m.status === "ditolak") === (status === "ditolak"))
      .map((m) => ({
        name: [m.name, m.reason ? `(${m.reason})` : ""]
          .filter(Boolean)
          .join(" "),
        volume: `${m.quantity} ${m.unit}`.trim(),
      }));
  interface MaterialRow {
    no: string;
    cells: [string, string, string, string];
  }
  const accepted = materials("diterima");
  const rejected = materials("ditolak");
  const materialRows: MaterialRow[] = [];
  for (let i = 0; i < Math.max(accepted.length, rejected.length); i++) {
    const [ok, no] = [accepted[i], rejected[i]];
    const parts = [
      wrap(ok ? `${i + 1}. ${ok.name}` : "", "B", "F", small),
      wrap(ok?.volume ?? "", "G", "I", small),
      wrap(no ? `${i + 1}. ${no.name}` : "", "J", "M", small),
      wrap(no?.volume ?? "", "N", "P", small),
    ];
    for (let k = 0; k < Math.max(...parts.map((p) => p.length)); k++)
      materialRows.push({
        no: k ? "" : String(i + 1),
        cells: [
          parts[0]?.[k] ?? "",
          parts[1]?.[k] ?? "",
          parts[2]?.[k] ?? "",
          parts[3]?.[k] ?? "",
        ],
      });
  }
  const issueRows = report.issues.flatMap((x, i) =>
    split(
      "",
      [
        `${i + 1}. ${x.problem}`,
        x.location ? `Lokasi ${x.location}` : "",
        x.impact ? `Dampak: ${x.impact}` : "",
      ]
        .filter(Boolean)
        .join("; "),
      ["B", "I"],
      [
        x.solution,
        x.status === "selesai" ? "Selesai" : x.status ? "Belum selesai" : "",
      ]
        .filter(Boolean)
        .join("; "),
    ),
  );
  const noteRows = report.notes.trim()
    ? wrap(report.notes.trim(), "C", "P", small)
    : [];

  /** Baris yang muat; satu baris terakhir dipakai penunjuk bila ada sisa. */
  const fit = <T>(all: readonly T[], room: number): [T[], T[]] =>
    all.length <= room
      ? [[...all], []]
      : [all.slice(0, room - 1), all.slice(room - 1)];
  const [activities, moreActivities] = fit(activityText, ACTIVITY_ROWS);
  const [material, moreMaterial] = fit(materialRows, MATERIAL_ROWS);
  const [issues, moreIssues] = fit(issueRows, ISSUE_ROWS);
  const [notes, moreNotes] = fit(noteRows, NOTE_ROWS);
  const NEXT = "Bersambung ke halaman lanjutan.";
  const pointer: Style = { italic: true };

  // ---- Halaman formulir ----
  const pageTop = header();
  let r = b.row(15);
  b.put(`B${r}:P${r}`, "URAIAN", {
    size: 11,
    bold: true,
    h: "center",
    bottom: "thin",
  });
  r = b.row(15);
  b.row(15);
  b.put(`B${r}:F${r + 1}`, "TENAGA KERJA", head10)
    .put(`G${r}:G${r + 1}`, "JML.", head10)
    .put(`H${r}:H${r + 1}`, "NO", head10)
    .put(`I${r}:I${r + 1}`, "JAM", head10)
    .put(`J${r}:P${r + 1}`, "KEGIATAN HARI INI", head10);

  const people = (group: "manajemen" | "lapangan") =>
    WORKFORCE_ROLES.filter((x) => x.group === group);
  type Left = {
    kind: "title" | "role" | "sum" | "empty";
    label: string;
    id?: string;
  };
  const left: Left[] = [
    { kind: "title", label: "I. MANAJEMEN" },
    ...people("manajemen").map((x, i) => ({
      kind: "role" as const,
      label: `${i + 1}. ${x.label}`,
      id: x.id,
    })),
    { kind: "sum", label: "Sub Jumlah I" },
    { kind: "empty", label: "" },
    { kind: "title", label: "II. LAPANGAN" },
    ...people("lapangan").map((x, i) => ({
      kind: "role" as const,
      label: `${i + 1}. ${x.label}`,
      id: x.id,
    })),
    { kind: "sum", label: "Sub Jumlah II" },
  ];
  const headcount = (id: string | undefined) =>
    BigInt(id ? (report.workforce[id] ?? 0) : 0);
  const sumRows: number[] = [];
  let from = 0;
  let subtotal = 0n;
  let total = 0n;
  const middle: Style = {
    ...form,
    h: "center",
    left: "thin",
    right: "thin",
    shrink: true,
  };
  const count = Math.max(ACTIVITY_ROWS, left.length);
  for (let i = 0; i < count; i++) {
    r = b.row(LINE);
    const l = left[i] ?? { kind: "empty", label: "" };
    b.put(`B${r}:F${r}`, l.label, {
      ...form,
      bold: l.kind === "title",
      italic: l.kind === "sum",
      h: l.kind === "sum" ? "right" : "left",
      indent: l.kind === "role" ? 1 : 0,
      shrink: true,
    });
    let value = null;
    if (l.kind === "title") {
      from = r + 1;
      subtotal = 0n;
    } else if (l.kind === "role") {
      const n = headcount(l.id);
      subtotal += n;
      total += n;
      value = n ? num(n, 0) : null;
    } else if (l.kind === "sum") {
      value = num(subtotal, 0, `SUM(G${from}:G${r - 1})`);
      sumRows.push(r);
    }
    b.put(`G${r}`, value, middle);
    const a = activities[i];
    const cut = i === activities.length && moreActivities.length > 0;
    b.put(`H${r}`, a?.no ?? "", middle).put(`I${r}`, "", middle);
    b.put(`J${r}:P${r}`, cut ? NEXT : (a?.left ?? ""), {
      ...form,
      left: "thin",
      ...(cut ? pointer : {}),
    });
  }

  // ---- Cuaca ----
  r = b.row(LINE);
  b.put(`B${r}:F${r}`, "", small)
    .put(`G${r}:I${r}`, "CUACA", head10)
    .put(`J${r}`, "BAIK", head10)
    .put(`K${r}:M${r}`, "GERIMIS", head10)
    .put(`N${r}:P${r}`, "HUJAN", head10);
  WEATHER_PERIODS.forEach((period, i) => {
    r = b.row(LINE);
    const w = report.weather[period];
    const hours = (c: "gerimis" | "hujan") =>
      w.condition === c
        ? w.start || w.end
          ? `Jam ${clock(w.start)} s/d ${clock(w.end)}`
          : c === "hujan"
            ? "Hujan"
            : "Gerimis"
        : EMPTY_HOURS;
    const side: Style = { ...small, left: "thin", right: "thin", shrink: true };
    const rainy = (c: "gerimis" | "hujan"): Style => ({
      ...side,
      bold: w.condition === c,
    });
    if (i < WEATHER_PERIODS.length - 1) b.put(`B${r}:F${r}`, "", small);
    else
      b.put(`B${r}:E${r}`, "Jumlah Tenaga Kerja", {
        ...head10,
        italic: true,
      }).put(
        `F${r}`,
        num(total, 0, sumRows.map((x) => `G${x}`).join("+") || undefined),
        { ...side, h: "center", top: "thin" },
      );
    b.put(`G${r}:I${r}`, WEATHER_LABEL[period], side)
      .put(`J${r}`, w.condition === "baik" ? "v" : "", {
        ...side,
        font: "tick",
        h: "center",
      })
      .put(`K${r}:M${r}`, hours("gerimis"), rainy("gerimis"))
      .put(`N${r}:P${r}`, hours("hujan"), rainy("hujan"));
  });

  // ---- Bahan, masalah ----
  const plainHead: Style = {
    ...head10,
    bold: false,
    fill: undefined,
    shrink: true,
    wrap: false,
  };
  const materialHead = () => {
    const at = b.row(LINE);
    b.put(`B${at}:F${at}`, "Bahan dan alat yang diterima", plainHead)
      .put(`G${at}:I${at}`, "Volume / Jumlah", plainHead)
      .put(`J${at}:M${at}`, "Bahan dan alat yang ditolak", plainHead)
      .put(`N${at}:P${at}`, "Volume", plainHead);
  };
  const materialRow = (cells: MaterialRow["cells"] | null, cut = false) => {
    const at = b.row(LINE);
    const side: Style = { ...small, left: "thin", right: "thin" };
    b.put(`B${at}:F${at}`, cut ? NEXT : (cells?.[0] ?? ""), {
      ...side,
      ...(cut ? pointer : {}),
    })
      .put(`G${at}:I${at}`, cells?.[1] ?? "", side)
      .put(`J${at}:M${at}`, cells?.[2] ?? "", side)
      .put(`N${at}:P${at}`, cells?.[3] ?? "", side);
  };
  const issueHead = () => {
    const at = b.row(LINE);
    b.put(`B${at}:I${at}`, "Masalah yang timbul", head10).put(
      `J${at}:P${at}`,
      "Penyelesaian",
      head10,
    );
  };
  const issueRow = (x: Row | undefined, cut = false) => {
    const at = b.row(LINE);
    b.put(`B${at}:I${at}`, cut ? NEXT : (x?.left ?? ""), {
      ...small,
      ...(cut ? pointer : {}),
    }).put(`J${at}:P${at}`, x?.right ?? "", { ...small, left: "thin" });
  };
  materialHead();
  for (let i = 0; i < MATERIAL_ROWS; i++)
    materialRow(
      material[i]?.cells ??
        (material.length ? null : [`${i + 1}.`, "", "", ""]),
      i === material.length && moreMaterial.length > 0,
    );
  issueHead();
  for (let i = 0; i < ISSUE_ROWS; i++)
    issueRow(issues[i], i === issues.length && moreIssues.length > 0);

  // ---- Tanda tangan dan catatan ----
  r = b.row(8);
  b.put(`B${r}:P${r}`, null, { top: "thin" });
  signatures(b, 2, 16, settings.signatories, 10);
  b.row(6);
  for (let i = 0; i < NOTE_ROWS; i++) {
    r = b.row(15);
    const cut = i === notes.length && moreNotes.length > 0;
    b.put(`B${r}`, i ? "" : "Catatan :", {
      size: 10,
      ...(i ? {} : { top: "thin" }),
    }).put(`C${r}:P${r}`, cut ? NEXT : (notes[i] ?? ""), {
      size: 10,
      ...(i ? {} : { top: "thin" }),
      ...(cut ? pointer : {}),
    });
  }
  b.frame(`B${pageTop}:P${b.last}`, "medium");

  // ---- Halaman lanjutan ----
  const breaks: number[] = [];
  // Formulir utama selalu satu halaman; nama pejabat yang panjang mengecilkannya.
  const { print } = b.sheet;
  const used = b.sheet.rows.reduce((s, h) => s + h, 0);
  print.scale = Math.min(
    print.scale,
    Math.floor((print.scale * pageHeight(print) * 0.98) / used),
  );
  /** Tinggi lembar yang boleh dipakai satu halaman; sisakan 2% untuk Excel. */
  const limit = pageHeight(print) * 0.98;
  const height = (a: number) =>
    b.sheet.rows.slice(a - 1).reduce((s, h) => s + h, 0);
  let top = pageTop;
  const nextPage = () => {
    breaks.push(b.last);
    top = header();
    const at = b.row(15);
    b.put(`B${at}:P${at}`, "URAIAN (LANJUTAN)", {
      size: 11,
      bold: true,
      h: "center",
      bottom: "thin",
    });
  };
  const close = () => b.frame(`B${top}:P${b.last}`, "medium");
  const section = <T>(
    rest: readonly T[],
    title: () => void,
    draw: (x: T) => void,
  ) => {
    if (!rest.length) return;
    const start = () => pageStarts.at(-1) ?? 1;
    if (!breaks.length) nextPage();
    else if (height(start()) + LINE * 3 > limit) {
      close();
      nextPage();
    }
    title();
    for (const x of rest) {
      if (height(start()) + LINE > limit) {
        close();
        nextPage();
        title();
      }
      draw(x);
    }
  };
  section(
    moreActivities,
    () => {
      const at = b.row(LINE);
      b.put(`B${at}`, "NO", head10).put(
        `C${at}:P${at}`,
        "KEGIATAN HARI INI (LANJUTAN)",
        head10,
      );
    },
    (x) => {
      const at = b.row(LINE);
      b.put(`B${at}`, x.no, { ...form, h: "center" }).put(
        `C${at}:P${at}`,
        x.left,
        { ...form, left: "thin" },
      );
    },
  );
  section(moreMaterial, materialHead, (x) => materialRow(x.cells));
  section(moreIssues, issueHead, (x) => issueRow(x));
  section(
    moreNotes,
    () => {
      const at = b.row(LINE);
      b.put(`B${at}:P${at}`, "Catatan (lanjutan)", head10);
    },
    (x) => {
      const at = b.row(LINE);
      b.put(`B${at}`, "", small).put(`C${at}:P${at}`, x, small);
    },
  );
  if (breaks.length) close();
  print.breaks = breaks;
  print.area = { r1: 1, c1: 1, r2: b.last, c2: COLS.length };
  return b.sheet;
}
