"use client";

import { TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { type ContractWeek, formatPeriodShort } from "../calendar";
import {
  distributeEven,
  EMPTY_CELLS,
  formatPctVisible,
  fromProp,
  type Schedule,
  type ScheduleBasis,
  type ScheduleMode,
} from "../engine";
import type { Target } from "../use-schedule-editor";

export interface PreviewLine {
  id: string;
  ok: boolean;
  /** Ringkasan utama: alokasi → hasil per minggu. */
  text: string;
  /** Keterangan tambahan: alokasi di luar rentang, residu presisi. */
  notes: string[];
  overwritten: number;
  /** Distribusi ulang (rentang sudah berisi alokasi). */
  redistribute: boolean;
}

export const modeUnit = (mode: ScheduleMode) =>
  mode === "bobot" ? "bobot proyek" : "progres item";

/**
 * Pratinjau distribusi merata per item, dihitung dengan mesin yang sama.
 * Membedakan sisa belum terjadwal (distribusi baru) dari alokasi yang dibagi
 * ulang (rentang sudah terisi), dalam satuan mode aktif.
 */
export function previewDistribution(
  targets: readonly Target[],
  schedule: Schedule,
  basis: ScheduleBasis,
  mode: ScheduleMode,
): PreviewLine[] {
  return targets.map((t) => {
    const r = distributeEven(schedule.get(t.id) ?? EMPTY_CELLS, t.weeks);
    if (!r.ok)
      return {
        id: t.id,
        ok: false,
        text: r.reason,
        notes: [],
        overwritten: 0,
        redistribute: false,
      };
    // Bobot nol: tidak ada kontribusi proyek, tampilkan dalam progres item.
    const value = basis.value.get(t.id);
    const m: ScheduleMode = mode === "bobot" && value === 0n ? "progres" : mode;
    const show = (p: bigint) => {
      const v = fromProp(p, m, basis, t.id);
      return v == null ? "\u2014" : `${formatPctVisible(v)}%`;
    };
    const redistribute = r.refilled > 0n;
    const lead = redistribute
      ? "Alokasi yang dibagi ulang"
      : "Sisa belum terjadwal";
    const approx = r.residue > 0n ? "\u2248 " : "";
    const notes: string[] = [];
    if (m !== mode) notes.push("Bobot nol: ditampilkan dalam progres item.");
    if (r.outside > 0n)
      notes.push(`Alokasi di luar rentang dipertahankan ${show(r.outside)}.`);
    if (r.residue > 0n)
      notes.push(
        "Selisih presisi pembagian ditambahkan ke minggu paling awal; total tetap tepat.",
      );
    return {
      id: t.id,
      ok: true,
      overwritten: r.overwritten,
      redistribute,
      notes,
      text: `${lead} ${show(r.available)} → ${approx}${show(r.per)} × ${r.weekCount} minggu`,
    };
  });
}

/** Ringkasan rentang minggu terpilih untuk header dialog. */
function rangeText(weeks: readonly ContractWeek[], from: number, to: number) {
  const a = weeks[from - 1];
  const b = weeks[to - 1];
  if (!a || !b) return null;
  return {
    label: from === to ? `Minggu ${from}` : `Minggu ${from}–${to}`,
    dates: formatPeriodShort(a.start, b.end),
    count: to - from + 1,
  };
}

export function DistributeDialog({
  open,
  onOpenChange,
  targets,
  pick,
  weeks,
  schedule,
  basis,
  mode,
  labelOf,
  onApply,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** Target dari seleksi sel (cara A). */
  targets: Target[] | null;
  /** Cara B: pilih pekerjaan, minggu mulai dan akhir. */
  pick: {
    items: { id: string; label: string }[];
    defaultId: string | null;
  } | null;
  weeks: ContractWeek[];
  schedule: Schedule;
  basis: ScheduleBasis;
  mode: ScheduleMode;
  labelOf: (id: string) => string;
  onApply: (targets: Target[]) => void;
}) {
  const [itemId, setItemId] = useState<string>("");
  const [from, setFrom] = useState(1);
  const [to, setTo] = useState(1);
  const [lastKey, setLastKey] = useState("");
  // Sinkronkan nilai awal setiap kali dialog dibuka untuk item lain.
  const key = `${open}:${pick?.defaultId ?? ""}`;
  if (key !== lastKey) {
    setLastKey(key);
    if (open && pick) {
      setItemId(pick.defaultId ?? pick.items[0]?.id ?? "");
      setFrom(1);
      setTo(weeks.length);
    }
  }
  const effective: Target[] = targets
    ? targets
    : itemId && from <= to
      ? [
          {
            id: itemId,
            weeks: Array.from({ length: to - from + 1 }, (_, i) => from + i),
          },
        ]
      : [];
  const lines = previewDistribution(effective, schedule, basis, mode);
  const okCount = lines.filter((l) => l.ok).length;
  const failed = lines.filter((l) => !l.ok);
  const overwrite = lines.reduce((s, l) => s + l.overwritten, 0);
  const w0 = effective[0]?.weeks[0];
  const w1 = effective[0]?.weeks.at(-1);
  const range = w0 && w1 ? rangeText(weeks, w0, w1) : null;
  const allOk = okCount === effective.length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92dvh] flex-col gap-3 sm:max-w-xl">
        <DialogTitle>Distribusi merata</DialogTitle>
        <DialogDescription>
          Dibagi rata ke minggu terpilih per pekerjaan. Alokasi di luar rentang
          dipertahankan. Seluruh operasi dapat dibatalkan dengan satu Undo.
        </DialogDescription>
        {pick ? (
          <div className="grid gap-3 sm:grid-cols-[1fr_8rem_8rem]">
            <div className="min-w-0">
              <label
                htmlFor="dist-item"
                className="mb-1 block text-sm font-medium"
              >
                Pekerjaan
              </label>
              <select
                id="dist-item"
                value={itemId}
                onChange={(e) => setItemId(e.currentTarget.value)}
                className="h-10 w-full min-w-0 rounded-md border border-input bg-card px-2 text-base md:text-sm"
              >
                {pick.items.map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.label}
                  </option>
                ))}
              </select>
            </div>
            {(
              [
                ["dist-from", "Minggu mulai", from, setFrom],
                ["dist-to", "Minggu akhir", to, setTo],
              ] as const
            ).map(([id, label, v, setV]) => (
              <div key={id}>
                <label htmlFor={id} className="mb-1 block text-sm font-medium">
                  {label}
                </label>
                <select
                  id={id}
                  value={v}
                  onChange={(e) => setV(Number(e.currentTarget.value))}
                  className="h-10 w-full rounded-md border border-input bg-card px-2 text-base md:text-sm"
                >
                  {weeks.map((w) => (
                    <option key={w.n} value={w.n}>
                      Minggu {w.n}
                    </option>
                  ))}
                </select>
              </div>
            ))}
            {from > to ? (
              <p role="alert" className="text-sm text-danger sm:col-span-3">
                Minggu akhir harus sama atau sesudah minggu mulai.
              </p>
            ) : null}
          </div>
        ) : null}

        <dl
          className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-md bg-surface-subtle px-3 py-2 text-[13px] sm:grid-cols-4"
          aria-label="Ringkasan distribusi"
        >
          <div>
            <dt className="text-muted-foreground">Pekerjaan</dt>
            <dd className="font-medium">{effective.length} dipilih</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Minggu</dt>
            <dd className="font-medium">
              {range ? `${range.label} (${range.count})` : "\u2014"}
            </dd>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <dt className="text-muted-foreground">Tanggal</dt>
            <dd className="font-medium">{range?.dates ?? "\u2014"}</dd>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <dt className="text-muted-foreground">Mode</dt>
            <dd className="font-medium">
              {mode === "bobot" ? "Bobot Proyek (%)" : "Progres Item (%)"}
            </dd>
          </div>
        </dl>

        <ul
          className="flex min-h-0 flex-1 flex-col divide-y overflow-y-auto rounded-md border text-sm"
          aria-label="Pratinjau distribusi"
        >
          {lines.map((l) => (
            <li key={l.id} className="px-3 py-2">
              <span
                className="block truncate font-medium"
                title={labelOf(l.id)}
              >
                {labelOf(l.id)}
              </span>
              <span
                className={cn(
                  "tabular block text-[13px]",
                  l.ok ? "text-foreground" : "font-medium text-danger",
                )}
              >
                {l.ok ? null : (
                  <TriangleAlert
                    aria-hidden
                    className="mr-1 inline size-3.5 align-[-2px]"
                  />
                )}
                {l.ok ? null : "Tidak diproses: "}
                {l.text}
                {l.ok && l.overwritten > 0
                  ? ` • menggantikan ${l.overwritten} sel terisi`
                  : ""}
              </span>
              {l.notes.map((n) => (
                <span
                  key={n}
                  className="block text-[12px] text-muted-foreground"
                >
                  {n}
                </span>
              ))}
            </li>
          ))}
          {lines.length === 0 ? (
            <li className="px-3 py-2 text-muted-foreground">
              Pilih pekerjaan dan minggu.
            </li>
          ) : null}
        </ul>
        {overwrite > 0 ? (
          <p className="rounded-md bg-warning-soft px-3 py-2 text-[13px] text-warning">
            {overwrite} sel yang sudah terisi di dalam rentang akan diganti
            (distribusi ulang, bukan tambahan alokasi).
          </p>
        ) : null}
        {failed.length > 0 && okCount > 0 ? (
          <p
            role="alert"
            className="rounded-md bg-danger-soft px-3 py-2 text-[13px] text-danger"
          >
            {failed.length} pekerjaan tidak dapat diproses dan tidak akan
            diubah. Hanya {okCount} pekerjaan yang didistribusikan.
          </p>
        ) : null}
        <DialogFooter>
          <Button
            variant="outline"
            size="lg"
            onClick={() => onOpenChange(false)}
          >
            Batal
          </Button>
          <Button
            size="lg"
            disabled={okCount === 0}
            onClick={() => {
              onApply(effective.filter((_, i) => lines[i]?.ok));
              onOpenChange(false);
            }}
          >
            {overwrite > 0 ? "Timpa dan distribusikan" : "Distribusikan"}
            {!allOk && okCount > 0
              ? ` (${okCount} dari ${effective.length})`
              : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
