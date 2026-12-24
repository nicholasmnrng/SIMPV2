/**
 * Pembaca .xlsx minimal untuk impor (hanya nilai sel, tanpa gaya atau gambar).
 * Berjalan di server (node:zlib). Berkas dari pengguna dianggap tidak tepercaya:
 * ukuran tiap bagian dibatasi dan format yang tidak dikenal ditolak dengan pesan.
 * Nilai angka disimpan sebagai teks <v> apa adanya agar pembulatan diputuskan
 * oleh pemanggil, bukan oleh floating point di sini.
 */
import { inflateRawSync } from "node:zlib";

export type CellValue =
  | { kind: "number"; raw: string }
  | { kind: "text"; text: string }
  | { kind: "bool"; value: boolean }
  | { kind: "error"; code: string };

export interface XlsxSheet {
  name: string;
  /** Baris (mulai 1) → kolom huruf → nilai. Sel kosong tidak dicatat. */
  rows: Map<number, Map<string, CellValue>>;
}

export interface XlsxWorkbook {
  sheetNames: string[];
  sheet(name: string): XlsxSheet;
}

export class XlsxError extends Error {}

/** Batas satu bagian XML setelah dekompresi (anti zip bomb). */
const MAX_PART_BYTES = 64 * 1024 * 1024;
const MAX_ENTRIES = 5000;

interface ZipEntry {
  method: number;
  compressedSize: number;
  size: number;
  offset: number;
}

function readZipDirectory(buf: Buffer): Map<string, ZipEntry> {
  const min = Math.max(0, buf.length - 65_557);
  let eocd = -1;
  for (let i = buf.length - 22; i >= min; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new XlsxError("Berkas bukan Excel .xlsx yang sah.");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  if (count === 0xffff || p === 0xffffffff || count > MAX_ENTRIES)
    throw new XlsxError(
      "Berkas Excel terlalu besar atau formatnya tidak didukung.",
    );

  const entries = new Map<string, ZipEntry>();
  for (let i = 0; i < count; i++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50)
      throw new XlsxError("Berkas Excel rusak.");
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    entries.set(name, {
      method: buf.readUInt16LE(p + 10),
      compressedSize: buf.readUInt32LE(p + 20),
      size: buf.readUInt32LE(p + 24),
      offset: buf.readUInt32LE(p + 42),
    });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function readPart(buf: Buffer, entry: ZipEntry): string {
  const h = entry.offset;
  if (h + 30 > buf.length || buf.readUInt32LE(h) !== 0x04034b50)
    throw new XlsxError("Berkas Excel rusak.");
  const start = h + 30 + buf.readUInt16LE(h + 26) + buf.readUInt16LE(h + 28);
  const data = buf.subarray(start, start + entry.compressedSize);
  if (entry.size > MAX_PART_BYTES)
    throw new XlsxError("Isi berkas Excel terlalu besar untuk diimpor.");
  let out: Buffer;
  if (entry.method === 0) out = data;
  else if (entry.method === 8) {
    try {
      out = inflateRawSync(data, { maxOutputLength: MAX_PART_BYTES });
    } catch {
      throw new XlsxError("Berkas Excel rusak atau terlalu besar.");
    }
  } else throw new XlsxError("Kompresi berkas Excel tidak didukung.");
  return out.toString("utf8");
}

const ENTITY: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

export function decodeXml(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code =
        e[1] === "x" || e[1] === "X"
          ? parseInt(e.slice(2), 16)
          : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : m;
    }
    return ENTITY[e] ?? m;
  });
}

function attrs(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of s.matchAll(/([\w:]+)="([^"]*)"/g))
    out[m[1] ?? ""] = decodeXml(m[2] ?? "");
  return out;
}

/** Teks <t> dalam satu <si>/<is>, tanpa teks fonetik (rPh). */
function richText(xml: string): string {
  const clean = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "");
  let out = "";
  for (const m of clean.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g))
    out += decodeXml(m[1] ?? "");
  return out;
}

export function columnIndex(col: string): number {
  let n = 0;
  for (const ch of col) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}

