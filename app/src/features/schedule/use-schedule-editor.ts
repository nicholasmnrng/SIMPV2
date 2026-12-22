"use client";

import { useCallback, useMemo, useState } from "react";
import {
  type Cell,
  commitText,
  distributeEven,
  EMPTY_CELLS,
  parsePercent,
  type Schedule,
  type ScheduleBasis,
  scheduleKey,
  type ScheduleMode,
  setCell,
  toProp,
  withCells,
} from "./engine";

interface History {
  schedule: Schedule;
  past: Schedule[];
  future: Schedule[];
}

/**
 * Perubahan belum disimpan per proyek + versi kontrak (memori sesi): berpindah
 * tab atau proyek tidak menghilangkan atau mencampur isian.
 */
const pending = new Map<string, History>();
const LIMIT = 100;

export type Target = { id: string; weeks: number[] };

export interface DistributionOutcome {
  id: string;
  ok: boolean;
  reason?: string;
}

const sameCell = (a: Cell | undefined, b: Cell | null) =>
  a == null
    ? b == null
    : b != null &&
      (a.kind === "ok"
        ? b.kind === "ok" && a.p === b.p
        : b.kind === "raw" && a.text === b.text);

export function useScheduleEditor(
  stateKey: string,
  saved: Schedule,
  basis: ScheduleBasis,
) {
  const [state, setState] = useState<History>(
    () => pending.get(stateKey) ?? { schedule: saved, past: [], future: [] },
  );

  const set = useCallback(
    (fn: (h: History) => History) =>
      setState((prev) => {
        const next = fn(prev);
        if (next !== prev) pending.set(stateKey, next);
        return next;
      }),
    [stateKey],
  );

  /** Satu operasi = satu langkah undo. */
  const apply = useCallback(
    (fn: (s: Schedule) => Schedule) =>
      set((h) => {
        const next = fn(h.schedule);
        if (next === h.schedule) return h;
        return {
          schedule: next,
          past: [...h.past.slice(-(LIMIT - 1)), h.schedule],
          future: [],
        };
      }),
    [set],
  );

  const commit = useCallback(
    (id: string, week: number, text: string, mode: ScheduleMode) =>
      apply((s) => {
        const cells = s.get(id) ?? EMPTY_CELLS;
        const cell = commitText(cells, week, text, mode, basis, id);
        return sameCell(cells.get(week), cell) ? s : setCell(s, id, week, cell);
      }),
    [apply, basis],
  );

  const clear = useCallback(
    (targets: Target[]) =>
      apply((s) => {
        let next = s;
        for (const t of targets)
          for (const w of t.weeks)
            if (next.get(t.id)?.has(w)) next = setCell(next, t.id, w, null);
        return next;
      }),
    [apply],
  );

  /** Isi nilai yang sama ke semua sel terpilih (pada mode aktif). */
  const fill = useCallback(
    (targets: Target[], text: string, mode: ScheduleMode) =>
      apply((s) => {
        let next = s;
        const parsed = parsePercent(text);
        for (const t of targets) {
          const prop = parsed.ok ? toProp(parsed.v, mode, basis, t.id) : parsed;
          const cell: Cell | null =
            text.trim() === ""
              ? null
              : prop.ok
                ? prop.v === 0n
                  ? null
                  : { kind: "ok", p: prop.v }
                : { kind: "raw", text, reason: prop.reason };
          for (const w of t.weeks) next = setCell(next, t.id, w, cell);
        }
        return next;
      }),
    [apply, basis],
  );

  /** Distribusi merata per item secara independen. Item yang gagal tidak diubah. */
  const current = state.schedule;
  const distribute = useCallback(
    (targets: Target[]): DistributionOutcome[] => {
      // Hasil untuk laporan dihitung dari state yang sama dengan yang dilihat pengguna.
      const out = targets.map((t) => {
        const r = distributeEven(current.get(t.id) ?? EMPTY_CELLS, t.weeks);
        return { id: t.id, ok: r.ok, reason: r.ok ? undefined : r.reason };
      });
      apply((s) => {
        let next = s;
        for (const t of targets) {
          const r = distributeEven(next.get(t.id) ?? EMPTY_CELLS, t.weeks);
          if (r.ok) next = withCells(next, t.id, r.cells);
        }
        return next;
      });
      return out;
    },
    [apply, current],
  );

  /** Tempel matriks dari Excel; dihitung oleh pemanggil, diterapkan sebagai satu langkah. */
  const applyCells = useCallback(
    (
      writes: { id: string; week: number; text: string }[],
      mode: ScheduleMode,
    ) =>
      apply((s) => {
        let next = s;
        for (const wr of writes) {
          const cells = next.get(wr.id) ?? EMPTY_CELLS;
          const cell = commitText(cells, wr.week, wr.text, mode, basis, wr.id);
          if (!sameCell(cells.get(wr.week), cell))
            next = setCell(next, wr.id, wr.week, cell);
        }
        return next;
      }),
    [apply, basis],
  );

  const removeRows = useCallback(
    (ids: string[]) =>
      apply((s) => {
        let next = s;
        for (const id of ids) next = withCells(next, id, EMPTY_CELLS);
        return next;
      }),
    [apply],
  );

  const removeWeeksOutside = useCallback(
    (weekCount: number) =>
      apply((s) => {
        let next = s;
        for (const [id, cells] of s)
          for (const w of cells.keys())
            if (w < 1 || w > weekCount) next = setCell(next, id, w, null);
        return next;
      }),
    [apply],
  );

  const undo = useCallback(
    () =>
      set((h) =>
        h.past.length
          ? {
              schedule: h.past.at(-1)!,
              past: h.past.slice(0, -1),
              future: [h.schedule, ...h.future],
            }
          : h,
      ),
    [set],
  );
  const redo = useCallback(
    () =>
      set((h) =>
        h.future.length
          ? {
              schedule: h.future[0]!,
              past: [...h.past, h.schedule],
              future: h.future.slice(1),
            }
          : h,
      ),
    [set],
  );

  /** Batalkan: kembali ke data tersimpan dan buang riwayat. */
  const reset = useCallback(
    (to: Schedule) => {
      pending.delete(stateKey);
      setState({ schedule: to, past: [], future: [] });
    },
    [stateKey],
  );
  /** Setelah tersimpan: data tetap, perubahan tidak lagi tertunda. */
  const markSaved = useCallback(() => pending.delete(stateKey), [stateKey]);

  const savedKey = useMemo(() => scheduleKey(saved), [saved]);
  const currentKey = useMemo(
    () => scheduleKey(state.schedule),
    [state.schedule],
  );

  return {
    schedule: state.schedule,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    dirty: savedKey !== currentKey,
    commit,
    clear,
    fill,
    distribute,
    applyCells,
    removeRows,
    removeWeeksOutside,
    undo,
    redo,
    reset,
    markSaved,
  };
}
