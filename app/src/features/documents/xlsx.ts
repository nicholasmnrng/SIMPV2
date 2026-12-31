import { zip } from "@/shared/xlsx/zip";
import {
  type Cell,
  colPoints,
  columnName,
  type NumberFormat,
  type OfficeDocument,
  plainNumber,
  screenColPoints,
  type Range,
  type Sheet,
  type Style,
} from "./sheet";

/*
 * Penulis .xlsx dari model lembar: gaya, gabungan sel, rumus beserta hasilnya,
 * gambar, grafik dan pengaturan cetak. Teks proyek selalu ditulis sebagai teks,
 * tidak pernah sebagai rumus; tidak ada tautan keluar maupun nama terdefinisi
 * selain area dan judul cetak.
 */

const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REL =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PKG = "http://schemas.openxmlformats.org/package/2006/relationships";
const DRAW = "http://schemas.openxmlformats.org/drawingml/2006";
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const EMU = 12700;

const esc = (s: string) =>
  s
    // Karakter kendali tidak sah di XML 1.0.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

function formatCode(f: NumberFormat): string {
  if (f.kind === "integer") return "0";
  const digits = `0${f.dp ? `.${"0".repeat(f.dp)}` : ""}`;
  if (f.kind === "percent") return `${digits}%`;
  const zero = { dash: '_(* "-"_)', blank: "", zero: `_(* ${digits}_)` }[
    f.kind
  ];
  return `_(* #,##${digits}_);_(* \\(#,##${digits}\\);${zero};_(@_)`;
}

const FONT = { narrow: "Arial Narrow", arial: "Arial", tick: "Wingdings" };

/** Daftar unik bagian gaya; indeksnya dipakai <xf>. */
class Pool {
  private readonly index = new Map<string, number>();
  constructor(initial: string[] = []) {
    initial.forEach((x) => this.add(x));
  }
  add(xml: string): number {
    const i = this.index.get(xml) ?? this.index.size;
    this.index.set(xml, i);
    return i;
  }
  get xml(): string[] {
    return [...this.index.keys()];
  }
}

class Styles {
  private readonly fonts = new Pool([
    '<font><sz val="11"/><name val="Calibri"/><family val="2"/></font>',
  ]);
  private readonly fills = new Pool([
    '<fill><patternFill patternType="none"/></fill>',
    '<fill><patternFill patternType="gray125"/></fill>',
  ]);
  private readonly borders = new Pool([
    "<border><left/><right/><top/><bottom/><diagonal/></border>",
  ]);
  private readonly formats = new Pool();
  private readonly xfs = new Pool([
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
  ]);

  id(s: Style): number {
    const font = this.fonts.add(
      `<font>${s.bold ? "<b/>" : ""}${s.italic ? "<i/>" : ""}${s.underline ? "<u/>" : ""}<sz val="${s.size ?? 11}"/>${s.color ? `<color rgb="FF${s.color}"/>` : ""}<name val="${FONT[s.font ?? "narrow"]}"/>${s.font === "tick" ? '<charset val="2"/>' : '<family val="2"/>'}</font>`,
    );
    const fill = s.fill
      ? this.fills.add(
          `<fill><patternFill patternType="solid"><fgColor rgb="FF${s.fill}"/><bgColor indexed="64"/></patternFill></fill>`,
        )
      : 0;
    const edge = (tag: "left" | "right" | "top" | "bottom") => {
      const style = s[tag];
      return style
        ? `<${tag} style="${style}"><color auto="1"/></${tag}>`
        : `<${tag}/>`;
    };
    const border = this.borders.add(
      `<border>${edge("left")}${edge("right")}${edge("top")}${edge("bottom")}<diagonal/></border>`,
    );
    const format = s.format
      ? 164 + this.formats.add(esc(formatCode(s.format)))
      : 0;
    const align = [
      s.h ? `horizontal="${s.h}"` : "",
      `vertical="${s.v ?? "center"}"`,
      s.wrap ? 'wrapText="1"' : "",
      s.shrink && !s.wrap ? 'shrinkToFit="1"' : "",
      s.indent ? `indent="${s.indent}"` : "",
    ]
      .filter(Boolean)
      .join(" ");
    return this.xfs.add(
      `<xf numFmtId="${format}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment ${align}/></xf>`,
    );
  }

