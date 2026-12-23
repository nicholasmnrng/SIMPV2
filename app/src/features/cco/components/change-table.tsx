"use client";
import { CircleAlert, RotateCcw, Trash2 } from "lucide-react";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatWeight } from "@/features/rab/components/rab-grid";
import type { RabRow } from "@/features/rab/types";
import { cn } from "@/lib/utils";
import {
  type ChangeEvaluation,
  type ChangeLine,
  formatPoints,
  formatPrice,
} from "../engine";
import {
  DASH,
  rupiah,
  signedRupiah,
  signedVolume,
  volumeText,
} from "../format";
import type { ItemEdit } from "../types";

export type TableMode = "volume" | "biaya" | "bobot";

export const MODE_LABEL: Record<TableMode, string> = {
  volume: "Volume",
  biaya: "Biaya",
  bobot: "Bobot",
};

export interface ItemActions {
  editable: boolean;
  edits: Readonly<Record<string, ItemEdit>>;
  onEdit: (itemId: string, patch: Partial<ItemEdit>) => void;
  onRemove: (line: ChangeLine) => void;
  onRestore: (line: ChangeLine) => void;
}

export interface DisplayRow {
  row: RabRow;
  depth: number;
}

/** Status ringkas satu baris (teks + ikon; warna hanya penguat). */
function LineStatus({ line }: { line: ChangeLine }) {
  const unit = line.row.unit;
  return (
    <div className="flex flex-wrap gap-1">
      {line.isNew ? <StatusBadge tone="brand">Baru</StatusBadge> : null}
      {line.removed ? <StatusBadge tone="neutral">Dihapus</StatusBadge> : null}
      {line.conflict ? (
        <StatusBadge
          tone="danger"
          icon={CircleAlert}
          title={line.conflict.message}
        >
          {line.removed
            ? "Terealisasi"
            : `Lebih ${volumeText(line.conflict.excess)} ${unit}`}
        </StatusBadge>
      ) : null}
      {line.issues.map((i) => (
        <span key={i.field + i.message} className="text-[12px] text-danger">
          {i.message}
        </span>
      ))}
    </div>
  );
}

const cellInput =
  "tabular h-8 w-full min-w-0 rounded border border-input bg-card px-1.5 text-right text-sm disabled:border-transparent disabled:bg-transparent aria-invalid:border-danger aria-invalid:bg-danger-soft pointer-coarse:h-10";

function EditInput({
  label,
  value,
  invalid,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  invalid: boolean;
  disabled: boolean;
  onChange: (v: string) => void;
}) {
  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={label}
      value={value}
      disabled={disabled}
      aria-invalid={invalid || undefined}
      placeholder={disabled ? "" : "0"}
      onChange={(e) => onChange(e.currentTarget.value)}
      className={cellInput}
    />
  );
}

const TH =
  "border-b bg-[#eef2f6] px-2 py-2 text-[12px] font-semibold text-muted-foreground uppercase";
const STICKY_CODE = "sticky left-0 z-10 w-[100px] min-w-[100px] max-w-[100px]";
const STICKY_DESC =
  "sticky left-[100px] z-10 w-[200px] min-w-[200px] max-w-[200px] shadow-[inset_-1px_0_0_var(--border)] lg:w-[260px] lg:min-w-[260px] lg:max-w-[260px]";

