"use client";
import { CircleAlert, CircleCheck, CircleX } from "lucide-react";
import { useMemo } from "react";
import { formatWeight } from "@/features/rab/components/rab-grid";
import {
  buildCalendar,
  formatWeekRangeLong,
  weekOfDate,
} from "@/features/schedule/calendar";
import {
  deserializeSchedule,
  formatPct,
  scheduleBasis,
  summarize,
} from "@/features/schedule/engine";
import { cn } from "@/lib/utils";
import { calendarOf, scheduleEntriesOf } from "../derive";
import {
  type ActivationCheck,
  type ChangeEvaluation,
  dayBefore,
  formatPercent,
  formatPoints,
} from "../engine";
import {
  DASH,
  durationDelta,
  formatDate,
  rupiah,
  rupiahTotal,
  signedRupiah,
  volumeText,
} from "../format";
import { useChangeSource } from "../source";
import type { ContractChange } from "../types";

function useTargets(change: ContractChange, ev: ChangeEvaluation) {
  return useMemo(() => {
    const baseCal = buildCalendar({
      start: change.base.start,
      durationDays: change.base.durationDays,
    });
    const newCal = buildCalendar(calendarOf(change, ev));
    if (!baseCal.ok || !newCal.ok) return null;
    const week = change.effectiveDate
      ? weekOfDate(baseCal.calendar, change.effectiveDate)
      : null;
    const contract = { ...change.base.contract, status: "aktif" as const };
    const oldSum = summarize(
      scheduleBasis(change.base.rows, {
        ...contract,
        version: change.base.label,
      }),
      deserializeSchedule(change.base.schedule),
      baseCal.calendar.weeks.length,
    );
    const ids = new Set(ev.finalRows.map((r) => r.id));
    const newSchedule = new Map(
      [...deserializeSchedule(scheduleEntriesOf(change))].filter(([id]) =>
        ids.has(id),
      ),
    );
    const newSum = summarize(
      scheduleBasis(ev.finalRows, {
        ...contract,
        version: change.versionLabel,
      }),
      newSchedule,
      newCal.calendar.weeks.length,
    );
    const at = (cum: bigint[] | null, w: number) =>
      cum && cum[w - 1] != null ? `${formatPct(cum[w - 1]!, 2, 2)}%` : DASH;
    const weekInfo = week ? baseCal.calendar.weeks[week - 1] : undefined;
    return {
      week,
      weekInfo,
      midWeek: weekInfo != null && weekInfo.start !== change.effectiveDate,
      oldTarget: week ? at(oldSum.cumulative, week) : DASH,
      newTarget: week ? at(newSum.cumulative, week) : DASH,
    };
  }, [change, ev]);
}

