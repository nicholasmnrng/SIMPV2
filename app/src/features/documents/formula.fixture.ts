import { parseRange, type Sheet } from "./sheet";

/**
 * Penghitung rumus kecil untuk tes: hanya bentuk yang dipakai templat (+ − × ÷,
 * perbandingan, SUM, IF dan acuan sheet). Dipakai membuktikan rumus Excel
 * menghasilkan angka yang sama dengan aplikasi; tidak dipakai saat berjalan.
 */
type Value = number | string;

export function evaluate(sheets: readonly Sheet[], sheet: Sheet, src: string) {
  const memo = new Map<string, Value>();

  const cell = (s: Sheet, r: number, c: number): Value => {
    const key = `${s.name}!${r}:${c}`;
    const known = memo.get(key);
    if (known !== undefined) return known;
    const v = s.cells.get(r)?.get(c)?.value;
    const out: Value = !v
      ? 0
      : v.formula
        ? run(s, v.formula)
        : "n" in v
          ? Number(v.n) / 10 ** v.dp
          : v.text;
    memo.set(key, out);
    return out;
  };

  const run = (here: Sheet, formula: string): Value => {
    const tokens =
      formula.match(
        /'[^']+'!\$?[A-Z]+\$?\d+|\$?[A-Z]+\$?\d+|[A-Z]+(?=\()|"[^"]*"|\d+(?:\.\d+)?|>=|<=|<>|[-+*/(),:=<>]/g,
      ) ?? [];
    if (tokens.join("") !== formula)
      throw new Error(`Rumus tidak dikenal: ${formula}`);
    let i = 0;
    const next = () => tokens[i++] ?? "";
    const expect = (t: string) => {
      const got = next();
      if (got !== t) throw new Error(`${formula}: ${t} ≠ ${got}`);
    };
    const n = (v: Value) => {
      if (typeof v !== "number") throw new Error(`${formula}: bukan angka`);
      return v;
    };
    const locate = (t: string) => {
      const [name, ref] = t.includes("!") ? t.split("!") : [null, t];
      const target = name ? sheets.find((s) => `'${s.name}'` === name) : here;
      if (!target) throw new Error(`${formula}: sheet ${name} tidak ada`);
      return { target, at: parseRange((ref ?? "").replaceAll("$", "")) };
    };
    const atom = (): Value => {
      const t = next();
      if (t === "-") return -n(atom());
      if (t === "(") {
        const v = compare();
        expect(")");
        return v;
      }
      if (t === "SUM") {
        expect("(");
        const a = locate(next());
        expect(":");
        const b = locate(next());
        expect(")");
        let total = 0;
        for (let r = a.at.r1; r <= b.at.r1; r++)
          for (let c = a.at.c1; c <= b.at.c1; c++) {
            const v = cell(a.target, r, c);
            if (typeof v === "number") total += v;
          }
        return total;
      }
      if (t === "IF") {
        expect("(");
        const test = compare();
        expect(",");
        const yes = compare();
        expect(",");
        const no = compare();
        expect(")");
        return test ? yes : no;
      }
      if (t.startsWith('"')) return t.slice(1, -1);
      if (/^\d/.test(t)) return Number(t);
      const { target, at } = locate(t);
      return cell(target, at.r1, at.c1);
    };
    const product = (): Value => {
      let v = atom();
      while (tokens[i] === "*" || tokens[i] === "/")
        v = next() === "*" ? n(v) * n(atom()) : n(v) / n(atom());
      return v;
    };
    const sum = (): Value => {
      let v = product();
      while (tokens[i] === "+" || tokens[i] === "-")
        v = next() === "+" ? n(v) + n(product()) : n(v) - n(product());
      return v;
    };
    const compare = (): Value => {
      const v = sum();
      const op = tokens[i];
      if (op !== "=" && op !== ">=") return v;
      i++;
      const w = sum();
      return Number(op === "=" ? v === w : n(v) >= n(w));
    };
    const out = compare();
    if (i !== tokens.length) throw new Error(`Sisa rumus: ${formula}`);
    return out;
  };
  return run(sheet, src);
}
