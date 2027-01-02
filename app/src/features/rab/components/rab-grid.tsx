"use client";

import {
  ChevronRight,
  FolderPlus,
  Plus,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import type * as React from "react";
import {
  parseClipboard,
  type RabTotals,
  type RabValidation,
  type VisibleRow,
} from "../calc";
import {
  formatScaled,
  parseDecimal,
  PRICE_DP,
  VALUE_DP,
  VOLUME_DP,
} from "../decimal";
import type { RabField, RabRow } from "../types";
import type { ContractLine } from "./contract-breakdown";
import { cn } from "@/lib/utils";

export const EDIT_COLUMNS: readonly RabField[] = [
  "code",
  "description",
  "unit",
  "volume",
  "unitPrice",
];
export const FIELD_LABEL: Record<RabField, string> = {
  code: "Kode",
  description: "Uraian pekerjaan",
  unit: "Satuan",
  volume: "Volume",
  unitPrice: "Harga satuan",
};
const ITEM_ONLY: ReadonlySet<RabField> = new Set([
  "unit",
  "volume",
  "unitPrice",
]);

const weightFmt = new Intl.NumberFormat("id-ID", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});
export const DASH = "\u2014";
export const formatWeight = (w: number | null | undefined) =>
  w == null ? DASH : `${weightFmt.format(w)}%`;
/** Format rupiah 2 desimal untuk tampilan saja; null (belum dapat dihitung) → "—". */
export const formatMoney = (v: bigint | null | undefined, dp = VALUE_DP) =>
  v == null ? DASH : formatScaled(v, dp, { min: 2, max: 2 });
/** Selisih bertanda eksplisit: +, − atau 0. */
export const formatSigned = (v: bigint | null | undefined, dp = VALUE_DP) =>
  v == null ? DASH : `${v > 0n ? "+" : ""}${formatMoney(v, dp)}`;

/**
 * Jaga sel terfokus tetap terlihat di dalam scroller: tidak tertutup header
 * atau kolom Kode+Uraian yang sticky (scroll horizontal tablet/laptop kecil).
 */
export function keepCellVisible(el: HTMLElement) {
  const sc = el.closest<HTMLElement>("[data-rab-scroller]");
  if (!sc) return;
  const box = sc.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  const headBottom =
    sc.querySelector("thead")?.getBoundingClientRect().bottom ?? box.top;
  const bottom = box.top + sc.clientHeight;
  if (r.top < headBottom) sc.scrollTop -= headBottom - r.top;
  else if (r.bottom > bottom) sc.scrollTop += r.bottom - bottom;
  if (el.closest("[data-sticky-col]")) return;
  const stickyRight =
    [...sc.querySelectorAll("thead [data-sticky-col]")]
      .at(-1)
      ?.getBoundingClientRect().right ?? box.left;
  const right = box.left + sc.clientWidth;
  if (r.left < stickyRight) sc.scrollLeft -= stickyRight - r.left;
  else if (r.right > right) sc.scrollLeft += r.right - right;
}

/** Tampilan angka masukan yang sah dengan format Indonesia (tanpa mengubah presisi). */
export function displayNumber(
  raw: string,
  field: "volume" | "unitPrice",
): string {
  const dp = field === "volume" ? VOLUME_DP : PRICE_DP;
  const p = parseDecimal(raw, dp);
  return p.ok ? formatScaled(p.scaled, dp, { min: 0, max: dp }) : raw;
}

export interface GridHandlers {
  change: (id: string, field: RabField, value: string) => void;
  paste: (rowIndex: number, field: RabField, matrix: string[][]) => void;
  toggle: (id: string) => void;
  addChild: (parentId: string, kind: "kelompok" | "item") => void;
  remove: (id: string) => void;
  focusRow: (id: string) => void;
}

interface Props {
  visible: readonly VisibleRow[];
  paths: Map<string, string>;
  totals: RabTotals;
  validation: RabValidation;
  /** Baris rincian nilai kontrak untuk footer (sama dengan rincian ringkasan). */
  lines: readonly ContractLine[];
  editable: boolean;
  /** Sedang disimpan: isian terlihat tetapi belum dapat diubah. */
  locked: boolean;
  collapsed: ReadonlySet<string>;
  handlers: GridHandlers;
  statusId: string;
  /** Sel yang sedang fokus; pesan validasinya ditampilkan live di status bar. */
  onCellFocus: (id: string, field: RabField) => void;
}

function focusCell(rowIndex: number, field: RabField) {
  const el = document.querySelector<HTMLInputElement>(
    `[data-cell="${rowIndex}:${field}"]`,
  );
  el?.focus();
  el?.select();
}

