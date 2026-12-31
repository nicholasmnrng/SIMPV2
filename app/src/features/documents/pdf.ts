import PDFDocument from "pdfkit";
import { lineHeight, NARROW, textWidth, wrapText } from "./metrics";
import {
  type Cell,
  colPoints,
  displayNumber,
  type Edge,
  type OfficeDocument,
  pagesOf,
  paperSize,
  type Range,
  type Sheet,
} from "./sheet";
import { boxOf, fitPicture } from "./xlsx";

/*
 * Penggambar PDF dari model lembar yang sama dengan Excel. Memakai Helvetica
 * bawaan pembaca PDF; huruf sempit dibuat dengan skala mendatar 82% sehingga
 * lebarnya sama dengan Arial Narrow pada master tanpa menyertakan font kantor.
 */

const LINE: Record<Edge, number> = {
  hair: 0.35,
  thin: 0.75,
  medium: 1.75,
  double: 0.75,
};
const PAD = 3;

const REPLACE: Record<string, string> = {
  "\u00a0": " ",
  "\u202f": " ",
  "\u2009": " ",
  "\u2212": "-",
  "\u2010": "-",
  "\u2011": "-",
  "\u2264": "<=",
  "\u2265": ">=",
  "\u2260": "<>",
  "\u2248": "~",
  "\u2032": "'",
  "\u2033": '"',
  "\u2300": "\u00d8",
  "\u2205": "\u00d8",
  "\u03a6": "\u00d8",
  "\u03c6": "\u00f8",
  "\u2192": "->",
  "\u221a": "V",
  "\u03a9": "Ohm",
  "\u2126": "Ohm",
  "\u03bc": "\u00b5",
};
/** Karakter di atas U+00FF yang tetap ada di huruf bawaan PDF (WinAnsi). */
const WIN_ANSI = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";

/** Huruf di luar WinAnsi diganti padanan terdekat, bukan dihilangkan diam-diam. */
export function printable(value: string): string {
  let out = "";
  for (const ch of value) {
    const code = ch.codePointAt(0) ?? 0;
    if (REPLACE[ch] !== undefined) out += REPLACE[ch];
    else if (code < 0x20 || (code >= 0x7f && code < 0xa0))
      out += ch === "\n" ? ch : " ";
    else if (code <= 0xff || WIN_ANSI.includes(ch)) out += ch;
    else {
      const base = ch.normalize("NFKD").replace(/[^\u0020-\u00ff]/g, "");
      out += base || "?";
    }
  }
  return out;
}

type Pdf = InstanceType<typeof PDFDocument>;

function drawText(
  pdf: Pdf,
  cell: Cell,
  box: { x: number; y: number; w: number; h: number },
) {
  const { value, style } = cell;
  if (!value) return;
  const raw = "n" in value ? displayNumber(value, style.format) : value.text;
  if (!raw) return;
  let size = style.size ?? 11;
  if (style.font === "tick") {
    // Digambar sebagai garis agar tidak bergantung pada huruf simbol.
    const [cx, cy] = [box.x + box.w / 2, box.y + box.h / 2];
    pdf
      .moveTo(cx - 3.5, cy)
      .lineTo(cx - 1, cy + 3)
      .lineTo(cx + 4, cy - 3.5)
      .lineWidth(1.1)
      .strokeColor("black")
      .stroke();
    return;
  }
  const content = printable(raw);
  const narrow = style.font !== "arial";
  const indent = (style.indent ?? 0) * 7;
  const room = box.w - PAD * 2 - indent;
  const face = () => ({ size, bold: style.bold, narrow });
  if (style.shrink && !style.wrap) {
    const w = textWidth(content, face());
    if (w > room) size = Math.max(1, (size * room) / w);
  }
  const lines = style.wrap
    ? wrapText(content, room * 0.985, face())
    : content.split("\n");
  const total = lines.length * lineHeight(size);
  const top =
    style.v === "top"
      ? box.y + 1
      : style.v === "bottom"
        ? box.y + box.h - total - 1
        : box.y + (box.h - total) / 2;
  const h = style.h ?? ("n" in value ? "right" : "left");
  const name = `Helvetica${style.bold || style.italic ? "-" : ""}${style.bold ? "Bold" : ""}${style.italic ? "Oblique" : ""}`;
  pdf
    .font(name)
    .fontSize(size)
    .fillColor(style.color ? `#${style.color}` : "black");
  lines.forEach((line, i) => {
    if (!line) return;
    const w = textWidth(line, face());
    const x =
      h === "center"
        ? box.x + (box.w - w) / 2
        : h === "right"
          ? box.x + box.w - PAD - indent - w
          : box.x + PAD + indent;
    const y = top + i * lineHeight(size) + size * 0.1;
    pdf.save();
    pdf.translate(x, y);
    if (narrow) pdf.scale(NARROW, 1);
    pdf.text(line, 0, 0, { lineBreak: false });
    pdf.restore();
    if (style.underline)
      pdf
        .moveTo(x, y + size * 0.98)
        .lineTo(x + w, y + size * 0.98)
        .lineWidth(size * 0.06)
        .strokeColor("black")
        .stroke();
  });
}

