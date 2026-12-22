"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatMoney } from "@/features/rab/components/rab-grid";
import { cn } from "@/lib/utils";
import {
  formatPctVisible,
  type SyncChange,
  type SyncKind,
  type SyncReport,
} from "../engine";

export const SYNC_KIND_LABEL: Record<SyncKind, string> = {
  nilai: "Nilai berubah",
  bobot: "Bobot ikut berubah",
  baru: "Pekerjaan baru",
  dihapus: "Dihapus dari RAB",
  lain: "Tanpa dampak bobot",
};

const KIND_TONE: Record<SyncKind, string> = {
  nilai: "bg-warning-soft text-warning",
  bobot: "bg-[#e3eef9] text-primary",
  baru: "bg-success-soft text-success",
  dihapus: "bg-danger-soft text-danger",
  lain: "bg-surface-subtle text-muted-foreground",
};

/** Dampak perubahan RAB terhadap jadwal, dalam bahasa pengguna. */
export function syncImpact(c: SyncChange): string {
  switch (c.kind) {
    case "nilai":
      return c.scheduled
        ? "Proporsi jadwal dipertahankan; kontribusi dihitung ulang dengan nilai terbaru."
        : "Belum dijadwalkan; bobot terbaru berlaku saat dijadwalkan.";
    case "bobot":
      return c.scheduled
        ? "Nilai pekerjaan tetap, tetapi total RAB berubah: kontribusi mengikuti bobot baru."
        : "Belum dijadwalkan; bobot terbaru berlaku saat dijadwalkan.";
    case "baru":
      return "Ditambahkan sesuai struktur RAB dengan status belum dijadwalkan.";
    case "dihapus":
      return c.scheduled
        ? "Kontribusi tidak dihitung lagi. Jadwal lama tetap disimpan untuk ditinjau sampai dibuang."
        : "Tidak ada jadwal yang terdampak.";
    case "lain":
      return "Kode atau uraian berubah; bobot dan jadwal tetap.";
  }
}

const money = (v: bigint | null | undefined) =>
  v == null ? "\u2014" : `Rp${formatMoney(v)}`;
const weight = (v: bigint | null | undefined) =>
  v == null ? "\u2014" : `${formatPctVisible(v)}%`;

export function SyncChangesDialog({
  open,
  onOpenChange,
  report,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  report: SyncReport;
}) {
  const counts = (Object.keys(SYNC_KIND_LABEL) as SyncKind[])
    .map((k) => [k, report.changes.filter((c) => c.kind === k).length] as const)
    .filter(([, n]) => n > 0);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92dvh] flex-col gap-3 sm:max-w-3xl">
        <DialogTitle>Perubahan RAB terhadap jadwal</DialogTitle>
        <DialogDescription>
          Dibandingkan dengan RAB saat jadwal terakhir disimpan. Pajak, nilai
          kontrak resmi dan selisih rekonsiliasi tidak memengaruhi bobot dan
          tidak dicantumkan.
        </DialogDescription>
        <ul
          className="flex flex-wrap gap-2 text-[12px]"
          aria-label="Jenis perubahan"
        >
          {counts.map(([k, n]) => (
            <li
              key={k}
              className={cn(
                "rounded-full px-2.5 py-1 font-medium",
                KIND_TONE[k],
              )}
            >
              {SYNC_KIND_LABEL[k]}: {n}
            </li>
          ))}
        </ul>
        <ul
          className="flex min-h-0 flex-1 flex-col divide-y overflow-y-auto rounded-md border text-sm"
          aria-label="Daftar perubahan RAB"
        >
          {report.changes.map((c) => (
            <li
              key={`${c.kind}:${c.id}`}
              className="px-3 py-2"
              data-change={c.kind}
            >
              <div className="flex flex-wrap items-start gap-x-2 gap-y-1">
                <span className="min-w-0 flex-1">
                  <span className="font-semibold">
                    {c.code || "(kode lama)"}
                  </span>{" "}
                  {c.desc || "(uraian tidak tersedia)"}
                </span>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2 py-0.5 text-[12px] font-medium",
                    KIND_TONE[c.kind],
                  )}
                >
                  {SYNC_KIND_LABEL[c.kind]}
                </span>
              </div>
              <dl className="tabular mt-1 grid gap-x-4 text-[13px] sm:grid-cols-2">
                <div className="flex gap-1">
                  <dt className="text-muted-foreground">Nilai:</dt>
                  <dd>
                    {money(c.before?.value)} → {money(c.after?.value)}
                  </dd>
                </div>
                <div className="flex gap-1">
                  <dt className="text-muted-foreground">Bobot:</dt>
                  <dd>
                    {weight(c.before?.weight)} → {weight(c.after?.weight)}
                  </dd>
                </div>
              </dl>
              <p className="mt-0.5 text-[12px] text-muted-foreground">
                {syncImpact(c)}
              </p>
            </li>
          ))}
          {report.changes.length === 0 ? (
            <li className="px-3 py-2 text-muted-foreground">
              Tidak ada perubahan RAB sejak jadwal terakhir disimpan.
            </li>
          ) : null}
        </ul>
        <DialogFooter>
          <Button size="lg" onClick={() => onOpenChange(false)}>
            Tutup
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
