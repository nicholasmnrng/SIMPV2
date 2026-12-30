"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  type EntryRow,
  type MeasuredItem,
  physical,
  type RowCheck,
  signedVolume,
  type StoredRow,
  volumeText,
  type WeekContract,
} from "../entry";

interface Props {
  items: MeasuredItem[];
  rows: Readonly<Record<string, EntryRow>>;
  checks: ReadonlyMap<string, RowCheck>;
  /** Isi versi yang dibaca; null saat mengisi atau minggu belum diukur. */
  stored: Readonly<Record<string, StoredRow>> | null;
  active: ReadonlyMap<string, bigint> | null;
  months: { no: number; label: string }[];
  /** Kontrak yang berlaku dalam minggu ini; lebih dari satu = peralihan. */
  contracts: WeekContract[];
  editable: boolean;
  showErrors: boolean;
  showCumulative: boolean;
  onChange: (id: string, patch: Partial<EntryRow>) => void;
}

const inputClass =
  "h-11 w-full rounded-md border border-input bg-card px-2 text-base aria-invalid:border-danger xl:h-9 xl:text-sm";
const headClass =
  "sticky top-0 z-10 border-b bg-muted px-2 py-2 text-[13px] font-semibold";
const cellClass =
  "flex items-baseline justify-between gap-3 py-1 xl:table-cell xl:px-2 xl:py-2 xl:align-top";

/** Enter dan panah atas/bawah berpindah baris pada kolom yang sama (UX-02). */
function moveRow(e: React.KeyboardEvent<HTMLInputElement>) {
  const step =
    e.key === "ArrowUp" || (e.key === "Enter" && e.shiftKey)
      ? -1
      : e.key === "ArrowDown" || e.key === "Enter"
        ? 1
        : 0;
  if (!step || e.nativeEvent.isComposing) return;
  e.preventDefault();
  const column = e.currentTarget.dataset.column ?? "";
  const all = [
    ...(e.currentTarget
      .closest("table")
      ?.querySelectorAll<HTMLInputElement>(`input[data-column="${column}"]`) ??
      []),
  ];
  const next = all[all.indexOf(e.currentTarget) + step];
  next?.focus();
  next?.select();
}

/** Label kolom di kartu HP; di laptop judul tabel yang dipakai. */
const Label = ({ children }: { children: React.ReactNode }) => (
  <span className="text-[13px] text-muted-foreground xl:hidden">
    {children}
  </span>
);

const ErrorText = ({ id, children }: { id: string; children: string }) => (
  <p id={id} className="mt-1 text-left text-[13px] text-danger">
    {children}
  </p>
);

/**
 * Tabel hasil ukur: identitas dan satuan di kiri, angka rata kanan, selisih dan
 * alasan di dekat Hasil Ukur. Di bawah 1280 px setiap pekerjaan menjadi kartu.
 */
export function MeasurementTable(props: Props) {
  const { items, rows, stored, months, contracts, editable } = props;
  const [showAll, setShowAll] = useState(false);
  const visible = items.filter((i) =>
    stored
      ? stored[i.id]
      : showAll || i.daily > 0n || (editable && rows[i.id]?.measured !== ""),
  );
  const hidden = editable ? items.length - visible.length : 0;
  return (
    <section aria-label="Hasil ukur per pekerjaan">
      {visible.length ? (
        <table
          role="table"
          className="tabular block w-full text-sm xl:table xl:rounded-lg xl:border xl:bg-card"
        >
          <thead role="rowgroup" className="hidden xl:table-header-group">
            <tr role="row" className="text-right">
              <th className={cn(headClass, "text-left")}>Pekerjaan</th>
              <th className={cn(headClass, "text-left")}>Sat.</th>
              <th className={headClass}>Kontrak</th>
              <th className={headClass}>s.d. minggu lalu</th>
              <th className={headClass}>Harian</th>
              <th className={cn(headClass, "w-32")}>Hasil Ukur</th>
              <th className={headClass}>Selisih</th>
              <th className={cn(headClass, "w-52 text-left")}>Alasan</th>
              {[
                ...(months.length > 1 ? months.map((m) => m.label) : []),
                ...(contracts.length > 1 ? contracts.map((c) => c.label) : []),
              ].map((label) => (
                <th key={label} className={cn(headClass, "w-28")}>
                  {label}
                </th>
              ))}
              {props.showCumulative ? (
                <th className={headClass}>Kumulatif</th>
              ) : null}
            </tr>
          </thead>
          <tbody
            role="rowgroup"
            className="flex flex-col gap-3 xl:table-row-group"
          >
            {visible.map((item) => (
              <Row key={item.id} item={item} {...props} />
            ))}
          </tbody>
        </table>
      ) : (
        <p className="rounded-lg border bg-card px-4 py-5 text-sm text-muted-foreground">
          Tidak ada volume harian yang disetujui pada minggu ini.
        </p>
      )}
      {hidden > 0 || showAll ? (
        <Button
          variant="outline"
          className="mt-2 h-11"
          aria-expanded={showAll}
          onClick={() => setShowAll((v) => !v)}
        >
          {showAll
            ? "Tampilkan yang terisi saja"
            : `Tampilkan ${hidden} pekerjaan tanpa volume harian`}
        </Button>
      ) : null}
    </section>
  );
}

