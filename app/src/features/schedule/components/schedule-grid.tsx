"use client";

import { ChevronRight, TriangleAlert } from "lucide-react";
import * as React from "react";
import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { parseClipboard, type VisibleRow } from "@/features/rab/calc";
import { type ContractCalendar, formatWeekRange } from "../calendar";
import {
  aggregateValue,
  exactPct,
  formatPct,
  formatPctVisible,
  fromProp,
  type GroupAggregate,
  type ItemCells,
  type ItemStatus,
  itemWeight,
  type ScheduleBasis,
  type ScheduleMode,
  type ScheduleSummary,
  EMPTY_CELLS,
  type Schedule,
  recapWeeks,
} from "../engine";

export interface CellPos {
  row: string;
  week: number;
}
export interface GridSelection {
  anchor: CellPos;
  focus: CellPos;
}
export interface SelRect {
  r0: number;
  r1: number;
  w0: number;
  w1: number;
}

export function selectionRect(
  visible: readonly VisibleRow[],
  sel: GridSelection | null,
): SelRect | null {
  if (!sel) return null;
  const a = visible.findIndex((v) => v.row.id === sel.anchor.row);
  const f = visible.findIndex((v) => v.row.id === sel.focus.row);
  if (f < 0) return null;
  const ai = a < 0 ? f : a;
  return {
    r0: Math.min(ai, f),
    r1: Math.max(ai, f),
    w0: Math.min(sel.anchor.week, sel.focus.week),
    w1: Math.max(sel.anchor.week, sel.focus.week),
  };
}

/** Sel item yang dapat diedit dalam seleksi (kelompok tidak pernah ikut). */
export function selectedTargets(
  visible: readonly VisibleRow[],
  rect: SelRect | null,
): { id: string; weeks: number[] }[] {
  if (!rect) return [];
  const weeks: number[] = [];
  for (let w = rect.w0; w <= rect.w1; w++) weeks.push(w);
  const out: { id: string; weeks: number[] }[] = [];
  for (let i = rect.r0; i <= rect.r1; i++) {
    const r = visible[i]?.row;
    if (r?.kind === "item") out.push({ id: r.id, weeks });
  }
  return out;
}

export interface GridActions {
  commit: (id: string, week: number, text: string) => void;
  clear: (targets: { id: string; weeks: number[] }[]) => void;
  paste: (rowIndex: number, week: number, matrix: string[][]) => void;
  undo: () => void;
  redo: () => void;
  toggle: (id: string) => void;
}

interface Props {
  visible: readonly VisibleRow[];
  paths: Map<string, string>;
  basis: ScheduleBasis;
  schedule: Schedule;
  summary: ScheduleSummary;
  groups: Map<string, GroupAggregate>;
  calendar: ContractCalendar;
  mode: ScheduleMode;
  editable: boolean;
  collapsed: ReadonlySet<string>;
  currentWeek: number | null;
  realization: (number | null)[] | null;
  selection: GridSelection | null;
  onSelect: (sel: GridSelection | null) => void;
  /** Tablet/HP sentuh: ketukan berikutnya memperluas rentang. */
  rangeMode: boolean;
  coarse: boolean;
  actions: GridActions;
  full: boolean;
  statusId: string;
}

/**
 * Lebar dan posisi sticky kolom tetap. Tablet (<1024): Kode + Uraian ramping
 * sticky kiri. Laptop: Kode + Uraian + Bobot sticky kiri, Total + Sisa sticky
 * kanan. Bayangan muncul hanya bila ada kolom tersembunyi di baliknya.
 */
const COL = {
  // Tablet: lebar 100px + indentasi 8px/level agar kode bertingkat (mis. IV.A.1) terbaca utuh.
  code: "sticky left-0 w-[100px] min-w-[100px] max-w-[100px]",
  desc: "sticky left-[100px] w-[192px] min-w-[192px] max-w-[192px] lg:w-[260px] lg:min-w-[260px] lg:max-w-[260px] max-lg:shadow-[inset_-1px_0_0_var(--border)] max-lg:group-data-[edge-left=true]/sc:shadow-[4px_0_6px_-4px_rgba(16,42,67,0.3)]",
  weight:
    "w-[84px] min-w-[84px] lg:left-[360px] lg:shadow-[inset_-1px_0_0_var(--border)] lg:group-data-[edge-left=true]/sc:shadow-[4px_0_6px_-4px_rgba(16,42,67,0.3)]",
  total:
    "w-[88px] min-w-[88px] border-l lg:right-[124px] lg:group-data-[edge-right=true]/sc:shadow-[-4px_0_6px_-4px_rgba(16,42,67,0.3)]",
  remain:
    "w-[124px] min-w-[124px] max-w-[124px] overflow-hidden text-ellipsis lg:right-0",
};
const FULL_PCT = 100n * 10n ** 10n;

