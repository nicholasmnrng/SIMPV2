/**
 * Lebar huruf Helvetica (AFM, per 1000 em) untuk ASCII 32–126. Arial memakai
 * lebar yang sama dan Arial Narrow 82%-nya, sehingga pemenggalan baris, tinggi
 * baris Excel dan PDF dihitung dari satu sumber tanpa berkas font berlisensi.
 */
const REGULAR =
  "278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584";
const BOLD =
  "278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584";
const widths = [REGULAR, BOLD].map((t) => t.split(" ").map(Number));

export const NARROW = 0.82;

export interface Face {
  size: number;
  bold?: boolean;
  narrow?: boolean;
}

/** Lebar teks satu baris dalam poin. */
export function textWidth(text: string, f: Face): number {
  const table = widths[f.bold ? 1 : 0] ?? [];
  let total = 0;
  for (const ch of text)
    total += table[(ch.codePointAt(0) ?? 0) - 32] ?? (f.bold ? 611 : 584);
  return (total * f.size * (f.narrow === false ? 1 : NARROW)) / 1000;
}

/** Penggal teks menjadi baris selebar `max` poin; kata terlalu panjang dipecah. */
export function wrapText(text: string, max: number, f: Face): string[] {
  const out: string[] = [];
  for (const paragraph of text.replace(/\r\n?/g, "\n").split("\n")) {
    let line = "";
    for (const word of paragraph.split(/[ \t]+/)) {
      const next = line ? `${line} ${word}` : word;
      if (textWidth(next, f) <= max) {
        line = next;
        continue;
      }
      if (line) out.push(line);
      line = "";
      for (const ch of word) {
        if (line && textWidth(line + ch, f) > max) {
          out.push(line);
          line = "";
        }
        line += ch;
      }
    }
    out.push(line);
  }
  return out;
}

export const lineHeight = (size: number) => size * 1.2;
/** Ruang per baris pada sel: Excel memakai jarak lebih besar daripada PDF. */
export const cellLine = (size: number) => size * 1.3;
