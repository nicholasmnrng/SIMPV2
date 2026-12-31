import { Clock3 } from "lucide-react";
import type * as React from "react";
import { DeviationIndicator } from "@/components/ui/deviation-indicator";
import { ProgressMeter } from "@/components/ui/progress-meter";
import type { DashboardModel } from "@/features/dashboard/build-dashboard";
import {
  formatDateLong,
  formatDateShortYear,
  formatPercent,
  pendingWeeksLabel,
} from "@/lib/format";
import type { QueueEntry } from "@/features/projects/types";
import { cn } from "@/lib/utils";

/**
 * Setiap blok memakai subgrid enam baris (label, nilai, keterangan, batang,
 * target/deviasi, catatan) agar angka, tanggal, batang dan deviasi sejajar.
 */
function Block({
  label,
  value,
  unit,
  meta,
  bar,
  footer,
  note,
  className,
}: {
  label: string;
  value: React.ReactNode;
  unit?: string;
  meta: React.ReactNode;
  bar?: React.ReactNode;
  footer?: React.ReactNode;
  note?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "row-span-6 grid min-w-0 grid-rows-subgrid gap-y-1 border-border px-4 pt-3 pb-2.5",
        className,
      )}
    >
      <p className="text-[13px] leading-5 font-medium text-muted-foreground">
        {label}
      </p>
      <p className="flex items-baseline gap-1.5">
        <span className="tabular text-[28px] leading-9 font-semibold tracking-[-0.02em]">
          {value}
        </span>
        {unit ? (
          <span className="text-sm text-muted-foreground">{unit}</span>
        ) : null}
      </p>
      <p className="text-[13px] leading-5 text-muted-foreground">{meta}</p>
      <div className="flex items-center py-1">{bar}</div>
      <div className="flex min-h-7 flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
        {footer}
      </div>
      <div className="text-[13px] leading-5">{note}</div>
    </div>
  );
}

function Target({ value }: { value: number | null }) {
  if (value === null) return null;
  return (
    <span className="text-muted-foreground">
      Target{" "}
      <span className="tabular font-medium text-foreground">
        {formatPercent(value)}
      </span>
    </span>
  );
}

const meterLabel = (
  label: string,
  s: { progress: number; target: number | null },
) =>
  `${label} ${formatPercent(s.progress)}${s.target === null ? "" : ` terhadap target ${formatPercent(s.target)}`}`;

/**
 * audience "owner": hanya progres resmi dan sisa waktu. Progres sementara dan
 * antrean pemeriksaan adalah data internal (PRD 03, UX-03).
 */
export function ProgressSummary({
  model,
  queue,
  audience = "team-leader",
}: {
  model: DashboardModel;
  queue: readonly QueueEntry[];
  audience?: "team-leader" | "owner";
}) {
  const owner = audience === "owner";
  const { official, temporary, remaining, officialLag, thresholds } = model;
  const daily = queue.filter((q) => q.kind === "harian").length;
  const weekly = queue.length - daily;

  const lagNote = officialLag ? (
    <span className="flex items-start gap-1.5 text-warning">
      <Clock3 aria-hidden className="mt-0.5 size-3.5 shrink-0" />
      <span>
        {officialLag.pending.length > 0
          ? `${pendingWeeksLabel(officialLag.pending)} belum disahkan`
          : `Tertinggal ${officialLag.weeksBehind} minggu dari jadwal pengesahan`}
      </span>
    </span>
  ) : null;

  return (
    <section
      aria-label="Ringkasan progres"
      className={cn(
        "grid grid-cols-2 rounded-lg border bg-card",
        owner
          ? "sm:grid-cols-[1.4fr_1fr]"
          : "lg:grid-cols-[1.2fr_1.2fr_1fr_0.8fr]",
      )}
    >
      {official ? (
        <Block
          label="Progres resmi"
          value={formatPercent(official.progress)}
          meta={`per ${formatDateLong(official.date)} • Minggu ${official.week}`}
          bar={
            <ProgressMeter
              value={official.progress}
              target={official.target ?? undefined}
              label={meterLabel("Progres resmi", official)}
            />
          }
          footer={
            <>
              <Target value={official.target} />
              {official.deviation === null ? null : (
                <DeviationIndicator
                  value={official.deviation}
                  thresholds={thresholds}
                />
              )}
            </>
          }
          note={lagNote}
          className={cn(
            "col-span-2 border-b sm:col-span-1 sm:border-r lg:border-b-0",
            owner && "sm:border-b-0",
          )}
        />
      ) : (
        <Block
          label="Progres resmi"
          value={<span className="text-lg tracking-normal">Belum ada</span>}
          meta="Hasil ukur mingguan pertama belum disahkan"
          note={lagNote}
          className={cn(
            "col-span-2 border-b sm:col-span-1 sm:border-r lg:border-b-0",
            owner && "sm:border-b-0",
          )}
        />
      )}

      {owner ? null : !temporary ? (
        <Block
          label="Progres sementara"
          value={<span className="text-lg tracking-normal">Belum ada</span>}
          meta="Belum ada volume harian yang disetujui"
          className="col-span-2 border-b sm:col-span-1 lg:border-r lg:border-b-0"
        />
      ) : (
        <Block
          label="Progres sementara"
          value={formatPercent(temporary.progress)}
          meta={`s.d. ${formatDateLong(temporary.date)} • harian disetujui`}
          bar={
            <ProgressMeter
              value={temporary.progress}
              target={temporary.target ?? undefined}
              tone="muted"
              label={meterLabel("Progres sementara", temporary)}
            />
          }
          footer={
            <>
              {temporary.target === null ? (
                <span className="text-muted-foreground">
                  Target dibandingkan saat minggu disahkan
                </span>
              ) : (
                <Target value={temporary.target} />
              )}
              {temporary.deviation === null ? null : (
                <DeviationIndicator
                  value={temporary.deviation}
                  thresholds={thresholds}
                />
              )}
            </>
          }
          className="col-span-2 border-b sm:col-span-1 lg:border-r lg:border-b-0"
        />
      )}

      <Block
        label="Sisa waktu pelaksanaan"
        value={remaining.days}
        unit="hari"
        meta={`Selesai ${formatDateShortYear(model.endDate)}`}
        bar={
          <ProgressMeter
            value={remaining.elapsedPct}
            tone="primary"
            label={`Waktu terpakai ${formatPercent(remaining.elapsedPct)}`}
          />
        }
        footer={
          <span className="text-muted-foreground">
            Hari ke-
            <span className="tabular font-medium text-foreground">
              {remaining.elapsedDays}
            </span>{" "}
            dari <span className="tabular">{remaining.totalDays}</span>
          </span>
        }
        className={owner ? "col-span-2 sm:col-span-1" : "border-r"}
      />

      {owner ? null : (
        <Block
          label="Perlu diperiksa"
          value={queue.length}
          unit="laporan"
          meta={
            queue.length > 0
              ? [
                  daily ? `${daily} harian` : "",
                  weekly ? `${weekly} mingguan` : "",
                ]
                  .filter(Boolean)
                  .join(" • ")
              : "Tidak ada yang menunggu"
          }
          footer={
            queue.length > 0 ? (
              <a
                href="#antrean"
                className="font-medium text-primary underline underline-offset-4 hover:text-brand pointer-coarse:py-3.5"
              >
                Lihat antrean
              </a>
            ) : null
          }
        />
      )}
    </section>
  );
}
