"use client";

import { ChevronRight, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import type { VisibleRow } from "@/features/rab/calc";
import { cn } from "@/lib/utils";
import { type ContractCalendar, formatWeekRangeLong } from "../calendar";
import {
  aggregateValue,
  EMPTY_CELLS,
  formatPct,
  formatPctVisible,
  fromProp,
  type GroupAggregate,
  type ItemStatus,
  itemWeight,
  type Schedule,
  type ScheduleBasis,
  type ScheduleMode,
  type ScheduleSummary,
} from "../engine";
import type { Target } from "../use-schedule-editor";
import { modeUnit, previewDistribution } from "./distribute-dialog";
import { ModeSwitch } from "./mode-switch";
import {
  itemCellText,
  ZERO_WEIGHT_HINT,
  zeroWeightLocked,
} from "./schedule-grid";

const STATE_TEXT: Record<ItemStatus["state"], string> = {
  kosong: "Belum dijadwalkan",
  sebagian: "Belum lengkap",
  lengkap: "Lengkap",
  berlebih: "Berlebih",
};

interface Props {
  visible: readonly VisibleRow[];
  paths: Map<string, string>;
  basis: ScheduleBasis;
  schedule: Schedule;
  summary: ScheduleSummary;
  groups: Map<string, GroupAggregate>;
  calendar: ContractCalendar;
  mode: ScheduleMode;
  onMode: (m: ScheduleMode) => void;
  editable: boolean;
  collapsed: ReadonlySet<string>;
  onToggle: (id: string) => void;
  detailId: string | null;
  /** Minggu yang perlu difokuskan saat lembar dibuka (navigasi kesalahan). */
  focusWeek: number | null;
  onDetail: (id: string | null) => void;
  onCommit: (id: string, week: number, text: string) => void;
  onDistribute: (targets: Target[]) => void;
  currentWeek: number | null;
}

/** Strip jadwal mini: minggu terisi ditandai, dapat ditelusuri tanpa tabel lebar. */
function Strip({
  cells,
  weeks,
  currentWeek,
}: {
  cells: ReadonlyMap<number, { kind: string }>;
  weeks: number;
  currentWeek: number | null;
}) {
  const filled = [...cells.keys()]
    .filter((w) => w >= 1 && w <= weeks)
    .sort((a, b) => a - b);
  return (
    <span
      className="mt-1 flex h-2 gap-px"
      aria-label={
        filled.length
          ? `Terjadwal minggu ${filled.join(", ")}`
          : "Belum dijadwalkan"
      }
      role="img"
    >
      {Array.from({ length: weeks }, (_, i) => {
        const c = cells.get(i + 1);
        return (
          <span
            key={i}
            className={cn(
              "min-w-0 flex-1 rounded-[1px]",
              c?.kind === "raw"
                ? "bg-danger"
                : c
                  ? "bg-primary/70"
                  : "bg-border",
              i + 1 === currentWeek && "outline outline-1 outline-brand",
            )}
          />
        );
      })}
    </span>
  );
}

/** Teks status item dalam satuan mode aktif. */
function statusText(
  st: ItemStatus,
  mode: ScheduleMode,
  basis: ScheduleBasis,
  id: string,
): string {
  const unit = modeUnit(mode);
  if (!st.computable)
    return `Isian tidak sah di minggu ${st.invalid.join(", ")}. Total dan sisa belum dapat dihitung; tidak dapat disimpan.`;
  const abs = st.remaining < 0n ? -st.remaining : st.remaining;
  const rem = fromProp(abs, mode, basis, id);
  const total = fromProp(st.total, mode, basis, id);
  const r = rem == null ? "\u2014" : `${formatPctVisible(rem)}%`;
  if (st.state === "berlebih")
    return `Berlebih: total ${total == null ? "\u2014" : formatPct(total)}%, lebih ${r} ${unit}. Tidak dapat disimpan.`;
  if (st.state === "lengkap")
    return mode === "bobot"
      ? `Lengkap: ${total == null ? "\u2014" : formatPctVisible(total)}% bobot proyek (100% progres item).`
      : "Lengkap 100,00% progres item.";
  if (st.state === "kosong" && !st.required)
    return "Bobot nol: penjadwalan opsional, tidak memengaruhi kesiapan.";
  return `Sisa belum terjadwal ${r} ${unit}.`;
}

export function ScheduleMobile(p: Props) {
  const detail =
    p.visible.find((v) => v.row.id === p.detailId)?.row ??
    p.basis.rows.find((r) => r.id === p.detailId) ??
    null;
  const W = p.calendar.weeks.length;
  const [from, setFrom] = useState(1);
  const [to, setTo] = useState(W);
  const [seenDetail, setSeenDetail] = useState<string | null>(null);
  // Atur ulang rentang hanya saat item berganti (bukan setiap render).
  if ((detail?.id ?? null) !== seenDetail) {
    setSeenDetail(detail?.id ?? null);
    setFrom(1);
    setTo(W);
  }

  // Navigasi kesalahan: gulir dan fokus ke minggu bermasalah di lembar detail.
  useEffect(() => {
    if (!p.detailId || !p.focusWeek) return;
    const t = window.setTimeout(() => {
      const el = document.getElementById(`m-w-${p.focusWeek}`);
      el?.scrollIntoView({ block: "center" });
      if (el instanceof HTMLInputElement) el.focus({ preventScroll: true });
    }, 250);
    return () => window.clearTimeout(t);
  }, [p.detailId, p.focusWeek]);

  return (
    <>
      <ul className="divide-y" aria-label="Daftar jadwal">
        {p.visible.map(({ row: r, depth, hasChildren }) => {
          const path = p.paths.get(r.id) ?? r.code;
          if (r.kind === "kelompok") {
            const g = p.groups.get(r.id);
            const total = g && aggregateValue(g.totalNum, g, p.mode, p.basis);
            const open = !p.collapsed.has(r.id);
            const bad = (g?.invalidWeeks.size ?? 0) > 0;
            return (
              <li key={r.id} className="bg-surface-subtle">
                <button
                  type="button"
                  aria-expanded={hasChildren ? open : undefined}
                  onClick={() => p.onToggle(r.id)}
                  className="flex min-h-12 w-full items-center gap-1.5 pr-3 text-left"
                  style={{ paddingLeft: 4 + depth * 12 }}
                >
                  <ChevronRight
                    aria-hidden
                    className={cn(
                      "size-4 shrink-0 text-muted-foreground transition-transform",
                      open && hasChildren && "rotate-90",
                    )}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm leading-5 font-semibold">
                      {path} {r.description}
                    </span>
                    <span className="tabular block text-[13px] text-muted-foreground">
                      Terjadwal{" "}
                      {total == null || bad ? "\u2014" : `${formatPct(total)}%`}
                    </span>
                  </span>
                </button>
              </li>
            );
          }
          const st = p.summary.items.get(r.id);
          const w = itemWeight(p.basis, r.id);
          const t =
            st && st.computable
              ? fromProp(st.total, p.mode, p.basis, r.id)
              : null;
          const cells = p.schedule.get(r.id) ?? EMPTY_CELLS;
          const bad = st && (st.state === "berlebih" || st.invalid.length > 0);
          return (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => p.onDetail(r.id)}
                className="flex min-h-14 w-full items-start gap-2 py-2.5 pr-3 text-left hover:bg-accent"
                style={{ paddingLeft: 26 + depth * 12 }}
              >
                <span className="min-w-0 flex-1">
                  <span
                    className={cn(
                      "block text-sm leading-5",
                      bad && "text-danger",
                    )}
                  >
                    <span className="font-semibold">{path}</span>{" "}
                    {r.description || "(tanpa uraian)"}
                  </span>
                  <span className="tabular block text-[13px] leading-5 text-muted-foreground">
                    Bobot {w == null ? "\u2014" : `${formatPctVisible(w)}%`}
                    {w === 0n ? " (nol)" : ""} • Terjadwal{" "}
                    {t == null ? "\u2014" : `${formatPctVisible(t)}%`}
                  </span>
                  <span
                    className={cn(
                      "block text-[12px] font-medium",
                      st?.state === "lengkap" && st.computable
                        ? "text-success"
                        : bad
                          ? "text-danger"
                          : st?.required
                            ? "text-warning"
                            : "text-muted-foreground",
                    )}
                  >
                    {st
                      ? st.invalid.length
                        ? "Isian tidak sah"
                        : !st.required && st.state === "kosong"
                          ? "Opsional (bobot nol)"
                          : STATE_TEXT[st.state]
                      : ""}
                  </span>
                  <Strip cells={cells} weeks={W} currentWeek={p.currentWeek} />
                </span>
                {bad ? (
                  <TriangleAlert
                    aria-label="Perlu diperiksa"
                    className="mt-0.5 size-4 shrink-0 text-danger"
                  />
                ) : null}
                <ChevronRight
                  aria-hidden
                  className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                />
              </button>
            </li>
          );
        })}
      </ul>

      <Sheet open={detail != null} onOpenChange={(o) => !o && p.onDetail(null)}>
        <SheetContent
          side="bottom"
          className="max-h-[90dvh] overflow-y-auto rounded-t-xl"
        >
          {detail
            ? (() => {
                const id = detail.id;
                const st = p.summary.items.get(id);
                const cells = p.schedule.get(id) ?? EMPTY_CELLS;
                const w = itemWeight(p.basis, id);
                const locked = zeroWeightLocked(p.basis, id, p.mode);
                const target: Target = {
                  id,
                  weeks:
                    from <= to
                      ? Array.from(
                          { length: to - from + 1 },
                          (_, i) => from + i,
                        )
                      : [],
                };
                const preview =
                  from <= to
                    ? previewDistribution(
                        [target],
                        p.schedule,
                        p.basis,
                        p.mode,
                      )[0]
                    : null;
                const tone = !st
                  ? ""
                  : !st.computable || st.state === "berlebih"
                    ? "bg-danger-soft text-danger"
                    : st.state === "lengkap"
                      ? "bg-success-soft text-success"
                      : !st.required
                        ? "bg-surface-subtle text-muted-foreground"
                        : "bg-warning-soft text-warning";
                return (
                  <>
                    <SheetHeader className="pb-0">
                      <SheetTitle>
                        {p.paths.get(id)} {detail.description}
                      </SheetTitle>
                      <SheetDescription>
                        Bobot RAB{" "}
                        {w == null ? "\u2014" : `${formatPctVisible(w)}%`}
                        {w === 0n ? " (bobot nol)" : ""} •{" "}
                        {p.editable
                          ? "Draf dapat diubah"
                          : "Kontrak aktif • hanya baca"}
                      </SheetDescription>
                    </SheetHeader>
                    <div className="flex flex-col gap-3 px-4">
                      <ModeSwitch
                        mode={p.mode}
                        onChange={p.onMode}
                        className="self-start"
                      />
                      {st ? (
                        <p
                          className={cn(
                            "rounded-md px-3 py-2 text-sm font-medium",
                            tone,
                          )}
                          data-testid="status-item"
                        >
                          <span className="block text-[12px] font-normal opacity-80">
                            Status pekerjaan
                          </span>
                          {statusText(st, p.mode, p.basis, id)}
                        </p>
                      ) : null}
                      {locked ? (
                        <p className="rounded-md bg-surface-subtle px-3 py-2 text-[13px] text-muted-foreground">
                          {ZERO_WEIGHT_HINT}
                        </p>
                      ) : null}
                      {p.editable && !locked ? (
                        <fieldset className="rounded-md border p-3">
                          <legend className="px-1 text-sm font-medium">
                            Distribusi merata
                          </legend>
                          <div className="grid grid-cols-2 gap-2">
                            {(
                              [
                                ["m-dist-from", "Minggu mulai", from, setFrom],
                                ["m-dist-to", "Minggu akhir", to, setTo],
                              ] as const
                            ).map(([fid, label, v, setV]) => {
                              const wk = p.calendar.weeks[v - 1];
                              return (
                                <div key={fid} className="min-w-0">
                                  <label
                                    htmlFor={fid}
                                    className="mb-1 block text-[13px] text-muted-foreground"
                                  >
                                    {label}
                                  </label>
                                  <select
                                    id={fid}
                                    value={v}
                                    aria-describedby={`${fid}-tgl`}
                                    onChange={(e) =>
                                      setV(Number(e.currentTarget.value))
                                    }
                                    className="h-11 w-full rounded-md border border-input bg-card px-2 text-base"
                                  >
                                    {p.calendar.weeks.map((x) => (
                                      <option key={x.n} value={x.n}>
                                        Minggu {x.n}
                                      </option>
                                    ))}
                                  </select>
                                  <span
                                    id={`${fid}-tgl`}
                                    data-testid={`${fid}-tgl`}
                                    className="mt-1 block text-[12px] leading-4 text-muted-foreground"
                                  >
                                    {wk ? formatWeekRangeLong(wk) : ""}
                                    {wk?.partial
                                      ? ` (parsial, ${wk.days} hari)`
                                      : ""}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                          <div
                            className="mt-2 text-[13px]"
                            data-testid="pratinjau-hp"
                          >
                            <span className="block text-[12px] text-muted-foreground">
                              Pratinjau distribusi
                            </span>
                            {from > to ? (
                              <span className="font-medium text-danger">
                                Minggu akhir harus sama atau sesudah minggu
                                mulai.
                              </span>
                            ) : preview ? (
                              <>
                                <span
                                  className={cn(
                                    "tabular block",
                                    !preview.ok && "font-medium text-danger",
                                  )}
                                >
                                  {preview.text}
                                </span>
                                {preview.overwritten ? (
                                  <span className="block text-warning">
                                    Menggantikan {preview.overwritten} sel
                                    terisi.
                                  </span>
                                ) : null}
                                {preview.notes.map((n) => (
                                  <span
                                    key={n}
                                    className="block text-[12px] text-muted-foreground"
                                  >
                                    {n}
                                  </span>
                                ))}
                              </>
                            ) : null}
                          </div>
                          <Button
                            size="lg"
                            className="mt-2 h-11 w-full"
                            disabled={!preview?.ok}
                            onClick={() => p.onDistribute([target])}
                          >
                            {preview?.ok && preview.overwritten
                              ? "Timpa dan distribusikan"
                              : "Distribusikan"}
                          </Button>
                        </fieldset>
                      ) : null}
                      <ul
                        className="flex flex-col divide-y rounded-md border"
                        aria-label="Distribusi mingguan"
                      >
                        {p.calendar.weeks.map((wk) => {
                          const c = cells.get(wk.n);
                          const text = itemCellText(
                            cells,
                            wk.n,
                            p.mode,
                            p.basis,
                            id,
                          );
                          const inputId = `m-w-${wk.n}`;
                          return (
                            <li
                              key={wk.n}
                              className={cn(
                                "flex items-center gap-3 px-3 py-1.5",
                                c?.kind === "ok" && "bg-[#e3eef9]",
                                c?.kind === "raw" && "bg-danger-soft",
                              )}
                            >
                              <label
                                htmlFor={inputId}
                                className="min-w-0 flex-1 text-sm"
                              >
                                <span className="font-medium">
                                  Minggu {wk.n}
                                </span>
                                {wk.n === p.currentWeek ? (
                                  <span className="ml-1 text-[12px] font-medium text-brand">
                                    • minggu ini
                                  </span>
                                ) : null}
                                <span className="block text-[12px] text-muted-foreground">
                                  {formatWeekRangeLong(wk)}
                                  {wk.partial ? ` (${wk.days} hari)` : ""}
                                </span>
                                {c?.kind === "raw" ? (
                                  <span className="block text-[12px] font-medium text-danger">
                                    {c.reason}
                                  </span>
                                ) : null}
                              </label>
                              {p.editable && !locked ? (
                                <input
                                  key={`${wk.n}:${p.mode}:${text}`}
                                  id={inputId}
                                  defaultValue={
                                    c?.kind === "raw" ? c.text : text
                                  }
                                  inputMode="decimal"
                                  aria-invalid={c?.kind === "raw" || undefined}
                                  onFocus={(e) =>
                                    // Keyboard virtual: jaga input tetap terlihat.
                                    e.currentTarget.scrollIntoView({
                                      block: "center",
                                    })
                                  }
                                  onBlur={(e) => {
                                    const v = e.currentTarget.value;
                                    if (
                                      v !== (c?.kind === "raw" ? c.text : text)
                                    )
                                      p.onCommit(id, wk.n, v);
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter")
                                      e.currentTarget.blur();
                                  }}
                                  className={cn(
                                    "tabular h-11 w-28 rounded-md border border-input bg-card px-2 text-right text-base",
                                    c?.kind === "raw" && "border-danger",
                                  )}
                                />
                              ) : (
                                <span id={inputId} className="tabular text-sm">
                                  {text || "\u2014"}
                                </span>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                    <SheetFooter className="sticky bottom-0 bg-background pb-[max(1rem,env(safe-area-inset-bottom))]">
                      <Button
                        size="lg"
                        className="h-11"
                        onClick={() => p.onDetail(null)}
                      >
                        Selesai
                      </Button>
                    </SheetFooter>
                  </>
                );
              })()
            : null}
        </SheetContent>
      </Sheet>
    </>
  );
}