const realFmt = new Intl.NumberFormat("id-ID", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});
const fmtReal = (v: number | null) =>
  v == null ? "\u2014" : realFmt.format(v);
/** Deviasi bertanda eksplisit (+, − U+2212, atau 0). */
const fmtDev = (v: number | null) =>
  v == null
    ? "\u2014"
    : v > 0
      ? `+${realFmt.format(v)}`
      : v < 0
        ? `\u2212${realFmt.format(-v)}`
        : realFmt.format(0);

/** Item berbobot nol tidak dapat diisi lewat mode Bobot Proyek. */
export const zeroWeightLocked = (
  basis: ScheduleBasis,
  id: string,
  mode: ScheduleMode,
) => mode === "bobot" && basis.value.get(id) === 0n;
export const ZERO_WEIGHT_HINT =
  "Pekerjaan berbobot nol: tidak berkontribusi ke bobot proyek. Isi melalui mode Progres Item (opsional).";

/** Teks tampil satu sel item pada mode aktif. */
export function itemCellText(
  cells: ItemCells,
  week: number,
  mode: ScheduleMode,
  basis: ScheduleBasis,
  id: string,
  exact = false,
): string {
  const c = cells.get(week);
  if (!c) return "";
  if (c.kind === "raw") return c.text;
  const v = fromProp(c.p, mode, basis, id);
  if (v == null) return "\u2014";
  return exact ? exactPct(v) : formatPctVisible(v);
}

/** Jaga sel aktif terlihat: tidak tertutup header atau kolom sticky kiri/kanan. */
function keepVisible(sc: HTMLElement, el: HTMLElement) {
  const box = sc.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  const head =
    sc.querySelector("thead")?.getBoundingClientRect().bottom ?? box.top;
  const bottom = box.top + sc.clientHeight;
  if (r.top < head) sc.scrollTop -= head - r.top;
  else if (r.bottom > bottom) sc.scrollTop += r.bottom - bottom;
  // Kolom sticky horizontal ditentukan dari gaya aktual (berbeda per breakpoint).
  const heads = [
    ...sc.querySelectorAll<HTMLElement>("thead tr:first-child th"),
  ];
  const lefts = heads.filter((e) => getComputedStyle(e).left !== "auto");
  const rights = heads.filter((e) => getComputedStyle(e).right !== "auto");
  const stickyRight = lefts.length
    ? Math.max(...lefts.map((e) => e.getBoundingClientRect().right))
    : box.left;
  const stickyLeftOfRight = rights.length
    ? Math.min(...rights.map((e) => e.getBoundingClientRect().left))
    : box.left + sc.clientWidth;
  if (r.left < stickyRight) sc.scrollLeft -= stickyRight - r.left;
  else if (r.right > stickyLeftOfRight)
    sc.scrollLeft += r.right - stickyLeftOfRight;
}