export function ComparePanel({
  change,
  ev,
  checks,
}: {
  change: ContractChange;
  ev: ChangeEvaluation;
  checks: ActivationCheck[];
}) {
  const t = useTargets(change, ev);
  const { realization: real, simulated } = useChangeSource();
  const changed = ev.displayRows
    .map((r) => ev.lines.get(r.id))
    .filter((l) => l != null && l.changed);
  return (
    <div className="flex flex-col gap-3">
      <section
        aria-label="Ringkasan perbandingan kontrak"
        className="rounded-lg border bg-card"
      >
        <dl className="grid gap-px overflow-hidden rounded-lg bg-border sm:grid-cols-2 lg:grid-cols-4">
          <Cell label="Kontrak dasar → versi baru">
            {change.base.label} → {change.versionLabel}
          </Cell>
          <Cell label="Tanggal peralihan">
            {formatDate(change.effectiveDate)}
            {t?.week ? (
              <span className="block text-[12px] font-normal text-muted-foreground">
                Mg {t.week}
                {t.weekInfo ? ` (${formatWeekRangeLong(t.weekInfo)})` : ""}
              </span>
            ) : null}
          </Cell>
          <Cell label="Nilai pekerjaan (sebelum pajak)">
            {rupiah(ev.workBase)} → {rupiah(ev.workNew)}
            <span className="block text-[12px] font-normal">
              {signedRupiah(ev.deltaWork)}
            </span>
          </Cell>
          <Cell
            label={`Nilai kontrak (termasuk ${change.base.contract.taxLabel} ${change.base.contract.taxRatePct}%)`}
          >
            {rupiahTotal(ev.totalBase)} → {rupiahTotal(ev.totalNew)}
            <span className="block text-[12px] font-normal">
              {signedRupiah(ev.deltaTotal, 14)} ({formatPoints(ev.deltaPct, 2)}
              %)
            </span>
          </Cell>
          <Cell label="Durasi">
            {ev.durationBase} → {ev.durationNew ?? DASH} hari
            <span className="block text-[12px] font-normal">
              {durationDelta(ev.durationBase, ev.durationNew)}
            </span>
          </Cell>
          <Cell label="Pekerjaan terdampak">{ev.affected}</Cell>
          <Cell
            label={`Progres fisik resmi${real.closedThrough ? ` s.d. ${formatDate(real.closedThrough)}` : ""}`}
          >
            {real.closedThrough ? (
              <>
                {formatPercent(ev.progressBase)}% →{" "}
                {formatPercent(ev.progressNew)}%
                <span className="block text-[12px] font-normal text-muted-foreground">
                  dasar lama → dasar baru; laporan lama tetap
                </span>
              </>
            ) : (
              "Belum ada progres resmi"
            )}
          </Cell>
          <Cell
            label={
              t?.week ? `Target kumulatif s.d. Mg ${t.week}` : "Target jadwal"
            }
          >
            {t ? `${t.oldTarget} → ${t.newTarget}` : DASH}
          </Cell>
        </dl>
      </section>

      {t?.weekInfo ? (
        <p className="rounded-md border bg-surface-subtle px-3 py-2 text-[13px]">
          {t.midWeek ? (
            <>
              <strong className="font-semibold">
                Peralihan di tengah minggu (usulan K4).
              </strong>{" "}
              Hasil ukur Mg {t.week} dipisah: {formatDate(t.weekInfo.start)} –{" "}
              {formatDate(dayBefore(change.effectiveDate))} memakai dasar{" "}
              {change.base.label}; {formatDate(change.effectiveDate)} –{" "}
              {formatDate(t.weekInfo.end)} memakai dasar {change.versionLabel}.
              Ringkasan akhir dipetakan ke kontrak penutup. Menunggu keputusan
              K4.
            </>
          ) : (
            <>
              Peralihan pada awal Mg {t.week}: hasil ukur sebelum{" "}
              {formatDate(change.effectiveDate)} memakai dasar{" "}
              {change.base.label}, sesudahnya memakai {change.versionLabel}.
            </>
          )}
        </p>
      ) : null}

      {ev.conflicts.length ? (
        <section
          aria-label="Konflik realisasi"
          className="rounded-lg border border-danger/40 bg-danger-soft px-3 py-2 text-[13px] text-danger"
        >
          <p className="flex items-center gap-1.5 font-semibold">
            <CircleAlert aria-hidden className="size-4" />
            {ev.conflicts.length} konflik realisasi • aktivasi ditahan
          </p>
          <ul className="mt-1 list-disc pl-5">
            {ev.conflicts.map((l) => (
              <li key={l.id}>
                <strong>{ev.paths.get(l.id)}</strong> {l.row.description}:{" "}
                {l.conflict?.message}.
              </li>
            ))}
          </ul>
          <p className="mt-1 text-foreground">
            Realisasi tidak dikurangi otomatis dan riwayat tidak dihapus.
            Penyelesaian memerlukan keputusan terdokumentasi (usulan K4).
          </p>
        </section>
      ) : null}

      <section
        aria-label="Pekerjaan yang berubah"
        className="relative overflow-x-auto rounded-lg border bg-card"
      >
        <table className="w-full min-w-[760px] text-[13px]">
          <thead className="bg-[#eef2f6] text-left text-[12px] font-semibold text-muted-foreground uppercase">
            <tr>
              <th className="px-2 py-2">Kode</th>
              <th className="px-2 py-2">Uraian pekerjaan</th>
              <th className="px-2 py-2 text-right">Volume awal → akhir</th>
              <th className="px-2 py-2 text-right">Selisih nilai</th>
              <th className="px-2 py-2 text-right">Bobot awal → baru</th>
              <th className="px-2 py-2 text-right">
                Progres resmi lama → baru
              </th>
            </tr>
          </thead>
          <tbody>
            {changed.length === 0 ? (
              <tr>
                <td
                  colSpan={6}
                  className="px-2 py-4 text-center text-muted-foreground"
                >
                  {change.kind === "jadwal"
                    ? "Revisi jadwal: harga dan volume tetap. Perubahan ada pada target jadwal."
                    : "Belum ada pekerjaan yang berubah."}
                </td>
              </tr>
            ) : (
              changed.map((l) =>
                l ? (
                  <tr key={l.id} className="border-t">
                    <td className="px-2 py-1.5 whitespace-nowrap">
                      {ev.paths.get(l.id)}
                    </td>
                    <td className="px-2 py-1.5">
                      {l.row.description}
                      {l.isNew ? " (baru)" : l.removed ? " (dihapus)" : ""}
                    </td>
                    <td className="tabular px-2 py-1.5 text-right whitespace-nowrap">
                      {volumeText(l.volBase)} → {volumeText(l.volFinal)}{" "}
                      {l.row.unit}
                    </td>
                    <td className="tabular px-2 py-1.5 text-right whitespace-nowrap">
                      {l.delta == null ? DASH : signedRupiah(l.delta)}
                    </td>
                    <td className="tabular px-2 py-1.5 text-right whitespace-nowrap">
                      {formatWeight(l.weightBase)} → {formatWeight(l.weightNew)}
                      <span className="block text-[12px] text-muted-foreground">
                        {formatPoints(l.weightDelta)} poin
                      </span>
                    </td>
                    <td className="tabular px-2 py-1.5 text-right whitespace-nowrap">
                      {l.isNew ? DASH : `${formatPercent(l.progressBase)}%`} →{" "}
                      {l.removed ? DASH : `${formatPercent(l.progressNew)}%`}
                    </td>
                  </tr>
                ) : null,
              )
            )}
          </tbody>
        </table>
      </section>

      <section
        aria-label="Syarat aktivasi"
        className="rounded-lg border bg-card px-3 py-2"
      >
        <h3 className="text-sm font-semibold">
          Syarat aktivasi{simulated ? " (simulasi)" : ""}
        </h3>
        <ul className="mt-1 flex flex-col gap-1 text-[13px]">
          {checks.map((c) => (
            <li
              key={c.id}
              data-check={c.id}
              data-ok={c.ok}
              className="flex gap-2"
            >
              {c.ok ? (
                <CircleCheck
                  aria-hidden
                  className="mt-0.5 size-4 shrink-0 text-success"
                />
              ) : (
                <CircleX
                  aria-hidden
                  className="mt-0.5 size-4 shrink-0 text-danger"
                />
              )}
              <span>
                <span className="sr-only">
                  {c.ok ? "Terpenuhi: " : "Belum terpenuhi: "}
                </span>
                <span className={cn(!c.ok && "font-medium")}>{c.label}</span>
                {c.detail ? (
                  <span className="block text-muted-foreground">
                    {c.detail}
                  </span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[12px] text-muted-foreground">
          Kewenangan aktivator dan aturan berlaku surut mengikuti keputusan K4
          (masih usulan).
          {simulated ? " Aktivasi pada prototipe hanya simulasi lokal." : ""}
        </p>
      </section>
    </div>
  );
}

function Cell({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0 bg-card px-3 py-2">
      <dt className="text-[12px] text-muted-foreground">{label}</dt>
      <dd className="tabular text-sm font-semibold break-words">{children}</dd>
    </div>
  );
}