export function ChangeItemsTable({
  rows,
  ev,
  mode,
  actions,
}: {
  rows: DisplayRow[];
  ev: ChangeEvaluation;
  mode: TableMode;
  actions: ItemActions;
}) {
  const head =
    mode === "volume"
      ? [
          "Satuan",
          "Volume awal",
          "Tambah",
          "Kurang",
          "Volume akhir",
          "Realisasi resmi",
          "Status",
        ]
      : mode === "biaya"
        ? [
            "Harga satuan awal",
            "Harga satuan baru",
            "Nilai awal",
            "Nilai baru",
            "Selisih nilai",
            "Status",
          ]
        : ["Bobot awal", "Bobot baru", "Selisih (poin)", "Status"];
  return (
    <div
      data-cco-scroller
      className="relative max-h-[calc(100dvh-14rem)] min-h-64 overflow-auto"
    >
      <table
        aria-label={`Perubahan pekerjaan • ${MODE_LABEL[mode]}`}
        className="w-max min-w-full border-separate border-spacing-0 text-[13px]"
      >
        <thead className="sticky top-0 z-20">
          <tr>
            <th className={cn(TH, STICKY_CODE, "z-30 text-left")}>Kode</th>
            <th className={cn(TH, STICKY_DESC, "z-30 text-left")}>
              Uraian pekerjaan
            </th>
            {head.map((h) => (
              <th
                key={h}
                className={cn(
                  TH,
                  h === "Status" ? "min-w-[150px] text-left" : "text-right",
                  h === "Satuan" && "text-left",
                  h !== "Status" && h !== "Satuan" && "min-w-[112px]",
                )}
              >
                {h}
              </th>
            ))}
            <th className={cn(TH, "w-[88px]")}>
              <span className="sr-only">Aksi</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ row, depth }) => {
            const path = ev.paths.get(row.id) ?? row.code;
            if (row.kind === "kelompok") {
              const gb = ev.groupBase.get(row.id) ?? null;
              const gn = ev.groupNew.get(row.id) ?? null;
              return (
                <tr
                  key={row.id}
                  data-row={row.id}
                  className="bg-surface-subtle font-semibold"
                >
                  <td
                    className={cn(
                      "border-b bg-surface-subtle px-2 py-1.5",
                      STICKY_CODE,
                    )}
                  >
                    <span style={{ paddingLeft: depth * 8 }}>{path}</span>
                  </td>
                  <td
                    className={cn(
                      "border-b bg-surface-subtle px-2 py-1.5",
                      STICKY_DESC,
                    )}
                  >
                    <span className="block truncate" title={row.description}>
                      {row.description}
                    </span>
                  </td>
                  {mode === "biaya" ? (
                    <>
                      <td className="border-b" />
                      <td className="border-b" />
                      <td className="tabular border-b px-2 text-right">
                        {rupiah(gb)}
                      </td>
                      <td className="tabular border-b px-2 text-right">
                        {rupiah(gn)}
                      </td>
                      <td className="tabular border-b px-2 text-right">
                        {gb != null && gn != null
                          ? signedRupiah(gn - gb)
                          : DASH}
                      </td>
                      <td className="border-b" />
                    </>
                  ) : (
                    head.map((h) => <td key={h} className="border-b" />)
                  )}
                  <td className="border-b" />
                </tr>
              );
            }
            const l = ev.lines.get(row.id);
            if (!l) return null;
            return (
              <ItemRow
                key={row.id}
                line={l}
                path={path}
                depth={depth}
                mode={mode}
                actions={actions}
              />
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ItemRow({
  line: l,
  path,
  depth,
  mode,
  actions,
}: {
  line: ChangeLine;
  path: string;
  depth: number;
  mode: TableMode;
  actions: ItemActions;
}) {
  const e = actions.edits[l.id];
  const editable = actions.editable && !l.removed && !l.isNew;
  const bad = (f: string) => l.issues.some((i) => i.field === f);
  const bg = l.conflict || l.issues.length ? "bg-danger-soft/40" : "bg-card";
  const td = "tabular border-b px-2 py-1 text-right whitespace-nowrap";
  return (
    <tr
      data-row={l.id}
      data-changed={l.changed || undefined}
      data-conflict={l.conflict ? true : undefined}
      className={bg}
    >
      <td
        className={cn(
          "border-b px-2 py-1",
          STICKY_CODE,
          bg === "bg-card" ? "bg-card" : "bg-[#fbeeee]",
        )}
      >
        <span
          className="block truncate"
          style={{ paddingLeft: depth * 8 }}
          title={path}
        >
          {path}
        </span>
      </td>
      <td
        className={cn(
          "border-b px-2 py-1",
          STICKY_DESC,
          bg === "bg-card" ? "bg-card" : "bg-[#fbeeee]",
        )}
      >
        <span
          className={cn(
            "block truncate",
            l.removed && "text-muted-foreground line-through",
          )}
          title={l.row.description}
        >
          {l.row.description}
        </span>
      </td>
      {mode === "volume" ? (
        <>
          <td className="border-b px-2 py-1">{l.row.unit}</td>
          <td className={td}>{volumeText(l.volBase)}</td>
          <td className="border-b px-1 py-1">
            {l.isNew ? (
              <span className="tabular block px-1 text-right">
                {volumeText(l.add)}
              </span>
            ) : (
              <EditInput
                label={`Tambah volume ${path}`}
                value={e?.add ?? ""}
                invalid={bad("add")}
                disabled={!editable}
                onChange={(v) => actions.onEdit(l.id, { add: v })}
              />
            )}
          </td>
          <td className="border-b px-1 py-1">
            {l.isNew ? (
              <span className="tabular block px-1 text-right">0</span>
            ) : (
              <EditInput
                label={`Kurangi volume ${path}`}
                value={e?.reduce ?? ""}
                invalid={bad("reduce")}
                disabled={!editable}
                onChange={(v) => actions.onEdit(l.id, { reduce: v })}
              />
            )}
          </td>
          <td className={cn(td, "font-semibold")}>{volumeText(l.volFinal)}</td>
          <td className={td}>{l.isNew ? "0" : volumeText(l.realized)}</td>
        </>
      ) : mode === "biaya" ? (
        <>
          <td className={td}>
            {l.priceBase == null ? DASH : formatPrice(l.priceBase)}
          </td>
          <td className="border-b px-1 py-1">
            {l.isNew ? (
              <span className="tabular block px-1 text-right">
                {l.priceNew == null ? DASH : formatPrice(l.priceNew)}
              </span>
            ) : (
              <EditInput
                label={`Harga satuan baru ${path}`}
                value={e?.price ?? ""}
                invalid={bad("price")}
                disabled={!editable}
                onChange={(v) => actions.onEdit(l.id, { price: v })}
              />
            )}
          </td>
          <td className={td}>{rupiah(l.valueBase)}</td>
          <td className={cn(td, "font-semibold")}>{rupiah(l.valueNew)}</td>
          <td className={td}>
            {l.delta == null ? DASH : signedRupiah(l.delta)}
          </td>
        </>
      ) : (
        <>
          <td className={td}>{formatWeight(l.weightBase)}</td>
          <td className={cn(td, "font-semibold")}>
            {formatWeight(l.weightNew)}
          </td>
          <td className={td}>{formatPoints(l.weightDelta)}</td>
        </>
      )}
      <td className="border-b px-2 py-1">
        <LineStatus line={l} />
      </td>
      <td className="border-b px-1 py-1 text-right whitespace-nowrap">
        <RowActions line={l} path={path} actions={actions} />
      </td>
    </tr>
  );
}

function RowActions({
  line: l,
  path,
  actions,
}: {
  line: ChangeLine;
  path: string;
  actions: ItemActions;
}) {
  const hintId = useId();
  if (!actions.editable) return null;
  const realized = !l.isNew && l.realized > 0n;
  return (
    <span className="inline-flex items-center">
      {l.changed && !l.isNew ? (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Pulihkan ${path}`}
          title="Pulihkan ke nilai kontrak dasar"
          onClick={() => actions.onRestore(l)}
        >
          <RotateCcw aria-hidden />
        </Button>
      ) : null}
      {!l.removed ? (
        <>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Hapus ${path}`}
            aria-describedby={realized ? hintId : undefined}
            title={
              realized
                ? "Sudah memiliki realisasi resmi; tidak dapat dihapus"
                : "Hapus pekerjaan dari versi baru"
            }
            disabled={realized}
            onClick={() => actions.onRemove(l)}
          >
            <Trash2 aria-hidden />
          </Button>
          {realized ? (
            <span id={hintId} className="sr-only">
              Sudah memiliki realisasi resmi; tidak dapat dihapus.
            </span>
          ) : null}
        </>
      ) : null}
    </span>
  );
}

/** Daftar HP: awal, perubahan dan hasil akhir dalam satu kartu. */
export function ChangeItemsList({
  rows,
  ev,
  onOpen,
}: {
  rows: DisplayRow[];
  ev: ChangeEvaluation;
  onOpen: (id: string) => void;
}) {
  return (
    <ul aria-label="Daftar perubahan pekerjaan" className="divide-y">
      {rows.map(({ row }) => {
        const path = ev.paths.get(row.id) ?? row.code;
        if (row.kind === "kelompok")
          return (
            <li
              key={row.id}
              className="bg-surface-subtle px-3 py-1.5 text-[13px] font-semibold"
            >
              {path} {row.description}
            </li>
          );
        const l = ev.lines.get(row.id);
        if (!l) return null;
        return (
          <li key={row.id} data-row={row.id}>
            <button
              type="button"
              onClick={() => onOpen(row.id)}
              className={cn(
                "flex w-full flex-col gap-1 px-3 py-2.5 text-left",
                (l.conflict || l.issues.length) && "bg-danger-soft/40",
              )}
            >
              <span className="text-sm">
                <span className="font-semibold">{path}</span>{" "}
                <span className={cn(l.removed && "line-through")}>
                  {l.row.description}
                </span>
              </span>
              <span className="tabular grid grid-cols-[4.5rem_1fr] gap-x-2 text-[13px]">
                <span className="text-muted-foreground">Volume</span>
                <span>
                  {volumeText(l.volBase)} →{" "}
                  <strong>{volumeText(l.volFinal)}</strong> {l.row.unit}
                  {l.volBase != null &&
                  l.volFinal != null &&
                  l.volFinal !== l.volBase
                    ? ` (${signedVolume(l.volFinal - l.volBase)})`
                    : ""}
                </span>
                <span className="text-muted-foreground">Nilai</span>
                <span>
                  {rupiah(l.valueBase)} → <strong>{rupiah(l.valueNew)}</strong>
                </span>
                <span className="text-muted-foreground">Bobot</span>
                <span>
                  {formatWeight(l.weightBase)} → {formatWeight(l.weightNew)}
                </span>
              </span>
              <LineStatus line={l} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Lembar detail HP: input tambah/kurang/harga dengan perbandingan awal → akhir. */
export function ItemSheet({
  line,
  path,
  actions,
  onClose,
}: {
  line: ChangeLine | null;
  path: string;
  actions: ItemActions;
  onClose: () => void;
}) {
  const uid = useId();
  const e = line ? actions.edits[line.id] : undefined;
  const editable = !!line && actions.editable && !line.removed && !line.isNew;
  const field = (key: "add" | "reduce" | "price", label: string) => {
    const id = `${uid}-${key}`;
    const issue = line?.issues.find((i) => i.field === key);
    return (
      <div className="flex flex-col gap-1">
        <label htmlFor={id} className="text-[13px] font-medium">
          {label}
        </label>
        <input
          id={id}
          type="text"
          inputMode="decimal"
          value={e?.[key] ?? ""}
          disabled={!editable}
          placeholder="0"
          aria-invalid={issue ? true : undefined}
          onChange={(ev) =>
            line && actions.onEdit(line.id, { [key]: ev.currentTarget.value })
          }
          className="tabular h-11 w-full rounded-md border border-input bg-card px-2.5 text-right text-base aria-invalid:border-danger disabled:bg-muted"
        />
        {issue ? (
          <p className="text-[12px] text-danger">{issue.message}</p>
        ) : null}
      </div>
    );
  };
  return (
    <Sheet open={line != null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        side="bottom"
        className="max-h-[88dvh] overflow-y-auto rounded-t-xl"
      >
        {line ? (
          <>
            <SheetHeader className="pb-0">
              <SheetTitle>
                {path} {line.row.description}
              </SheetTitle>
              <SheetDescription>
                {actions.editable
                  ? "Tersimpan otomatis di draf. Kontrak aktif tidak berubah."
                  : "Dokumen tercatat • hanya baca."}
              </SheetDescription>
            </SheetHeader>
            <div className="flex flex-col gap-3 px-4">
              <dl className="tabular grid grid-cols-3 gap-px overflow-hidden rounded-md bg-border text-[13px]">
                {[
                  ["Awal", `${volumeText(line.volBase)} ${line.row.unit}`],
                  [
                    "Perubahan",
                    line.volBase != null && line.volFinal != null
                      ? signedVolume(line.volFinal - line.volBase)
                      : DASH,
                  ],
                  ["Akhir", `${volumeText(line.volFinal)} ${line.row.unit}`],
                  ["Nilai awal", rupiah(line.valueBase)],
                  [
                    "Selisih",
                    line.delta == null ? DASH : signedRupiah(line.delta),
                  ],
                  ["Nilai baru", rupiah(line.valueNew)],
                ].map(([k, v]) => (
                  <div key={k} className="bg-card px-2 py-1.5">
                    <dt className="text-[12px] text-muted-foreground">{k}</dt>
                    <dd className="font-semibold break-words">{v}</dd>
                  </div>
                ))}
              </dl>
              <p className="text-[13px]">
                Realisasi resmi:{" "}
                <strong className="tabular">
                  {line.isNew ? "0" : volumeText(line.realized)} {line.row.unit}
                </strong>
                {" • "}Bobot {formatWeight(line.weightBase)} →{" "}
                {formatWeight(line.weightNew)}
              </p>
              {line.isNew ? null : (
                <div className="grid grid-cols-2 gap-3">
                  {field("add", "Tambah volume")}
                  {field("reduce", "Kurangi volume")}
                  <div className="col-span-2">
                    {field("price", "Harga satuan baru")}
                  </div>
                </div>
              )}
              <LineStatus line={line} />
            </div>
            <SheetFooter className="sticky bottom-0 flex-row flex-wrap gap-2 border-t bg-card pb-[max(1rem,env(safe-area-inset-bottom))]">
              {actions.editable ? (
                <RowActions line={line} path={path} actions={actions} />
              ) : null}
              <Button className="ml-auto" onClick={onClose}>
                Selesai
              </Button>
            </SheetFooter>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