  xml(): string {
    const block = (tag: string, items: string[]) =>
      `<${tag} count="${items.length}">${items.join("")}</${tag}>`;
    const formats = this.formats.xml.map(
      (code, i) => `<numFmt numFmtId="${164 + i}" formatCode="${code}"/>`,
    );
    return `${HEAD}<styleSheet xmlns="${MAIN}">${formats.length ? block("numFmts", formats) : ""}${block("fonts", this.fonts.xml)}${block("fills", this.fills.xml)}${block("borders", this.borders.xml)}<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>${block("cellXfs", this.xfs.xml)}<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  }
}

const address = (r: number, c: number) => `${columnName(c)}${r}`;
const absolute = (x: Range) =>
  `$${columnName(x.c1)}$${x.r1}:$${columnName(x.c2)}$${x.r2}`;
const quoted = (name: string) => `'${name.replace(/'/g, "''")}'`;

function cellXml(
  r: number,
  c: number,
  cell: Cell,
  styles: Styles,
  strings: Pool,
): string {
  const at = `<c r="${address(r, c)}" s="${styles.id(cell.style)}"`;
  const v = cell.value;
  if (!v) return `${at}/>`;
  const f = v.formula ? `<f>${esc(v.formula)}</f>` : "";
  if ("n" in v) return `${at}>${f}<v>${plainNumber(v.n, v.dp)}</v></c>`;
  if (cell.style.font === "tick")
    return `${at} t="s"><v>${strings.add(v.text ? "\u00fc" : "")}</v></c>`;
  return f
    ? `${at} t="str">${f}<v>${esc(v.text)}</v></c>`
    : `${at} t="s"><v>${strings.add(esc(v.text))}</v></c>`;
}

function sheetXml(
  sheet: Sheet,
  active: boolean,
  styles: Styles,
  strings: Pool,
  drawing: boolean,
): string {
  const { print } = sheet;
  const cols = sheet.cols
    .map(
      (w, i) =>
        `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`,
    )
    .join("");
  const rows = sheet.rows
    .map((height, i) => {
      const cells = [...(sheet.cells.get(i + 1) ?? [])]
        .sort(([a], [b]) => a - b)
        .map(([c, cell]) => cellXml(i + 1, c, cell, styles, strings))
        .join("");
      return `<row r="${i + 1}" ht="${height}" customHeight="1">${cells}</row>`;
    })
    .join("");
  const merges = sheet.merges.map(
    (m) => `<mergeCell ref="${address(m.r1, m.c1)}:${address(m.r2, m.c2)}"/>`,
  );
  const [left, right, top, bottom] = print.margins;
  const breaks = print.breaks.map(
    (r) => `<brk id="${r}" max="16383" man="1"/>`,
  );
  return [
    `${HEAD}<worksheet xmlns="${MAIN}" xmlns:r="${REL}">`,
    `<sheetViews><sheetView showGridLines="0"${active ? ' tabSelected="1"' : ""} view="pageBreakPreview" zoomScale="70" zoomScaleNormal="70" zoomScaleSheetLayoutView="70" workbookViewId="0"/></sheetViews>`,
    `<sheetFormatPr defaultRowHeight="15"/><cols>${cols}</cols><sheetData>${rows}</sheetData>`,
    merges.length
      ? `<mergeCells count="${merges.length}">${merges.join("")}</mergeCells>`
      : "",
    print.centered ? '<printOptions horizontalCentered="1"/>' : "",
    `<pageMargins left="${left}" right="${right}" top="${top}" bottom="${bottom}" header="0.2" footer="0.12"/>`,
    `<pageSetup paperSize="9" scale="${print.scale}" orientation="${print.landscape ? "landscape" : "portrait"}"/>`,
    // Kaki halaman tetap 7 poin walau lembarnya diperkecil.
    `<headerFooter scaleWithDoc="0"><oddFooter>${esc(`&L&"Arial,Regular"&7${print.footer.replace(/&/g, "&&")}&R&"Arial,Regular"&7Halaman &P dari &N`)}</oddFooter></headerFooter>`,
    breaks.length
      ? `<rowBreaks count="${breaks.length}" manualBreakCount="${breaks.length}">${breaks.join("")}</rowBreaks>`
      : "",
    drawing ? '<drawing r:id="rId1"/>' : "",
    "</worksheet>",
  ].join("");
}