function Row({
  item,
  rows,
  checks,
  stored,
  active,
  months,
  contracts,
  editable,
  showErrors,
  showCumulative,
  onChange,
}: Props & { item: MeasuredItem }) {
  const row = rows[item.id];
  const check = checks.get(item.id);
  const old = stored?.[item.id];
  const daily = old ? old.daily : item.daily;
  const measured = editable
    ? (check?.measured ?? null)
    : (old?.measured ?? null);
  const difference = measured === null ? null : measured - daily;
  const cumulative = measured === null ? null : item.previous + measured;
  const percent =
    cumulative === null ? null : physical(cumulative, item.contract);
  // Isian tidak sah dan volume berlebih langsung tampil; sisanya saat Sahkan.
  const errors = editable ? check?.errors : undefined;
  const measuredError =
    errors?.measured && (showErrors || row?.measured)
      ? errors.measured
      : undefined;
  const reasonError = showErrors ? errors?.reason : undefined;
  const allFilled = months.every((m) => row?.allocations[m.no]);
  const allocationError =
    showErrors || allFilled ? errors?.allocation : undefined;
  const partsFilled = contracts.every(
    (c) => !item.byVersion[c.id] || row?.parts[c.id],
  );
  const partError = showErrors || partsFilled ? errors?.part : undefined;
  const name = `${item.code} ${item.description}`;
  const needsReason =
    (difference !== null && difference !== 0n) || Boolean(row?.reason);
  const fieldId = (kind: string) => `${kind}-${item.id}`;
  const cells = { itemId: item.id, name, editable, measured };

  return (
    <tr
      role="row"
      className="block rounded-lg border bg-card px-4 py-3 xl:table-row xl:border-x-0 xl:border-t-0 xl:p-0 xl:text-right"
    >
      <th
        role="rowheader"
        scope="row"
        className="block pb-1 text-left font-medium xl:table-cell xl:px-2 xl:py-2 xl:align-top"
      >
        <span className="text-muted-foreground">{item.code}</span>{" "}
        <span className="break-words">{item.description}</span>
      </th>
      <td role="cell" className={cn(cellClass, "xl:text-left")}>
        <Label>Satuan</Label>
        {item.unit}
      </td>
      <td role="cell" className={cellClass}>
        <Label>Kontrak</Label>
        {volumeText(item.contract)}
      </td>
      <td role="cell" className={cellClass}>
        <Label>s.d. minggu lalu</Label>
        {showCumulative ? volumeText(item.previous) : "—"}
      </td>
      <td role="cell" className={cellClass}>
        <Label>Harian</Label>
        {volumeText(daily)}
      </td>
      <td
        role="cell"
        className="block py-1 xl:table-cell xl:px-2 xl:py-2 xl:align-top"
      >
        {editable && row ? (
          <>
            <label
              htmlFor={fieldId("ukur")}
              className="mb-1 block text-sm font-medium xl:sr-only"
            >
              Hasil Ukur <span className="sr-only">{name}</span> ({item.unit})
            </label>
            <input
              id={fieldId("ukur")}
              data-column="ukur"
              inputMode="decimal"
              autoComplete="off"
              placeholder="Belum diukur"
              value={row.measured}
              aria-invalid={measuredError ? true : undefined}
              aria-describedby={
                measuredError ? fieldId("ukur-error") : undefined
              }
              onKeyDown={moveRow}
              onChange={(e) =>
                onChange(item.id, { measured: e.currentTarget.value })
              }
              className={cn(inputClass, "text-right font-semibold")}
            />
            {measuredError ? (
              <ErrorText id={fieldId("ukur-error")}>{measuredError}</ErrorText>
            ) : null}
          </>
        ) : (
          <span className="flex items-baseline justify-between gap-3 xl:block">
            <Label>Hasil Ukur</Label>
            <span className={measured === null ? "" : "font-semibold"}>
              {measured === null ? "Belum diukur" : volumeText(measured)}
            </span>
          </span>
        )}
        {active ? (
          <p className="mt-1 text-[13px] text-muted-foreground">
            Versi aktif {volumeText(active.get(item.id) ?? 0n)}
          </p>
        ) : null}
      </td>
      <td role="cell" className={cellClass}>
        <Label>Selisih</Label>
        <span className={difference ? "font-semibold" : undefined}>
          {difference === null ? "—" : signedVolume(difference)}
        </span>
      </td>
      <td
        role="cell"
        className={cn(
          "py-1 text-left xl:table-cell xl:px-2 xl:py-2 xl:align-top",
          needsReason || old?.reason ? "block" : "hidden",
        )}
      >
        {editable && row ? (
          needsReason ? (
            <>
              <label
                htmlFor={fieldId("alasan")}
                className="mb-1 block text-sm font-medium xl:sr-only"
              >
                Alasan selisih <span className="sr-only">{name}</span>
              </label>
              <input
                id={fieldId("alasan")}
                data-column="alasan"
                maxLength={500}
                value={row.reason}
                aria-invalid={reasonError ? true : undefined}
                aria-describedby={
                  reasonError ? fieldId("alasan-error") : undefined
                }
                placeholder="Wajib bila ada selisih"
                onKeyDown={moveRow}
                onChange={(e) =>
                  onChange(item.id, { reason: e.currentTarget.value })
                }
                className={inputClass}
              />
              {reasonError ? (
                <ErrorText id={fieldId("alasan-error")}>
                  {reasonError}
                </ErrorText>
              ) : null}
            </>
          ) : null
        ) : (
          <>
            <Label>Alasan: </Label>
            {old?.reason}
          </>
        )}
      </td>
      {months.length > 1 ? (
        <SplitCells
          {...cells}
          kind="bulan"
          columns={months.map((m) => ({
            key: String(m.no),
            label: m.label,
            daily: item.dailyByMonth[m.no] ?? 0n,
          }))}
          values={row?.allocations}
          stored={old?.allocations}
          error={allocationError}
          onChange={(allocations) => onChange(item.id, { allocations })}
        />
      ) : null}
      {contracts.length > 1 ? (
        <SplitCells
          {...cells}
          kind="versi"
          columns={contracts.map((c) => ({
            key: c.id,
            label: c.label,
            daily: item.byVersion[c.id]?.daily ?? null,
          }))}
          values={row?.parts}
          stored={old?.parts}
          error={partError}
          onChange={(parts) => onChange(item.id, { parts })}
        />
      ) : null}
      {showCumulative ? (
        <td role="cell" className={cellClass}>
          <Label>Kumulatif</Label>
          <span>
            {cumulative === null ? "—" : volumeText(cumulative)}
            <span className="text-muted-foreground xl:block">
              {" "}
              {percent === null ? "—" : formatPercent(percent)}
            </span>
          </span>
        </td>
      ) : null}
    </tr>
  );
}

