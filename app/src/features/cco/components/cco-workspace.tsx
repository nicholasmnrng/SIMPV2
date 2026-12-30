"use client";
import {
  CalendarClock,
  CircleAlert,
  CircleCheck,
  FileClock,
  FilePen,
  History,
  Lock,
  Plus,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import { computeRab } from "@/features/rab/calc";
import type { RabProject, RabRow } from "@/features/rab/types";
import { buildCalendar } from "@/features/schedule/calendar";
import { useMediaQuery } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";
import {
  changePhase,
  type ChangeEvaluation,
  KIND_LABEL,
  PHASE_LABEL,
  type VersionEntry,
} from "../engine";
import {
  DASH,
  durationDelta,
  formatDate,
  rupiahTotal,
  signedRupiah,
} from "../format";
import { evaluateWith } from "../derive";
import { ChangeSourceProvider, useChangeSource } from "../source";
import { useSimulatedSource } from "../store";
import type { ChangePhase, ContractChange } from "../types";
import { ChangeEditor } from "./change-editor";
import { ChangeForm } from "./change-form";

type View =
  { name: "daftar" } | { name: "baru" } | { name: "perubahan"; id: string };

const PHASE_TONE: Record<ChangePhase, StatusTone> = {
  draf: "info",
  usulan: "neutral",
  disahkan: "warning",
  terjadwal: "info",
  berlaku: "success",
  riwayat: "neutral",
};

const PHASE_ICON = {
  draf: FilePen,
  usulan: FileClock,
  disahkan: FileClock,
  terjadwal: CalendarClock,
  berlaku: CircleCheck,
  riwayat: Lock,
} as const;

export function PhaseBadge({
  change,
  all,
}: {
  change: ContractChange;
  all: readonly ContractChange[];
}) {
  const { today } = useChangeSource();
  const phase = changePhase(change, all, today);
  return (
    <StatusBadge tone={PHASE_TONE[phase]} icon={PHASE_ICON[phase]}>
      {phase === "terjadwal"
        ? `Terjadwal berlaku ${formatDate(change.effectiveDate)}`
        : PHASE_LABEL[phase]}
    </StatusBadge>
  );
}

export function ConflictBadge({ count }: { count: number }) {
  if (!count) return null;
  return (
    <StatusBadge tone="danger" icon={CircleAlert}>
      {count} konflik realisasi
    </StatusBadge>
  );
}

/**
 * Contoh CCO hanya baca (T01). Daftar, isi perubahan, jadwal dan perbandingan
 * dapat dibuka; pembuatan sampai aktivasi hanya pada proyek di database (T09).
 */
export function SimulatedCcoWorkspace({
  project,
  rows,
  onOpenRab,
}: {
  project: RabProject;
  rows: RabRow[];
  onOpenRab: () => void;
}) {
  return (
    <ChangeSourceProvider value={useSimulatedSource(project, rows)}>
      <CcoWorkspace onOpenRab={onOpenRab} />
    </ChangeSourceProvider>
  );
}

/** CCO & Addendum di atas ChangeSource terpasang. */
export function CcoWorkspace({ onOpenRab }: { onOpenRab: () => void }) {
  const { project, actions } = useChangeSource();
  const [view, setView] = useState<View>({ name: "daftar" });
  if (project.contract.status === "draf")
    return (
      <section
        aria-label="CCO & Addendum belum tersedia"
        className="rounded-lg border bg-card px-4 py-6"
      >
        <p className="font-semibold">Perubahan kontrak belum tersedia</p>
        <p className="mt-1 max-w-prose text-sm text-muted-foreground">
          Kontrak proyek ini masih berupa draf. CCO, addendum dan revisi jadwal
          dibuat dari kontrak aktif. Selesaikan RAB dan Time Schedule, lalu
          aktifkan kontrak awal terlebih dahulu.
        </p>
        <Button variant="outline" className="mt-3" onClick={onOpenRab}>
          Buka RAB
        </Button>
      </section>
    );
  if (view.name === "baru" && actions)
    return (
      <ChangeForm
        actions={actions}
        onCancel={() => setView({ name: "daftar" })}
        onCreated={(id) => setView({ name: "perubahan", id })}
      />
    );
  if (view.name === "perubahan")
    return (
      <ChangeEditor
        key={view.id}
        id={view.id}
        onBack={() => setView({ name: "daftar" })}
        onOpen={(id) => setView({ name: "perubahan", id })}
      />
    );
  return (
    <ChangeOverview
      onCreate={() => setView({ name: "baru" })}
      onOpen={(id) => setView({ name: "perubahan", id })}
    />
  );
}

function ChangeOverview({
  onCreate,
  onOpen,
}: {
  onCreate: () => void;
  onOpen: (id: string) => void;
}) {
  const {
    project,
    changes,
    effective: eff,
    realization,
    timeline,
    today,
    simulated,
    actions,
  } = useChangeSource();
  const readOnly = !actions;
  const desktop = useMediaQuery("(min-width: 1024px)");
  const evals = useMemo(
    () => new Map(changes.map((c) => [c.id, evaluateWith(c, realization)])),
    [changes, realization],
  );
  const totals = useMemo(
    () => computeRab(eff.rows, eff.project.contract),
    [eff],
  );
  const cal = useMemo(() => {
    const r = eff.calendar ? buildCalendar(eff.calendar) : null;
    return r?.ok ? r.calendar : null;
  }, [eff.calendar]);
  const applied = changes.filter(
    (c) => c.activatedAt && c.effectiveDate <= today,
  ).length;
  const scheduled = timeline.filter((v) => v.phase === "terjadwal");
  const current = [...timeline].reverse().find((v) => v.phase === "berlaku");
  const value = totals.official ?? totals.total;
  // Terbaru di atas: draf dan dokumen aktif lebih dulu terlihat.
  const sorted = [...changes].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );

  return (
    <>
      <section
        aria-label="Ringkasan kontrak aktif"
        className="rounded-lg border bg-card"
      >
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-border lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,0.7fr)_minmax(0,1.2fr)_minmax(0,0.8fr)]">
          <Stat label="Versi kontrak" className="col-span-2 lg:col-span-1">
            <span
              className="block truncate"
              title={eff.project.contract.version}
            >
              {eff.project.contract.version}
            </span>
          </Stat>
          <Stat
            label="Nilai kontrak"
            title={
              totals.official != null
                ? "Nilai kontrak resmi sesuai dokumen"
                : "Hasil hitung (nilai pekerjaan + pajak); nilai resmi belum ditetapkan"
            }
          >
            {rupiahTotal(value)}
          </Stat>
          <Stat label="Durasi kontrak">
            {cal ? `${cal.durationDays} hari` : DASH}
          </Stat>
          <Stat label="Periode pelaksanaan">
            {cal ? `${formatDate(cal.start)} – ${formatDate(cal.end)}` : DASH}
          </Stat>
          <Stat label="Perubahan berlaku">{applied}</Stat>
        </dl>
      </section>

      {scheduled.map((v) => (
        <p
          key={v.label}
          role="status"
          className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-[#c3d3e2] bg-secondary px-3 py-2 text-[13px]"
        >
          <CalendarClock aria-hidden className="size-4 shrink-0" />
          <span>
            <strong className="font-semibold">{v.label}</strong> terjadwal
            berlaku {formatDate(v.effectiveDate)}. Sampai tanggal itu{" "}
            {current?.label ?? "versi saat ini"} tetap berlaku.
          </span>
        </p>
      ))}

      <section
        aria-label="Daftar perubahan"
        className="flex min-w-0 flex-col rounded-lg border bg-card"
      >
        <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
          <h2 className="text-sm font-semibold">Daftar perubahan</h2>
          <span className="text-[13px] text-muted-foreground">
            {changes.length} dokumen
          </span>
          {readOnly ? (
            <span className="ml-auto text-[13px] text-muted-foreground">
              {simulated ? "Contoh hanya baca" : "Hanya baca"}
            </span>
          ) : (
            <Button className="ml-auto" onClick={onCreate}>
              <Plus aria-hidden /> Buat perubahan
            </Button>
          )}
        </div>
        {changes.length === 0 ? (
          <div className="px-4 py-8 text-center">
            <p className="font-medium">Belum ada perubahan kontrak</p>
            <p className="mx-auto mt-1 max-w-prose text-[13px] text-muted-foreground">
              {eff.project.contract.version} berlaku sejak{" "}
              {formatDate(current?.effectiveDate ?? "")}.
              {readOnly
                ? " Usulan CCO, addendum dan revisi jadwal proyek ini akan tampil di sini."
                : " Buat perubahan untuk mencatat usulan CCO, addendum yang disahkan atau revisi jadwal."}
            </p>
          </div>
        ) : desktop ? (
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[880px] text-[13px]">
              <thead className="bg-[#eef2f6] text-left text-[12px] font-semibold text-muted-foreground uppercase">
                <tr>
                  <th className="px-3 py-2">Nomor perubahan</th>
                  <th className="px-3 py-2">Jenis</th>
                  <th className="px-3 py-2">Tgl dokumen</th>
                  <th className="px-3 py-2">Tgl berlaku</th>
                  <th className="px-3 py-2 text-right">
                    Perubahan nilai
                    <span className="block text-[11px] font-normal normal-case">
                      termasuk pajak
                    </span>
                  </th>
                  <th className="px-3 py-2 text-right">Perubahan durasi</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">
                    <span className="sr-only">Aksi</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((c) => (
                  <ChangeRow
                    key={c.id}
                    change={c}
                    all={changes}
                    ev={evals.get(c.id)}
                    readOnly={readOnly}
                    onOpen={onOpen}
                  />
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <ul aria-label="Daftar perubahan kontrak" className="divide-y">
            {sorted.map((c) => (
              <ChangeCard
                key={c.id}
                change={c}
                all={changes}
                ev={evals.get(c.id)}
                readOnly={readOnly}
                onOpen={onOpen}
              />
            ))}
          </ul>
        )}
      </section>

      <HistorySection
        timeline={timeline}
        changes={changes}
        onOpen={onOpen}
        contractNumber={project.contract.number}
      />
    </>
  );
}

function Stat({
  label,
  children,
  className,
  title,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <div className={cn("min-w-0 bg-card px-3 py-1.5", className)} title={title}>
      <dt className="text-[12px] whitespace-nowrap text-muted-foreground">
        {label}
      </dt>
      <dd className="tabular text-[15px] font-semibold">{children}</dd>
    </div>
  );
}

function actionLabel(c: ContractChange, readOnly: boolean) {
  return !readOnly && c.status === "draf" && !c.activatedAt
    ? "Lanjutkan"
    : "Buka";
}

function ChangeRow({
  change: c,
  all,
  ev,
  readOnly,
  onOpen,
}: {
  change: ContractChange;
  all: readonly ContractChange[];
  ev: ChangeEvaluation | undefined;
  readOnly: boolean;
  onOpen: (id: string) => void;
}) {
  return (
    <tr data-change={c.id} className="border-t align-top">
      <td className="px-3 py-2">
        <span className="font-medium">{c.number || "(nomor belum diisi)"}</span>
        <span className="block text-[12px] text-muted-foreground">
          {c.versionLabel}
        </span>
      </td>
      <td className="px-3 py-2 whitespace-nowrap">{KIND_LABEL[c.kind]}</td>
      <td className="tabular px-3 py-2 whitespace-nowrap">
        {formatDate(c.docDate)}
      </td>
      <td className="tabular px-3 py-2 whitespace-nowrap">
        {formatDate(c.effectiveDate)}
      </td>
      <td className="tabular px-3 py-2 text-right whitespace-nowrap">
        {ev ? signedRupiah(ev.deltaTotal, 14) : DASH}
      </td>
      <td className="tabular px-3 py-2 text-right whitespace-nowrap">
        {ev ? durationDelta(ev.durationBase, ev.durationNew) : DASH}
      </td>
      <td className="px-3 py-2">
        <div className="flex flex-wrap gap-1">
          <PhaseBadge change={c} all={all} />
          <ConflictBadge count={ev?.conflicts.length ?? 0} />
        </div>
      </td>
      <td className="px-3 py-2 text-right">
        <Button
          variant="outline"
          size="sm"
          aria-label={`${actionLabel(c, readOnly)} ${c.number || c.versionLabel}`}
          onClick={() => onOpen(c.id)}
        >
          {actionLabel(c, readOnly)}
        </Button>
      </td>
    </tr>
  );
}

function ChangeCard({
  change: c,
  all,
  ev,
  readOnly,
  onOpen,
}: {
  change: ContractChange;
  all: readonly ContractChange[];
  ev: ChangeEvaluation | undefined;
  readOnly: boolean;
  onOpen: (id: string) => void;
}) {
  return (
    <li data-change={c.id}>
      <button
        type="button"
        onClick={() => onOpen(c.id)}
        aria-label={`${actionLabel(c, readOnly)} ${c.number || c.versionLabel}`}
        className="flex w-full flex-col gap-1 px-3 py-3 text-left hover:bg-muted/50"
      >
        <span className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-medium">
            {c.number || "(nomor belum diisi)"}
          </span>
          <span className="text-[13px] text-muted-foreground">
            {KIND_LABEL[c.kind]}
          </span>
        </span>
        <span className="flex flex-wrap gap-1">
          <PhaseBadge change={c} all={all} />
          <ConflictBadge count={ev?.conflicts.length ?? 0} />
        </span>
        <span className="tabular grid grid-cols-2 gap-x-3 text-[13px] text-muted-foreground">
          <span>Dokumen {formatDate(c.docDate)}</span>
          <span>Berlaku {formatDate(c.effectiveDate)}</span>
          <span className="text-foreground">
            {ev ? signedRupiah(ev.deltaTotal, 14) : DASH}
          </span>
          <span>
            Durasi {ev ? durationDelta(ev.durationBase, ev.durationNew) : DASH}
          </span>
        </span>
      </button>
    </li>
  );
}

const VERSION_TONE: Record<VersionEntry["phase"], StatusTone> = {
  berlaku: "success",
  riwayat: "neutral",
  terjadwal: "info",
};

function HistorySection({
  timeline,
  changes,
  onOpen,
  contractNumber,
}: {
  timeline: VersionEntry[];
  changes: readonly ContractChange[];
  onOpen: (id: string) => void;
  contractNumber: string;
}) {
  return (
    <section
      aria-label="Riwayat kontrak"
      className="flex min-w-0 flex-col rounded-lg border bg-card"
    >
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <History aria-hidden className="size-4 text-muted-foreground" />
        <h2 className="text-sm font-semibold">Riwayat kontrak</h2>
        <span className="text-[13px] text-muted-foreground">
          Versi lama hanya dapat dibaca
        </span>
      </div>
      <ol className="divide-y">
        {[...timeline].reverse().map((v) => {
          const c = v.changeId
            ? changes.find((x) => x.id === v.changeId)
            : undefined;
          return (
            <li
              key={v.label}
              data-version={v.label}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-[13px]"
            >
              <span className="min-w-0 font-medium">{v.label}</span>
              <StatusBadge tone={VERSION_TONE[v.phase]}>
                {v.phase === "berlaku"
                  ? "Berlaku"
                  : v.phase === "terjadwal"
                    ? "Terjadwal"
                    : "Riwayat • hanya baca"}
              </StatusBadge>
              <span className="tabular text-muted-foreground">
                {formatDate(v.effectiveDate)} –{" "}
                {v.until ? formatDate(v.until) : "sekarang"}
              </span>
              <span className="text-muted-foreground">
                {c
                  ? `${KIND_LABEL[c.kind]} ${c.number}`
                  : `Kontrak ${contractNumber}`}
              </span>
              {c ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="ml-auto"
                  aria-label={`Lihat ${v.label}`}
                  onClick={() => onOpen(c.id)}
                >
                  Lihat
                </Button>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
