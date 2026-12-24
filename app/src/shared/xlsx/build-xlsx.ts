/**
 * Penyusun .xlsx sederhana untuk data uji sintetis (Vitest dan Playwright).
 * Tidak dipakai aplikasi. Teks disimpan sebagai shared string, angka sebagai
 * <v>, dan sel {f, v} sebagai rumus dengan nilai tersimpan seperti buatan Excel.
 */
import { crc32, deflateRawSync } from "node:zlib";

export type TestCell =
  | string
  | number
  | { formula: string; value: number }
  | { error: string }
  | { raw: string };

export interface TestSheet {
  name: string;
  /** Alamat → nilai, mis. { B14: "NO", H20: 1.5 }. */
  cells: Record<string, TestCell>;
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function zip(files: { name: string; data: Buffer }[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, "utf8");
    const body = deflateRawSync(f.data);
    const crc = crc32(f.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(f.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    locals.push(local, name, body);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(f.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);
    offset += 30 + name.length + body.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

function sortKey(addr: string): [number, number] {
  const m = addr.match(/^([A-Z]+)(\d+)$/);
  if (!m) throw new Error(`Alamat sel tidak sah: ${addr}`);
  let col = 0;
  for (const ch of m[1] ?? "") col = col * 26 + ch.charCodeAt(0) - 64;
  return [Number(m[2]), col];
}

export function buildXlsx(sheets: readonly TestSheet[]): Buffer {
  const strings: string[] = [];
  const stringIndex = new Map<string, number>();
  const sst = (s: string) => {
    let i = stringIndex.get(s);
    if (i == null) {
      i = strings.length;
      strings.push(s);
      stringIndex.set(s, i);
    }
    return i;
  };

  const sheetXml = sheets.map((sheet) => {
    const byRow = new Map<number, string[]>();
    const addrs = Object.keys(sheet.cells).sort((a, b) => {
      const [ra, ca] = sortKey(a);
      const [rb, cb] = sortKey(b);
      return ra - rb || ca - cb;
    });
    for (const addr of addrs) {
      const v = sheet.cells[addr];
      if (v === undefined) continue;
      const [row] = sortKey(addr);
      let xml: string;
      if (typeof v === "string")
        xml = `<c r="${addr}" t="s"><v>${sst(v)}</v></c>`;
      else if (typeof v === "number") xml = `<c r="${addr}"><v>${v}</v></c>`;
      else if ("formula" in v)
        xml = `<c r="${addr}"><f>${esc(v.formula)}</f><v>${v.value}</v></c>`;
      else if ("error" in v)
        xml = `<c r="${addr}" t="e"><v>${esc(v.error)}</v></c>`;
      else xml = `<c r="${addr}"><v>${esc(v.raw)}</v></c>`;
      const list = byRow.get(row) ?? [];
      list.push(xml);
      byRow.set(row, list);
    }
    const rows = [...byRow.entries()]
      .map(([r, cells]) => `<row r="${r}">${cells.join("")}</row>`)
      .join("");
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`;
  });

  const NS =
    'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const REL_NS =
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook ${NS} ${REL_NS}><sheets>${sheets
    .map(
      (s, i) =>
        `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`,
    )
    .join("")}</sheets></workbook>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
    )
    .join(
      "",
    )}<Relationship Id="rIdS" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>`;
  const shared = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><sst ${NS} count="${strings.length}" uniqueCount="${strings.length}">${strings
    .map((s) => `<si><t xml:space="preserve">${esc(s)}</t></si>`)
    .join("")}</sst>`;
  const types = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
    )
    .join(
      "",
    )}<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>`;
  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;

  return zip([
    { name: "[Content_Types].xml", data: Buffer.from(types) },
    { name: "_rels/.rels", data: Buffer.from(rootRels) },
    { name: "xl/workbook.xml", data: Buffer.from(workbook) },
    { name: "xl/_rels/workbook.xml.rels", data: Buffer.from(rels) },
    ...sheetXml.map((x, i) => ({
      name: `xl/worksheets/sheet${i + 1}.xml`,
      data: Buffer.from(x),
    })),
    { name: "xl/sharedStrings.xml", data: Buffer.from(shared) },
  ]);
}
