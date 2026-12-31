import { volumeText } from "@/features/measurement/entry";
import { formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { RecapRow } from "../recap";

const headClass = "border-b bg-muted px-3 py-2 text-[13px] font-semibold";
const cellClass =
  "flex items-baseline justify-between gap-3 py-1 lg:table-cell lg:px-3 lg:py-2 lg:text-right lg:align-top";

const percent = (v: number | null) => (v === null ? "—" : formatPercent(v));

/**
 * Volume per pekerjaan: sebelum, periode ini dan kumulatif. Satuan berbeda tidak
 * dijumlahkan (MG-02). Di bawah 1024 px setiap pekerjaan menjadi kartu.
 */
export function RecapTable({
  rows,
  label,
  beforeLabel,
  duringLabel,
}: {
  rows: readonly RecapRow[];
  label: string;
  beforeLabel: string;
  duringLabel: string;
}) {
  const columns: {
    head: string;
    strong?: boolean;
    value: (r: RecapRow) => string;
  }[] = [
    { head: "Kontrak", value: (r) => volumeText(r.contract) },
    { head: beforeLabel, value: (r) => volumeText(r.before) },
    { head: duringLabel, strong: true, value: (r) => volumeText(r.during) },
    { head: "Kumulatif", value: (r) => volumeText(r.cumulative) },
    { head: "Fisik", value: (r) => percent(r.physical) },
    { head: "Bobot", value: (r) => percent(r.weight) },
  ];
  return (
    <table
      role="table"
      aria-label={label}
      className="tabular block w-full text-sm lg:table"
    >
      <thead role="rowgroup" className="hidden lg:table-header-group">
        <tr role="row" className="text-right">
          <th className={cn(headClass, "pl-4 text-left")}>Pekerjaan</th>
          <th className={cn(headClass, "text-left")}>Sat.</th>
          {columns.map((c) => (
            <th key={c.head} className={cn(headClass, "whitespace-nowrap")}>
              {c.head}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup" className="block divide-y lg:table-row-group">
        {rows.map((r) => (
          <tr key={r.id} role="row" className="block px-4 py-3 lg:table-row">
            <th
              role="rowheader"
              scope="row"
              className="block pb-1 text-left font-medium lg:table-cell lg:py-2 lg:pr-3 lg:pl-4 lg:align-top"
            >
              {r.code} {r.description}
            </th>
            <td role="cell" className={cn(cellClass, "lg:text-left")}>
              <span className="text-[13px] text-muted-foreground lg:hidden">
                Satuan
              </span>
              {r.unit}
            </td>
            {columns.map((c) => (
              <td key={c.head} role="cell" className={cellClass}>
                <span className="text-[13px] text-muted-foreground lg:hidden">
                  {c.head}
                </span>
                <span className={c.strong ? "font-semibold" : undefined}>
                  {c.value(r)}
                </span>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