export function columnName(index: number): string {
  let s = "";
  let n = index;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function parseSheet(
  name: string,
  xml: string,
  strings: readonly string[],
): XlsxSheet {
  const rows = new Map<number, Map<string, CellValue>>();
  const data = xml.match(/<sheetData\b[^>]*>([\s\S]*)<\/sheetData>/)?.[1] ?? "";
  let rowNo = 0;
  for (const rm of data.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const ra = attrs(rm[1] ?? "");
    rowNo = ra.r ? Number(ra.r) : rowNo + 1;
    if (!Number.isInteger(rowNo) || rowNo < 1)
      throw new XlsxError(`Sheet ${name}: nomor baris tidak sah.`);
    const cells = new Map<string, CellValue>();
    let colNo = 0;
    for (const cm of (rm[2] ?? "").matchAll(
      /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g,
    )) {
      const ca = attrs(cm[1] ?? "");
      const ref = ca.r?.match(/^([A-Z]{1,3})(\d+)$/);
      colNo = ref ? columnIndex(ref[1] ?? "A") : colNo + 1;
      const inner = cm[2] ?? "";
      const v = inner.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      let value: CellValue | null = null;
      switch (ca.t) {
        case "s": {
          const s = v == null ? undefined : strings[Number(v)];
          if (s != null) value = { kind: "text", text: s };
          break;
        }
        case "inlineStr":
          value = { kind: "text", text: richText(inner) };
          break;
        case "str":
          if (v != null) value = { kind: "text", text: decodeXml(v) };
          break;
        case "b":
          if (v != null) value = { kind: "bool", value: v.trim() === "1" };
          break;
        case "e":
          if (v != null) value = { kind: "error", code: decodeXml(v) };
          break;
        default:
          if (v != null && v.trim() !== "")
            value = { kind: "number", raw: v.trim() };
      }
      if (value && !(value.kind === "text" && value.text.trim() === ""))
        cells.set(columnName(colNo), value);
    }
    if (cells.size) rows.set(rowNo, cells);
  }
  return { name, rows };
}

function resolveTarget(target: string): string {
  const t = target.replace(/\\/g, "/");
  if (t.startsWith("/")) return t.slice(1);
  const parts = ["xl"];
  for (const seg of t.split("/")) {
    if (seg === "..") parts.pop();
    else if (seg && seg !== ".") parts.push(seg);
  }
  return parts.join("/");
}

/** Buka workbook. Sheet dibaca saat diminta dan disimpan untuk pemakaian ulang. */
export function readXlsx(bytes: Uint8Array): XlsxWorkbook {
  const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entries = readZipDirectory(buf);
  const part = (path: string): string | null => {
    const e = entries.get(path);
    return e ? readPart(buf, e) : null;
  };
  const workbookXml = part("xl/workbook.xml");
  if (!workbookXml) throw new XlsxError("Berkas bukan workbook Excel (.xlsx).");
  const relsXml = part("xl/_rels/workbook.xml.rels") ?? "";
  const targets = new Map<string, string>();
  for (const m of relsXml.matchAll(/<Relationship\b([^>]*?)\/?>/g)) {
    const a = attrs(m[1] ?? "");
    if (a.Id && a.Target) targets.set(a.Id, resolveTarget(a.Target));
  }
  const sheets = new Map<string, string>();
  for (const m of workbookXml.matchAll(/<sheet\b([^>]*?)\/?>/g)) {
    const a = attrs(m[1] ?? "");
    const target = a["r:id"] ? targets.get(a["r:id"]) : undefined;
    if (a.name && target) sheets.set(a.name, target);
  }
  const ssXml = part("xl/sharedStrings.xml");
  const strings = ssXml
    ? [...ssXml.matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)].map((m) =>
        richText(m[1] ?? ""),
      )
    : [];

  const cache = new Map<string, XlsxSheet>();
  return {
    sheetNames: [...sheets.keys()],
    sheet(name) {
      const hit = cache.get(name);
      if (hit) return hit;
      const path = sheets.get(name);
      const xml = path ? part(path) : null;
      if (xml == null) throw new XlsxError(`Sheet ${name} tidak ditemukan.`);
      const parsed = parseSheet(name, xml, strings);
      cache.set(name, parsed);
      return parsed;
    },
  };
}