/**
 * Posisi poin cetak dari kiri atas lembar → sel dan sisa EMU. Sisa kolom memakai
 * lebar layar karena begitulah Excel menyimpan jangkar gambar.
 */
function anchor(sheet: Sheet, x: number, y: number): string {
  const find = (sizes: number[], at: number) => {
    let i = 0;
    let rest = at;
    for (; i < sizes.length - 1 && rest >= (sizes[i] ?? 0) - 0.01; i++)
      rest -= sizes[i] ?? 0;
    return [i, Math.max(0, rest)] as const;
  };
  const [col, dx] = find(sheet.cols.map(colPoints), x);
  const [row, dy] = find(sheet.rows, y);
  const screen = (dx * screenColPoints(1)) / colPoints(1);
  return `<xdr:col>${col}</xdr:col><xdr:colOff>${Math.round(screen * EMU)}</xdr:colOff><xdr:row>${row}</xdr:row><xdr:rowOff>${Math.round(dy * EMU)}</xdr:rowOff>`;
}

/** Kotak satu rentang dalam poin dari kiri atas lembar. */
export function boxOf(sheet: Sheet, at: Range) {
  const sum = (sizes: number[], a: number, b: number) =>
    sizes.slice(a, b).reduce((s, x) => s + x, 0);
  const cols = sheet.cols.map(colPoints);
  return {
    x: sum(cols, 0, at.c1 - 1),
    y: sum(sheet.rows, 0, at.r1 - 1),
    w: sum(cols, at.c1 - 1, at.c2),
    h: sum(sheet.rows, at.r1 - 1, at.r2),
  };
}