/**
 * Pembagian hasil ukur ke dua bulan kontrak (PG-08) atau ke kontrak sebelum dan
 * sesudah tanggal berlaku (CC-08).
 */
function SplitCells({
  kind,
  itemId,
  name,
  columns,
  values,
  stored,
  editable,
  measured,
  error,
  onChange,
}: {
  kind: "bulan" | "versi";
  itemId: string;
  name: string;
  /** daily null = pekerjaan tidak ada di kontrak itu. */
  columns: { key: string; label: string; daily: bigint | null }[];
  values: Record<string, string> | undefined;
  stored: Record<string, bigint> | undefined;
  editable: boolean;
  measured: bigint | null;
  error: string | undefined;
  onChange: (values: Record<string, string>) => void;
}) {
  const open = columns.filter((c) => c.daily !== null);
  const errorId = `${kind}-error-${itemId}`;
  return columns.map((c) => {
    const at = open.indexOf(c);
    const id = `${kind}-${itemId}${at > 0 ? `-${c.key}` : ""}`;
    // Hanya ada di satu kontrak: seluruh hasil ukur otomatis milik kontrak itu.
    const fixed = open.length === 1 && at === 0 ? measured : null;
    // Hasil ukur 0 tidak perlu dibagi: semua bagian 0.
    const zero = measured === 0n && c.daily !== null;
    const part = zero ? 0n : editable ? fixed : stored?.[c.key];
    return (
      <td
        key={c.key}
        role="cell"
        className="block py-1 xl:table-cell xl:px-2 xl:py-2 xl:align-top"
      >
        {editable && !zero && values && c.daily !== null && open.length > 1 ? (
          <>
            <label
              htmlFor={id}
              className="mb-1 block text-sm font-medium xl:sr-only"
            >
              {c.label} <span className="sr-only">{name}</span>
            </label>
            <input
              id={id}
              data-column={`${kind}-${c.key}`}
              inputMode="decimal"
              autoComplete="off"
              value={values[c.key] ?? ""}
              aria-invalid={error ? true : undefined}
              aria-describedby={cn(`${id}-harian`, error && errorId)}
              onKeyDown={moveRow}
              onChange={(e) =>
                onChange({ ...values, [c.key]: e.currentTarget.value })
              }
              className={cn(inputClass, "text-right")}
            />
            <p
              id={`${id}-harian`}
              className="mt-1 text-[13px] text-muted-foreground"
            >
              Harian {volumeText(c.daily)}
            </p>
            {error && at === 0 ? (
              <ErrorText id={errorId}>{error}</ErrorText>
            ) : null}
          </>
        ) : (
          <span className="flex items-baseline justify-between gap-3 xl:block">
            <Label>{c.label}</Label>
            {part == null ? "—" : volumeText(part)}
          </span>
        )}
      </td>
    );
  });
}