function drawRows(
  pdf: Pdf,
  sheet: Sheet,
  from: number,
  to: number,
  y0: number,
) {
  const { area } = sheet.print;
  const xs = [0];
  for (const w of sheet.cols) xs.push((xs.at(-1) ?? 0) + colPoints(w));
  const left = xs[area.c1 - 1] ?? 0;
  const x = (c: number) => (xs[c - 1] ?? 0) - left;
  const ys = new Map<number, number>();
  let y = y0;
  for (let r = from; r <= to; r++) {
    ys.set(r, y);
    y += sheet.rows[r - 1] ?? 0;
  }
  ys.set(to + 1, y);
  const yAt = (r: number) => ys.get(Math.max(from, Math.min(r, to + 1))) ?? 0;
  const boxAt = (m: Range) => ({
    x: x(m.c1),
    y: yAt(m.r1),
    w: x(m.c2 + 1) - x(m.c1),
    h: yAt(m.r2 + 1) - yAt(m.r1),
  });
  const merged = new Map<string, Range>();
  const covered = new Set<string>();
  for (const m of sheet.merges) {
    if (m.r2 < from || m.r1 > to) continue;
    for (let r = m.r1; r <= m.r2; r++)
      for (let c = m.c1; c <= m.c2; c++) covered.add(`${r},${c}`);
    merged.set(`${m.r1},${m.c1}`, m);
  }
  const edges: { edge: Edge; line: [number, number, number, number] }[] = [];
  const texts: (() => void)[] = [];
  for (let r = from; r <= to; r++)
    for (const [c, cell] of sheet.cells.get(r) ?? []) {
      if (c < area.c1 || c > area.c2) continue;
      const own = boxAt({ r1: r, r2: r, c1: c, c2: c });
      const { style } = cell;
      if (style.fill)
        pdf.rect(own.x, own.y, own.w + 0.2, own.h + 0.2).fill(`#${style.fill}`);
      const [x1, y1, x2, y2] = [own.x, own.y, own.x + own.w, own.y + own.h];
      if (style.top) edges.push({ edge: style.top, line: [x1, y1, x2, y1] });
      if (style.bottom)
        edges.push({ edge: style.bottom, line: [x1, y2, x2, y2] });
      if (style.left) edges.push({ edge: style.left, line: [x1, y1, x1, y2] });
      if (style.right)
        edges.push({ edge: style.right, line: [x2, y1, x2, y2] });
      const m = merged.get(`${r},${c}`);
      if (m) texts.push(() => drawText(pdf, cell, boxAt(m)));
      else if (!covered.has(`${r},${c}`))
        texts.push(() => drawText(pdf, cell, own));
    }
  // Garis tebal digambar terakhir agar menutup garis tipis di tepi yang sama.
  edges.sort((a, b) => LINE[a.edge] - LINE[b.edge]);
  for (const { edge, line } of edges) {
    const [x1, y1, x2, y2] = line;
    pdf.lineWidth(LINE[edge]).lineCap("square").strokeColor("black");
    const offsets = edge === "double" ? [-1.1, 1.1] : [0];
    for (const o of offsets) {
      const flat = y1 === y2;
      pdf
        .moveTo(x1 + (flat ? 0 : o), y1 + (flat ? o : 0))
        .lineTo(x2 + (flat ? 0 : o), y2 + (flat ? o : 0))
        .stroke();
    }
  }
  for (const draw of texts) draw();
  return { left, height: y - y0 };
}