/** Gambar diperkecil utuh dan dipusatkan pada rentangnya. */
export function fitPicture(
  box: { x: number; y: number; w: number; h: number },
  p: { width: number; height: number },
) {
  const pad = 4;
  const k = Math.min((box.w - pad * 2) / p.width, (box.h - pad * 2) / p.height);
  const w = p.width * k;
  const h = p.height * k;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

function chartXml(sheet: Sheet, chart: NonNullable<Sheet["chart"]>): string {
  const plot = boxOf(sheet, chart.at).w;
  const full =
    plot +
    boxOf(sheet, { ...chart.at, c1: chart.scaleCol, c2: chart.scaleCol }).w;
  const ref = (row: number) =>
    `${quoted(sheet.name)}!${absolute({ r1: row, r2: row, c1: chart.at.c1, c2: chart.at.c2 })}`;
  const series = chart.series
    .map((s, i) => {
      const points = s.values
        .map((v, k) =>
          v === null ? "" : `<c:pt idx="${k}"><c:v>${v}</c:v></c:pt>`,
        )
        .join("");
      const line = `<a:ln w="28575"><a:solidFill><a:srgbClr val="${s.color}"/></a:solidFill></a:ln>`;
      return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx><c:v>${esc(s.name)}</c:v></c:tx><c:spPr>${line}</c:spPr><c:marker><c:symbol val="circle"/><c:size val="6"/><c:spPr><a:solidFill><a:srgbClr val="${s.color}"/></a:solidFill><a:ln><a:solidFill><a:srgbClr val="${s.color}"/></a:solidFill></a:ln></c:spPr></c:marker><c:val><c:numRef><c:f>${esc(ref(s.row))}</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${s.values.length}"/>${points}</c:numCache></c:numRef></c:val><c:smooth val="0"/></c:ser>`;
    })
    .join("");
  const none = "<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>";
  return `${HEAD}<c:chartSpace xmlns:c="${DRAW}/chart" xmlns:a="${DRAW}/main" xmlns:r="${REL}"><c:roundedCorners val="0"/><c:chart><c:autoTitleDeleted val="1"/><c:plotArea><c:layout><c:manualLayout><c:layoutTarget val="inner"/><c:xMode val="edge"/><c:yMode val="edge"/><c:x val="0"/><c:y val="0"/><c:w val="${plot / full}"/><c:h val="1"/></c:manualLayout></c:layout><c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${series}<c:marker val="1"/><c:axId val="1001"/><c:axId val="1002"/></c:lineChart><c:catAx><c:axId val="1001"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="1"/><c:axPos val="b"/><c:crossAx val="1002"/></c:catAx><c:valAx><c:axId val="1002"/><c:scaling><c:orientation val="minMax"/><c:max val="100"/><c:min val="0"/></c:scaling><c:delete val="0"/><c:axPos val="r"/><c:numFmt formatCode="0" sourceLinked="0"/><c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="1001"/><c:crosses val="max"/><c:crossBetween val="between"/><c:majorUnit val="10"/></c:valAx>${none}</c:plotArea><c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>${none}</c:chartSpace>`;
}

interface Part {
  name: string;
  data: Uint8Array;
}
const relationships = (items: string[]) =>
  `${HEAD}<Relationships xmlns="${PKG}">${items.join("")}</Relationships>`;
const relationship = (id: string, type: string, target: string) =>
  `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`;

export function toXlsx(doc: OfficeDocument): Buffer {
  const styles = new Styles();
  const strings = new Pool();
  const files: Part[] = [];
  const overrides: string[] = [];
  const add = (name: string, xml: string, type?: string) => {
    files.push({ name, data: Buffer.from(xml) });
    if (type)
      overrides.push(`<Override PartName="/${name}" ContentType="${type}"/>`);
  };
  const OFFICE = "application/vnd.openxmlformats-officedocument";
  let media = 0;
  let charts = 0;
  const activeName = doc.printed.at(-1);

  doc.sheets.forEach((sheet, i) => {
    const no = i + 1;
    const hasDrawing = sheet.pictures.length > 0 || sheet.chart !== null;
    add(
      `xl/worksheets/sheet${no}.xml`,
      sheetXml(sheet, sheet.name === activeName, styles, strings, hasDrawing),
      `${OFFICE}.spreadsheetml.worksheet+xml`,
    );
    if (!hasDrawing) return;
    add(
      `xl/worksheets/_rels/sheet${no}.xml.rels`,
      relationships([
        relationship("rId1", "drawing", `../drawings/drawing${no}.xml`),
      ]),
    );
    const links: string[] = [];
    const shapes: string[] = [];
    const place = (x: number, y: number, w: number, h: number, body: string) =>
      shapes.push(
        `<xdr:twoCellAnchor editAs="twoCell"><xdr:from>${anchor(sheet, x, y)}</xdr:from><xdr:to>${anchor(sheet, x + w, y + h)}</xdr:to>${body}<xdr:clientData/></xdr:twoCellAnchor>`,
      );
    for (const { picture, at } of sheet.pictures) {
      media += 1;
      const ext = picture.type;
      files.push({ name: `xl/media/image${media}.${ext}`, data: picture.data });
      const id = `rId${links.length + 1}`;
      links.push(relationship(id, "image", `../media/image${media}.${ext}`));
      const { x, y, w, h } = fitPicture(boxOf(sheet, at), picture);
      place(
        x,
        y,
        w,
        h,
        `<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${shapes.length + 2}" name="Gambar ${media}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${Math.round(w * EMU)}" cy="${Math.round(h * EMU)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic>`,
      );
    }
    if (sheet.chart) {
      charts += 1;
      add(
        `xl/charts/chart${charts}.xml`,
        chartXml(sheet, sheet.chart),
        `${OFFICE}.drawingml.chart+xml`,
      );
      const id = `rId${links.length + 1}`;
      links.push(relationship(id, "chart", `../charts/chart${charts}.xml`));
      const { x, y, w, h } = boxOf(sheet, {
        ...sheet.chart.at,
        c2: sheet.chart.scaleCol,
      });
      place(
        x,
        y,
        w,
        h,
        `<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${shapes.length + 2}" name="Kurva S"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="${DRAW}/chart"><c:chart xmlns:c="${DRAW}/chart" r:id="${id}"/></a:graphicData></a:graphic></xdr:graphicFrame>`,
      );
    }
    add(
      `xl/drawings/drawing${no}.xml`,
      `${HEAD}<xdr:wsDr xmlns:xdr="${DRAW}/spreadsheetDrawing" xmlns:a="${DRAW}/main" xmlns:r="${REL}">${shapes.join("")}</xdr:wsDr>`,
      `${OFFICE}.drawing+xml`,
    );
    add(`xl/drawings/_rels/drawing${no}.xml.rels`, relationships(links));
  });

  const names = doc.sheets.flatMap((s, i) => {
    const { area, titles } = s.print;
    const name = (kind: string, ref: string) =>
      `<definedName name="_xlnm.${kind}" localSheetId="${i}">${esc(`${quoted(s.name)}!${ref}`)}</definedName>`;
    return [
      name("Print_Area", absolute(area)),
      ...(titles ? [name("Print_Titles", `$${titles[0]}:$${titles[1]}`)] : []),
    ];
  });
  const activeTab = Math.max(
    0,
    doc.sheets.findIndex((s) => s.name === activeName),
  );
  add(
    "xl/workbook.xml",
    `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><bookViews><workbookView activeTab="${activeTab}"/></bookViews><sheets>${doc.sheets
      .map(
        (s, i) =>
          `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`,
      )
      .join(
        "",
      )}</sheets><definedNames>${names.join("")}</definedNames><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`,
    `${OFFICE}.spreadsheetml.sheet.main+xml`,
  );
  add(
    "xl/_rels/workbook.xml.rels",
    relationships([
      ...doc.sheets.map((_, i) =>
        relationship(
          `rId${i + 1}`,
          "worksheet",
          `worksheets/sheet${i + 1}.xml`,
        ),
      ),
      relationship("rIdGaya", "styles", "styles.xml"),
      relationship("rIdTeks", "sharedStrings", "sharedStrings.xml"),
    ]),
  );
  add("xl/styles.xml", styles.xml(), `${OFFICE}.spreadsheetml.styles+xml`);
  add(
    "xl/sharedStrings.xml",
    `${HEAD}<sst xmlns="${MAIN}" uniqueCount="${strings.xml.length}">${strings.xml.map((s) => `<si><t xml:space="preserve">${s}</t></si>`).join("")}</sst>`,
    `${OFFICE}.spreadsheetml.sharedStrings+xml`,
  );
  add(
    "_rels/.rels",
    relationships([relationship("rId1", "officeDocument", "xl/workbook.xml")]),
  );
  const types = `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>${overrides.join("")}</Types>`;
  return zip([
    { name: "[Content_Types].xml", data: Buffer.from(types) },
    ...files.map((f) => ({ name: f.name, data: Buffer.from(f.data) })),
  ]);
}