export function ScheduleGrid(props: Props) {
  const {
    visible,
    paths,
    basis,
    schedule,
    summary,
    groups,
    calendar,
    mode,
    editable,
    collapsed,
    currentWeek,
    realization,
    selection,
    onSelect,
    rangeMode,
    coarse,
    actions,
    full,
    statusId,
  } = props;
  const weeks = calendar.weeks;
  const W = weeks.length;
  const tableRef = useRef<HTMLTableElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState<{
    row: string;
    week: number;
    text: string;
  } | null>(null);
  const dragging = useRef(false);
  const [edges, setEdges] = useState({ left: false, right: false });
  const rect = selectionRect(visible, selection);
  const focus = selection?.focus ?? null;
  const focusIndex = focus
    ? visible.findIndex((v) => v.row.id === focus.row)
    : -1;

  useEffect(() => {
    const up = () => {
      dragging.current = false;
    };
    window.addEventListener("mouseup", up);
    return () => window.removeEventListener("mouseup", up);
  }, []);

  // Sel aktif selalu digulir ke area terlihat.
  useEffect(() => {
    if (focusIndex < 0 || !focus) return;
    const el = document.getElementById(`ts-r${focusIndex}-w${focus.week}`);
    if (el && scrollerRef.current) keepVisible(scrollerRef.current, el);
  }, [focusIndex, focus]);

  const onScroll = () => {
    const sc = scrollerRef.current;
    if (!sc) return;
    const left = sc.scrollLeft > 0;
    const right = sc.scrollLeft + sc.clientWidth < sc.scrollWidth - 1;
    if (left !== edges.left || right !== edges.right) setEdges({ left, right });
  };
  useEffect(onScroll);

  const isEditable = (rowId: string) =>
    editable &&
    visible.find((v) => v.row.id === rowId)?.row.kind === "item" &&
    !zeroWeightLocked(basis, rowId, mode);

  const setFocus = (row: string, week: number, extend: boolean) => {
    onSelect(
      extend && selection
        ? { anchor: selection.anchor, focus: { row, week } }
        : { anchor: { row, week }, focus: { row, week } },
    );
  };

  const move = (dr: number, dw: number, extend: boolean): boolean => {
    if (!visible.length) return false;
    const cur = focus ?? { row: visible[0]!.row.id, week: 1 };
    const i = Math.max(
      0,
      visible.findIndex((v) => v.row.id === cur.row),
    );
    const ni = Math.min(visible.length - 1, Math.max(0, i + dr));
    const nw = Math.min(W, Math.max(1, cur.week + dw));
    setFocus(visible[ni]!.row.id, nw, extend);
    return true;
  };

  const startEdit = (initial?: string) => {
    if (!focus || !isEditable(focus.row)) return;
    const cells = schedule.get(focus.row) ?? EMPTY_CELLS;
    setEditing({
      row: focus.row,
      week: focus.week,
      text:
        initial ??
        itemCellText(cells, focus.week, mode, basis, focus.row, true),
    });
  };

  // Ref penjaga agar satu edit hanya di-commit sekali (Enter lalu blur saat input dilepas).
  const editRef = useRef(editing);
  useLayoutEffect(() => {
    editRef.current = editing;
  }, [editing]);
  const finishEdit = (commit: boolean, refocus = true) => {
    const ed = editRef.current;
    editRef.current = null;
    if (ed && commit) actions.commit(ed.row, ed.week, ed.text);
    setEditing(null);
    if (refocus) tableRef.current?.focus({ preventScroll: true });
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTableElement>) => {
    if ((e.target as HTMLElement).tagName === "INPUT") return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key;
    if (mod && (k === "z" || k === "Z")) {
      if (!editable) return;
      e.preventDefault();
      if (e.shiftKey) actions.redo();
      else actions.undo();
      return;
    }
    if (mod && (k === "y" || k === "Y")) {
      if (!editable) return;
      e.preventDefault();
      actions.redo();
      return;
    }
    if (mod) return; // salin/tempel ditangani event clipboard
    const arrows: Record<string, [number, number]> = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
    };
    if (arrows[k]) {
      e.preventDefault();
      move(arrows[k][0], arrows[k][1], e.shiftKey);
    } else if (k === "Enter") {
      e.preventDefault();
      move(e.shiftKey ? -1 : 1, 0, false);
    } else if (k === "Tab") {
      if (!focus) return;
      const i = visible.findIndex((v) => v.row.id === focus.row);
      const back = e.shiftKey;
      const atEdge = back
        ? i <= 0 && focus.week <= 1
        : i >= visible.length - 1 && focus.week >= W;
      if (atEdge) return; // keluar dari tabel seperti biasa
      e.preventDefault();
      if (!back && focus.week >= W) setFocus(visible[i + 1]!.row.id, 1, false);
      else if (back && focus.week <= 1)
        setFocus(visible[i - 1]!.row.id, W, false);
      else move(0, back ? -1 : 1, false);
    } else if (k === "Home" || k === "End") {
      e.preventDefault();
      if (focus) setFocus(focus.row, k === "Home" ? 1 : W, e.shiftKey);
    } else if (k === "F2") {
      e.preventDefault();
      startEdit();
    } else if (k === "Delete" || k === "Backspace") {
      if (!editable) return;
      e.preventDefault();
      actions.clear(selectedTargets(visible, rect));
    } else if (k === "Escape") {
      if (selection && (rect?.r0 !== rect?.r1 || rect?.w0 !== rect?.w1)) {
        e.preventDefault();
        onSelect({ anchor: selection.focus, focus: selection.focus });
      }
    } else if (k.length === 1 && !e.altKey && editable) {
      if (focus && isEditable(focus.row)) {
        e.preventDefault();
        startEdit(k);
      }
    }
  };

  const cellFromEvent = (e: React.MouseEvent): CellPos | null => {
    const td = (e.target as HTMLElement).closest<HTMLElement>("td[data-week]");
    if (!td) return null;
    return { row: td.dataset.rowId ?? "", week: Number(td.dataset.week) };
  };

  const onMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    const pos = cellFromEvent(e);
    if (!pos) return;
    if ((e.target as HTMLElement).tagName === "INPUT") return;
    const wasActive =
      focus?.row === pos.row &&
      focus.week === pos.week &&
      rect?.r0 === rect?.r1 &&
      rect?.w0 === rect?.w1;
    e.preventDefault();
    tableRef.current?.focus({ preventScroll: true });
    if (editing) finishEdit(true);
    setFocus(pos.row, pos.week, e.shiftKey || (rangeMode && !!selection));
    // Sentuh: ketuk sel aktif sekali lagi untuk mengedit.
    if (coarse && wasActive && !rangeMode && isEditable(pos.row))
      setEditing({
        row: pos.row,
        week: pos.week,
        text: itemCellText(
          schedule.get(pos.row) ?? EMPTY_CELLS,
          pos.week,
          mode,
          basis,
          pos.row,
          true,
        ),
      });
    dragging.current = !coarse;
  };

  const onMouseOver = (e: React.MouseEvent) => {
    if (!dragging.current) return;
    const pos = cellFromEvent(e);
    if (pos && selection) onSelect({ anchor: selection.anchor, focus: pos });
  };

  const onCopy = (e: React.ClipboardEvent) => {
    if ((e.target as HTMLElement).tagName === "INPUT" || !rect) return;
    e.preventDefault();
    const lines: string[] = [];
    for (let i = rect.r0; i <= rect.r1; i++) {
      const r = visible[i]!.row;
      const vals: string[] = [];
      for (let w = rect.w0; w <= rect.w1; w++) {
        if (r.kind === "item")
          vals.push(
            itemCellText(
              schedule.get(r.id) ?? EMPTY_CELLS,
              w,
              mode,
              basis,
              r.id,
              true,
            ),
          );
        else {
          const g = groups.get(r.id);
          const v = g && aggregateValue(g.weekNum[w - 1] ?? 0n, g, mode, basis);
          vals.push(v ? exactPct(v) : "");
        }
      }
      lines.push(vals.join("\t"));
    }
    e.clipboardData.setData("text/plain", lines.join("\n"));
  };

  const onPaste = (e: React.ClipboardEvent) => {
    if ((e.target as HTMLElement).tagName === "INPUT" || !editable) return;
    if (!rect) return;
    e.preventDefault();
    actions.paste(
      rect.r0,
      rect.w0,
      parseClipboard(e.clipboardData.getData("text/plain")),
    );
  };

  const activeId =
    focus && focusIndex >= 0 ? `ts-r${focusIndex}-w${focus.week}` : undefined;
  // Rekap proyek: tidak bergantung mode, pencarian, kelompok tertutup atau scroll.
  const recap = recapWeeks(summary, realization, W);
  const SEMENTARA =
    "Sementara: ada isian tidak sah pada minggu ini atau sebelumnya.";

  return (
    <div
      ref={scrollerRef}
      data-ts-scroller
      data-edge-left={edges.left}
      data-edge-right={edges.right}
      onScroll={onScroll}
      className={cn(
        "group/sc relative overflow-auto overscroll-contain",
        full ? "min-h-0 flex-1" : "max-h-[max(26rem,calc(100dvh-17rem))]",
      )}
    >
      <table
        ref={tableRef}
        role="grid"
        aria-label="Time Schedule"
        aria-readonly={!editable}
        aria-multiselectable
        aria-describedby={statusId}
        aria-activedescendant={activeId}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onMouseDown={onMouseDown}
        onMouseOver={onMouseOver}
        onDoubleClick={(e) => {
          if (cellFromEvent(e)) startEdit();
        }}
        onCopy={onCopy}
        onPaste={onPaste}
        className="w-max border-separate border-spacing-0 text-[13px] outline-none select-none focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        <caption className="sr-only">
          Time Schedule mingguan.{" "}
          {mode === "bobot"
            ? "Nilai sel dalam bobot proyek (%)."
            : "Nilai sel dalam progres item (%)."}{" "}
          {editable ? "Draf dapat diubah." : "Kontrak aktif, hanya baca."}
        </caption>
        <thead className="text-[12px] text-muted-foreground">
          <tr role="row">
            <th
              rowSpan={3}
              scope="col"
              className={cn(
                "top-0 z-40 h-[84px] border-b bg-[#eef2f6] px-2 text-left font-semibold uppercase",
                COL.code,
              )}
            >
              Kode
            </th>
            <th
              rowSpan={3}
              scope="col"
              className={cn(
                "top-0 z-40 border-b bg-[#eef2f6] px-2 text-left font-semibold uppercase",
                COL.desc,
              )}
            >
              Uraian pekerjaan
            </th>
            <th
              rowSpan={3}
              scope="col"
              className={cn(
                "sticky top-0 z-40 border-b bg-[#eef2f6] px-2 text-right font-semibold uppercase",
                COL.weight,
              )}
            >
              Bobot RAB
            </th>
            {calendar.months.map((m) => (
              <th
                key={m.index}
                colSpan={m.toWeek - m.fromWeek + 1}
                scope="colgroup"
                title="Kelompok bulan untuk tampilan saja, bukan periode laporan bulanan resmi"
                className="sticky top-0 z-20 h-8 border-b border-l bg-[#eef2f6] px-2 text-center font-semibold"
              >
                {m.label}
              </th>
            ))}
            <th
              rowSpan={3}
              scope="col"
              className={cn(
                "sticky top-0 z-30 border-b bg-[#eef2f6] px-2 text-right font-semibold uppercase lg:z-40",
                COL.total,
              )}
            >
              Total
            </th>
            <th
              rowSpan={3}
              scope="col"
              className={cn(
                "sticky top-0 z-30 border-b bg-[#eef2f6] px-2 text-right font-semibold uppercase lg:z-40",
                COL.remain,
              )}
            >
              Sisa
            </th>
          </tr>
          <tr role="row">
            {weeks.map((w) => (
              <th
                key={w.n}
                scope="col"
                className={cn(
                  "sticky top-8 z-20 h-7 w-[76px] min-w-[76px] border-l bg-[#eef2f6] px-1 text-center font-semibold text-foreground",
                  w.n === currentWeek && "border-t-2 border-t-brand",
                )}
              >
                Mg {w.n}
                {w.n === currentWeek ? (
                  <span className="sr-only"> (minggu berjalan)</span>
                ) : null}
              </th>
            ))}
          </tr>
          <tr role="row">
            {weeks.map((w) => (
              <th
                key={w.n}
                scope="col"
                className={cn(
                  "sticky top-[60px] z-20 h-6 border-b border-l bg-[#eef2f6] px-1 text-center text-[11px] font-normal whitespace-nowrap",
                  w.n === currentWeek && "font-semibold text-foreground",
                )}
                title={
                  w.partial ? `${w.days} hari (minggu parsial)` : undefined
                }
              >
                {formatWeekRange(w)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {visible.map((vr, i) => {
            const r = vr.row;
            const sel =
              rect && i >= rect.r0 && i <= rect.r1
                ? ([rect.w0, rect.w1] as const)
                : null;
            return (
              <ScheduleRow
                key={r.id}
                index={i}
                vr={vr}
                path={paths.get(r.id) ?? r.code}
                open={!collapsed.has(r.id)}
                cells={schedule.get(r.id) ?? EMPTY_CELLS}
                status={summary.items.get(r.id)}
                group={groups.get(r.id)}
                basis={basis}
                mode={mode}
                weeks={W}
                editable={editable}
                currentWeek={currentWeek}
                sel0={sel?.[0] ?? 0}
                sel1={sel?.[1] ?? -1}
                activeWeek={focus?.row === r.id ? focus.week : 0}
                editing={editing?.row === r.id ? editing : null}
                onEditText={(text) =>
                  setEditing((ed) => (ed ? { ...ed, text } : ed))
                }
                onEditKey={(e) => {
                  if (e.key === "Escape") {
                    e.preventDefault();
                    finishEdit(false);
                  } else if (e.key === "Enter") {
                    e.preventDefault();
                    finishEdit(true);
                    move(e.shiftKey ? -1 : 1, 0, false);
                  } else if (e.key === "Tab") {
                    e.preventDefault();
                    finishEdit(true);
                    move(0, e.shiftKey ? -1 : 1, false);
                  } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                    e.preventDefault();
                    finishEdit(true);
                    move(e.key === "ArrowUp" ? -1 : 1, 0, false);
                  }
                }}
                onEditBlur={() => finishEdit(true, false)}
                onToggle={actions.toggle}
              />
            );
          })}
        </tbody>
        <tfoot className="text-[12px]">
          {(
            [
              ["plan", "Rencana mingguan"],
              ["plan-cum", "Kumulatif rencana"],
              ["real", "Realisasi mingguan (resmi)"],
              ["real-cum", "Kumulatif realisasi (resmi)"],
              ["dev", "Deviasi (poin)"],
            ] as const
          ).map(([key, label]) => (
            <tr
              key={key}
              role="row"
              data-recap={key}
              className={cn(key === "plan-cum" && "font-semibold")}
            >
              <th
                colSpan={2}
                scope="row"
                className="sticky left-0 z-10 border-b bg-surface-subtle px-2 py-1.5 text-left font-[inherit] max-lg:group-data-[edge-left=true]/sc:shadow-[4px_0_6px_-4px_rgba(16,42,67,0.3)]"
              >
                {label}
                {key.startsWith("real") && !realization ? (
                  <span className="block text-[11px] font-normal text-muted-foreground">
                    Belum ada hasil ukur mingguan yang disahkan
                  </span>
                ) : null}
                {key === "plan" && summary.provisional ? (
                  <span className="block text-[11px] font-normal text-warning">
                    * sementara: ada isian tidak sah
                  </span>
                ) : null}
                {key === "dev" ? (
                  <span className="block text-[11px] font-normal text-muted-foreground">
                    Kumulatif realisasi − kumulatif rencana
                  </span>
                ) : null}
              </th>
              <td
                className={cn(
                  "border-b bg-surface-subtle lg:sticky lg:z-10",
                  COL.weight,
                )}
              />
              {recap.map((r, i) => {
                const affected =
                  (key === "plan" && r.planAffected) ||
                  (key === "plan-cum" && r.cumAffected);
                const text =
                  key === "plan"
                    ? r.plan == null
                      ? "\u2014"
                      : formatPct(r.plan)
                    : key === "plan-cum"
                      ? r.planCum == null
                        ? "\u2014"
                        : formatPct(r.planCum)
                      : key === "real"
                        ? fmtReal(r.real)
                        : key === "real-cum"
                          ? fmtReal(r.realCum)
                          : fmtDev(r.dev);
                return (
                  <td
                    key={i}
                    data-week={i + 1}
                    title={
                      affected
                        ? SEMENTARA
                        : key === "dev" && r.dev == null && r.realCum != null
                          ? SEMENTARA
                          : undefined
                    }
                    className={cn(
                      "tabular border-b border-l bg-surface-subtle px-1.5 py-1.5 text-right whitespace-nowrap",
                      affected && "text-warning italic",
                      key === "dev" &&
                        r.dev != null &&
                        r.dev < 0 &&
                        "text-danger",
                      key === "dev" &&
                        r.dev != null &&
                        r.dev > 0 &&
                        "text-success",
                    )}
                  >
                    {text}
                    {affected ? <span aria-hidden>*</span> : null}
                    {affected ? (
                      <span className="sr-only"> (sementara)</span>
                    ) : null}
                  </td>
                );
              })}
              <td
                className={cn(
                  "tabular border-b bg-surface-subtle px-2 text-right lg:sticky lg:z-10",
                  COL.total,
                )}
              >
                {key === "plan" && summary.total != null
                  ? `${formatPct(summary.total)}${summary.provisional ? "*" : ""}`
                  : ""}
              </td>
              <td
                className={cn(
                  "tabular border-b bg-surface-subtle px-2 text-right lg:sticky lg:z-10",
                  COL.remain,
                )}
              >
                {key === "plan" && summary.total != null && !summary.provisional
                  ? formatPct(FULL_PCT - summary.total)
                  : ""}
              </td>
            </tr>
          ))}
        </tfoot>
      </table>
    </div>
  );
}

interface RowProps {
  index: number;
  vr: VisibleRow;
  path: string;
  open: boolean;
  cells: ItemCells;
  status: ItemStatus | undefined;
  group: GroupAggregate | undefined;
  basis: ScheduleBasis;
  mode: ScheduleMode;
  weeks: number;
  editable: boolean;
  currentWeek: number | null;
  sel0: number;
  sel1: number;
  activeWeek: number;
  editing: { week: number; text: string } | null;
  onEditText: (t: string) => void;
  onEditKey: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onEditBlur: () => void;
  onToggle: (id: string) => void;
}

const ScheduleRow = memo(
  function ScheduleRow(p: RowProps) {
    const r = p.vr.row;
    const isGroup = r.kind === "kelompok";
    const weight = isGroup
      ? p.group && p.group.value != null && p.basis.valid
        ? (p.group.value * FULL_PCT) / p.basis.work
        : null
      : itemWeight(p.basis, r.id);
    const st = p.status;
    let totalText = "";
    let remainText = "";
    let remainTone = "";
    const zero = !isGroup && p.basis.value.get(r.id) === 0n;
    const locked =
      p.editable && !isGroup && zeroWeightLocked(p.basis, r.id, p.mode);
    if (isGroup && p.group) {
      const t = aggregateValue(p.group.totalNum, p.group, p.mode, p.basis);
      // Ada isian tidak sah pada item turunan: total kelompok tidak final.
      totalText =
        t == null || p.group.invalidWeeks.size > 0 ? "\u2014" : formatPct(t);
    } else if (st && !st.computable) {
      totalText = "\u2014";
      remainText = "\u2014";
      remainTone = "text-danger font-semibold";
    } else if (st) {
      const t = fromProp(st.total, p.mode, p.basis, r.id);
      const rem = fromProp(
        st.remaining < 0n ? -st.remaining : st.remaining,
        p.mode,
        p.basis,
        r.id,
      );
      totalText = t == null ? "\u2014" : formatPct(t);
      if (st.state === "berlebih") {
        remainText = `Lebih ${rem == null ? "\u2014" : formatPct(rem)}`;
        remainTone = "text-danger font-semibold";
      } else if (st.state === "lengkap") {
        remainText = "Lengkap";
        remainTone = "text-success";
      } else if (st.state === "kosong") {
        remainText = st.required ? "Belum dijadwalkan" : "Opsional (bobot 0)";
        remainTone = "text-muted-foreground";
      } else {
        remainText = rem == null ? "\u2014" : formatPct(rem);
        remainTone = "text-warning font-medium";
      }
    }
    const rowBg = isGroup ? "bg-surface-subtle" : "bg-card";
    return (
      <tr role="row" data-row={r.id} data-kind={r.kind} className={rowBg}>
        <td
          className={cn("z-10 h-8 border-b px-0", COL.code, rowBg)}
          role="rowheader"
        >
          <div
            className="flex items-center pl-[calc(var(--depth)*8px)] lg:pl-[calc(var(--depth)*12px)]"
            style={{ "--depth": p.vr.depth } as React.CSSProperties}
          >
            {p.vr.hasChildren ? (
              <button
                type="button"
                tabIndex={-1}
                aria-expanded={p.open}
                aria-label={`${p.open ? "Tutup" : "Buka"} ${p.path}`}
                onMouseDown={(e) => e.stopPropagation()}
                onClick={() => p.onToggle(r.id)}
                className="flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-accent lg:size-7"
              >
                <ChevronRight
                  aria-hidden
                  className={cn(
                    "size-4 transition-transform",
                    p.open && "rotate-90",
                  )}
                />
              </button>
            ) : (
              <span className="w-6 shrink-0 lg:w-7" />
            )}
            <span
              className={cn("truncate px-1", isGroup && "font-semibold")}
              title={p.path}
            >
              {p.path}
            </span>
          </div>
        </td>
        <td className={cn("z-10 border-b px-2", COL.desc, rowBg)}>
          <span
            className={cn("block truncate", isGroup && "font-semibold")}
            title={r.description}
          >
            {r.description || "(tanpa uraian)"}
          </span>
        </td>
        <td
          className={cn(
            "tabular border-b px-2 text-right whitespace-nowrap lg:sticky lg:z-10",
            COL.weight,
            rowBg,
            isGroup && "font-semibold",
          )}
        >
          <span title={zero ? ZERO_WEIGHT_HINT : undefined}>
            {weight == null ? "\u2014" : formatPctVisible(weight)}
          </span>
        </td>
        {Array.from({ length: p.weeks }, (_, k) => {
          const w = k + 1;
          const selected = w >= p.sel0 && w <= p.sel1;
          const active = p.activeWeek === w;
          const id = `ts-r${p.index}-w${w}`;
          if (isGroup) {
            const v =
              p.group &&
              aggregateValue(
                p.group.weekNum[k] ?? 0n,
                p.group,
                p.mode,
                p.basis,
              );
            const bad = p.group?.invalidWeeks.has(w) ?? false;
            return (
              <td
                key={w}
                id={id}
                role="gridcell"
                aria-readonly
                aria-selected={selected}
                title={
                  bad
                    ? "Tidak dapat dihitung: ada isian tidak sah pada pekerjaan di kelompok ini."
                    : undefined
                }
                data-week={w}
                data-row-id={r.id}
                className={cn(
                  "tabular border-b border-l px-1.5 text-right font-semibold whitespace-nowrap",
                  v ? "bg-[#d8e6f3]" : "bg-surface-subtle",
                  selected && "shadow-[inset_0_0_0_999px_rgba(18,59,88,0.12)]",
                  active && "outline-2 -outline-offset-2 outline-primary",
                )}
              >
                {bad ? "\u2014" : v ? formatPct(v) : ""}
              </td>
            );
          }
          const c = p.cells.get(w);
          const invalid = c?.kind === "raw";
          const filled = c?.kind === "ok" && c.p > 0n;
          const ed = p.editing && p.editing.week === w ? p.editing : null;
          return (
            <td
              key={w}
              id={id}
              role="gridcell"
              aria-selected={selected}
              aria-readonly={!p.editable || locked}
              aria-invalid={invalid || undefined}
              data-week={w}
              data-row-id={r.id}
              data-filled={filled || undefined}
              title={invalid ? c.reason : locked ? ZERO_WEIGHT_HINT : undefined}
              className={cn(
                "tabular relative h-8 border-b border-l px-1.5 text-right whitespace-nowrap",
                filled ? "bg-[#e3eef9] text-foreground" : "bg-card",
                w === p.currentWeek && !filled && "bg-brand/5",
                locked && !filled && "bg-surface-subtle",
                invalid &&
                  "bg-danger-soft text-danger underline decoration-wavy underline-offset-2",
                selected && "shadow-[inset_0_0_0_999px_rgba(18,59,88,0.14)]",
                active && "outline-2 -outline-offset-2 outline-primary",
                ed && "p-0",
              )}
            >
              {ed ? (
                <input
                  autoFocus
                  aria-label={`Minggu ${w} ${p.path}`}
                  value={ed.text}
                  inputMode="decimal"
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(e) => p.onEditText(e.currentTarget.value)}
                  onKeyDown={p.onEditKey}
                  onBlur={p.onEditBlur}
                  className="tabular h-8 w-full min-w-0 rounded-[2px] border-2 border-primary bg-card px-1 text-right text-[13px] outline-none"
                />
              ) : invalid ? (
                <>
                  <span aria-hidden>! </span>
                  {c.text}
                </>
              ) : (
                itemCellText(p.cells, w, p.mode, p.basis, r.id)
              )}
            </td>
          );
        })}
        <td
          className={cn(
            "tabular border-b px-2 text-right whitespace-nowrap lg:sticky lg:z-10",
            COL.total,
            rowBg,
            isGroup && "font-semibold",
          )}
        >
          {totalText}
        </td>
        <td
          className={cn(
            "border-b px-2 text-right text-[12px] whitespace-nowrap lg:sticky lg:z-10",
            COL.remain,
            rowBg,
            remainTone,
          )}
          data-state={st?.state}
          data-computable={st ? String(st.computable) : undefined}
          title={
            st && !st.computable
              ? "Total dan sisa tidak dapat dihitung: perbaiki isian tidak sah."
              : undefined
          }
        >
          {st && !st.computable ? (
            <span className="sr-only">Isian tidak sah: </span>
          ) : null}
          {st?.state === "berlebih" ||
          (st && !st.computable) ||
          (st?.state === "sebagian" && st.required) ? (
            <TriangleAlert
              aria-hidden
              className="mr-1 inline size-3.5 align-[-2px]"
            />
          ) : null}
          {remainText}
        </td>
      </tr>
    );
  },
  (a, b) =>
    a.vr === b.vr &&
    a.index === b.index &&
    a.path === b.path &&
    a.open === b.open &&
    a.cells === b.cells &&
    a.status?.total === b.status?.total &&
    a.status?.state === b.status?.state &&
    a.status?.required === b.status?.required &&
    a.status?.computable === b.status?.computable &&
    a.group === b.group &&
    a.basis === b.basis &&
    a.mode === b.mode &&
    a.weeks === b.weeks &&
    a.editable === b.editable &&
    a.currentWeek === b.currentWeek &&
    a.sel0 === b.sel0 &&
    a.sel1 === b.sel1 &&
    a.activeWeek === b.activeWeek &&
    a.editing?.text === b.editing?.text &&
    a.editing?.week === b.editing?.week,
);