export function RabGrid({
  visible,
  paths,
  totals,
  validation,
  lines,
  editable,
  locked,
  collapsed,
  handlers,
  statusId,
  onCellFocus,
}: Props) {
  const move = (from: number, field: RabField, dir: 1 | -1) => {
    for (let i = from + dir; i >= 0 && i < visible.length; i += dir) {
      const r = visible[i]!.row;
      if (r.kind === "item" || !ITEM_ONLY.has(field))
        return focusCell(i, field);
    }
  };

  const onKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    i: number,
    field: RabField,
  ) => {
    if (e.key === "Enter") {
      e.preventDefault();
      move(i, field, e.shiftKey ? -1 : 1);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      move(i, field, e.key === "ArrowDown" ? 1 : -1);
    }
  };

  const cell = (vr: VisibleRow, i: number, field: RabField) => {
    const r = vr.row;
    const path = paths.get(r.id) ?? r.code;
    const error = validation.errors.get(r.id)?.[field];
    const numeric = field === "volume" || field === "unitPrice";
    const raw = r[field];
    if (!editable) {
      const text = numeric
        ? displayNumber(raw, field)
        : field === "code"
          ? path
          : raw;
      return (
        <span
          title={text || undefined}
          className={cn("block truncate px-2", numeric && "tabular text-right")}
        >
          {text}
        </span>
      );
    }
    return (
      <input
        data-cell={`${i}:${field}`}
        data-row-id={r.id}
        data-field={field}
        aria-label={`${FIELD_LABEL[field]} ${path}`}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? statusId : undefined}
        title={error ?? (raw || undefined)}
        value={raw}
        readOnly={locked}
        inputMode={numeric ? "decimal" : undefined}
        autoComplete="off"
        spellCheck={false}
        onFocus={(e) => {
          keepCellVisible(e.currentTarget);
          handlers.focusRow(r.id);
          onCellFocus(r.id, field);
        }}
        onChange={(e) => handlers.change(r.id, field, e.currentTarget.value)}
        onBlur={(e) => {
          if (numeric) {
            const pretty = displayNumber(e.currentTarget.value, field);
            if (pretty !== e.currentTarget.value)
              handlers.change(r.id, field, pretty);
          }
        }}
        onKeyDown={(e) => onKeyDown(e, i, field)}
        onPaste={(e) => {
          const text = e.clipboardData.getData("text/plain");
          if (!/[\t\n]/.test(text.replace(/\r?\n$/, ""))) return;
          e.preventDefault();
          handlers.paste(i, field, parseClipboard(text));
        }}
        className={cn(
          "h-8 w-full min-w-0 rounded-[3px] border border-transparent bg-transparent px-2 text-sm outline-none",
          "hover:border-input focus:border-primary focus:bg-card focus:ring-2 focus:ring-ring/40",
          numeric && "tabular text-right",
          r.kind === "kelompok" && "font-semibold",
          error && "border-danger/60 bg-danger-soft focus:border-danger",
        )}
      />
    );
  };

  const stickyBg = (kind: RabRow["kind"]) =>
    kind === "kelompok" ? "bg-surface-subtle" : "bg-card";

  return (
    <table
      className={cn(
        "w-full border-separate border-spacing-0 text-sm",
        // Tablet: kolom identitas sticky lebih ramping agar kolom angka tetap lega.
        editable
          ? "min-w-[928px] lg:min-w-[1008px]"
          : "min-w-[828px] lg:min-w-[908px]",
      )}
    >
      <caption className="sr-only">
        Rencana anggaran biaya.{" "}
        {editable
          ? "Draf dapat diubah langsung pada sel."
          : "Kontrak aktif, hanya baca."}
      </caption>
      <thead className="text-left text-[12px] font-semibold tracking-wide text-muted-foreground uppercase">
        <tr>
          {(
            [
              [
                "Kode",
                "sticky left-0 z-30 w-[92px] min-w-[92px] lg:w-[116px] lg:min-w-[116px]",
                true,
              ],
              [
                "Uraian Pekerjaan",
                "sticky left-[92px] z-30 min-w-[184px] shadow-[inset_-1px_0_0_var(--border)] lg:left-[116px] lg:min-w-[240px]",
                true,
              ],
              ["Satuan", "w-[72px]", false],
              ["Volume", "w-[112px] text-right", false],
              ["Harga Satuan", "w-[128px] text-right", false],
              ["Jumlah Harga", "w-[156px] text-right", false],
              ["Bobot", "w-[84px] text-right", false],
              // Kontrak aktif tidak memiliki tindakan apa pun: kolom disembunyikan.
              ...(editable
                ? [["Tindakan", "w-[100px] text-center", false] as const]
                : []),
            ] as const
          ).map(([label, cls, sticky]) => (
            <th
              key={label}
              scope="col"
              data-sticky-col={sticky || undefined}
              className={cn(
                "sticky top-0 z-20 h-10 border-b bg-[#eef2f6] px-2 font-semibold",
                cls,
              )}
            >
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {visible.map((vr, i) => {
          const r = vr.row;
          const group = r.kind === "kelompok";
          const warn = validation.warnings.get(r.id);
          const value = totals.value.get(r.id);
          const open = !collapsed.has(r.id);
          const path = paths.get(r.id) ?? r.code;
          return (
            <tr
              key={r.id}
              data-row={r.id}
              data-kind={r.kind}
              className={cn(
                "group/row",
                group ? "bg-surface-subtle" : "bg-card hover:bg-[#f8fafc]",
              )}
            >
              <td
                data-sticky-col
                className={cn(
                  "sticky left-0 z-10 h-9 border-b px-0",
                  stickyBg(r.kind),
                )}
              >
                <div
                  className="flex items-center"
                  style={{ paddingLeft: vr.depth * 14 }}
                >
                  {vr.hasChildren ? (
                    <button
                      type="button"
                      aria-expanded={open}
                      aria-label={`${open ? "Tutup" : "Buka"} ${path}`}
                      onClick={() => handlers.toggle(r.id)}
                      className="flex size-7 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-accent"
                    >
                      <ChevronRight
                        aria-hidden
                        className={cn(
                          "size-4 transition-transform",
                          open && "rotate-90",
                        )}
                      />
                    </button>
                  ) : (
                    <span className="w-7 shrink-0" />
                  )}
                  <div className="min-w-0 flex-1">{cell(vr, i, "code")}</div>
                </div>
              </td>
              <th
                scope="row"
                data-sticky-col
                className={cn(
                  "sticky left-[92px] z-10 border-b px-0 text-left font-normal shadow-[inset_-1px_0_0_var(--border)] lg:left-[116px]",
                  stickyBg(r.kind),
                  group && "font-semibold",
                )}
              >
                <div className="flex items-center gap-1 pr-1">
                  <div className="min-w-0 flex-1">
                    {cell(vr, i, "description")}
                  </div>
                  {warn ? (
                    <TriangleAlert
                      aria-label={warn}
                      className="size-3.5 shrink-0 text-warning"
                    />
                  ) : null}
                </div>
              </th>
              <td className="border-b">{group ? null : cell(vr, i, "unit")}</td>
              <td className="border-b">
                {group ? null : cell(vr, i, "volume")}
              </td>
              <td className="border-b">
                {group ? null : cell(vr, i, "unitPrice")}
              </td>
              <td
                className={cn(
                  "tabular border-b px-2 text-right whitespace-nowrap",
                  group && "font-semibold",
                  value == null && "text-muted-foreground",
                )}
                title={
                  value == null
                    ? group
                      ? "Belum dapat dihitung: ada pekerjaan dengan isian tidak sah."
                      : "Belum dapat dihitung: periksa volume dan harga satuan."
                    : undefined
                }
              >
                {formatMoney(value)}
              </td>
              <td
                className={cn(
                  "tabular border-b px-2 text-right whitespace-nowrap",
                  group && "font-semibold",
                )}
              >
                {formatWeight(totals.weight.get(r.id))}
              </td>
              {editable ? (
                <td className="border-b px-1">
                  <div className="flex justify-center gap-0.5">
                    {group ? (
                      <>
                        <IconButton
                          label={`Tambah pekerjaan di ${path}`}
                          onClick={() => handlers.addChild(r.id, "item")}
                        >
                          <Plus aria-hidden className="size-4" />
                        </IconButton>
                        <IconButton
                          label={`Tambah subkelompok di ${path}`}
                          onClick={() => handlers.addChild(r.id, "kelompok")}
                        >
                          <FolderPlus aria-hidden className="size-4" />
                        </IconButton>
                      </>
                    ) : null}
                    <IconButton
                      label={`Hapus ${path}`}
                      danger
                      onClick={() => handlers.remove(r.id)}
                    >
                      <Trash2 aria-hidden className="size-4" />
                    </IconButton>
                  </div>
                </td>
              ) : null}
            </tr>
          );
        })}
      </tbody>
      <tfoot className="text-sm">
        {lines.map((l) => (
          <tr
            key={l.key}
            data-line={l.key}
            className={cn(
              l.key === "work" || l.strong
                ? "font-semibold"
                : "text-muted-foreground",
            )}
          >
            <td className="sticky left-0 z-10 border-b bg-card" />
            <th
              scope="row"
              className="sticky left-[92px] z-10 border-b bg-card px-2 py-1.5 text-left font-[inherit] shadow-[inset_-1px_0_0_var(--border)] lg:left-[116px]"
            >
              {l.label}
              {l.note ? (
                <span className="ml-1.5 text-[12px] font-normal text-muted-foreground">
                  ({l.note})
                </span>
              ) : null}
            </th>
            <td className="border-b" colSpan={3} />
            <td
              className={cn(
                "tabular border-b px-2 text-right whitespace-nowrap",
                l.value == null ? "text-muted-foreground" : "text-foreground",
              )}
              title={l.value == null ? undefined : formatScaled(l.value, l.dp)}
            >
              {l.value == null
                ? (l.empty ?? DASH)
                : l.signed
                  ? formatSigned(l.value, l.dp)
                  : formatMoney(l.value, l.dp)}
            </td>
            <td className="tabular border-b px-2 text-right">
              {l.key === "work" ? formatWeight(totals.weightSum) : ""}
            </td>
            {editable ? <td className="border-b" /> : null}
          </tr>
        ))}
      </tfoot>
    </table>
  );
}

function IconButton({
  label,
  onClick,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        "flex size-8 items-center justify-center rounded text-muted-foreground hover:bg-accent",
        danger && "hover:bg-danger-soft hover:text-danger",
      )}
    >
      {children}
    </button>
  );
}