function drawChart(
  pdf: Pdf,
  sheet: Sheet,
  chart: NonNullable<Sheet["chart"]>,
  left: number,
) {
  const area = boxOf(sheet, chart.at);
  const x0 = area.x - left;
  const y = (v: number) =>
    area.y + area.h - (Math.max(0, Math.min(100, v)) / 100) * area.h;
  const scale = boxOf(sheet, {
    ...chart.at,
    c1: chart.scaleCol,
    c2: chart.scaleCol,
  });
  const right = scale.x - left;
  pdf.lineWidth(0.75).strokeColor("black");
  pdf.moveTo(right, y(0)).lineTo(right, y(100)).stroke();
  for (let v = 0; v <= 100; v += 10) {
    pdf
      .moveTo(right, y(v))
      .lineTo(right + 5, y(v))
      .stroke();
    pdf
      .font("Helvetica")
      .fontSize(10)
      .fillColor("black")
      .text(String(v), right + 8, y(v) - 5, { lineBreak: false });
  }
  const cols = sheet.cols.slice(chart.at.c1 - 1, chart.at.c2).map(colPoints);
  const centers: number[] = [];
  let at = x0;
  for (const w of cols) {
    centers.push(at + w / 2);
    at += w;
  }
  for (const s of chart.series) {
    pdf.lineWidth(2.25).strokeColor(`#${s.color}`);
    let open = false;
    s.values.forEach((v, i) => {
      const cx = centers[i];
      if (v === null || cx === undefined) {
        open = false;
        return;
      }
      if (open) pdf.lineTo(cx, y(v));
      else pdf.moveTo(cx, y(v));
      open = true;
    });
    pdf.stroke();
    s.values.forEach((v, i) => {
      const cx = centers[i];
      if (v !== null && cx !== undefined)
        pdf.circle(cx, y(v), 3).fill(`#${s.color}`);
    });
  }
}

export async function toPdf(doc: OfficeDocument): Promise<Buffer> {
  const pdf = new PDFDocument({
    autoFirstPage: false,
    margin: 0,
    info: { Title: doc.title, Creator: "SIMP", Producer: "SIMP" },
  });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    pdf.on("data", (c: Buffer) => chunks.push(c));
    pdf.on("end", () => resolve(Buffer.concat(chunks)));
    pdf.on("error", reject);
  });
  for (const sheet of doc.sheets) {
    if (!doc.printed.includes(sheet.name)) continue;
    const { print } = sheet;
    const [width, height] = paperSize(print.landscape);
    const [ml, mr, mt, mb] = print.margins.map((m) => m * 72) as [
      number,
      number,
      number,
      number,
    ];
    const k = print.scale / 100;
    const pages = pagesOf(sheet);
    const tops = [0];
    for (const h of sheet.rows) tops.push((tops.at(-1) ?? 0) + h);
    pages.forEach(([from, to], index) => {
      pdf.addPage({ size: [width, height], margin: 0 });
      const table = boxOf(sheet, print.area);
      const x = print.centered
        ? ml + Math.max(0, (width - ml - mr - table.w * k) / 2)
        : ml;
      pdf.save();
      pdf.translate(x, mt).scale(k);
      let y = 0;
      if (print.titles && from > print.titles[1])
        y = drawRows(pdf, sheet, print.titles[0], print.titles[1], 0).height;
      const { left, height: used } = drawRows(pdf, sheet, from, to, y);
      const shift = y - (tops[from - 1] ?? 0);
      // Gambar dan kurva memakai koordinat lembar; tampil sebatas halaman ini.
      pdf.save();
      pdf.rect(-5, y, table.w + 10, used).clip();
      pdf.translate(0, shift);
      for (const { picture, at } of sheet.pictures) {
        if (at.r2 < from || at.r1 > to) continue;
        const box = fitPicture(boxOf(sheet, at), picture);
        pdf.image(Buffer.from(picture.data), box.x - left, box.y, {
          width: box.w,
          height: box.h,
        });
      }
      if (sheet.chart && sheet.chart.at.r2 >= from && sheet.chart.at.r1 <= to)
        drawChart(pdf, sheet, sheet.chart, left);
      pdf.restore();
      pdf.restore();
      const foot = height - Math.min(mb, 24) / 2 - 6;
      const no = `Halaman ${index + 1} dari ${pages.length}`;
      pdf.font("Helvetica").fontSize(7).fillColor("black");
      pdf.text(printable(print.footer), ml, foot, { lineBreak: false });
      pdf.text(no, width - mr - pdf.widthOfString(no) - 4, foot, {
        lineBreak: false,
      });
    });
  }
  pdf.end();
  return done;
}
