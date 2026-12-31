"use client";

import { FileSpreadsheet } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import type { RabContract, RabProject, RabRow } from "@/features/rab/types";
import { useHydrated } from "@/features/reports/store";
import { actionFailure } from "@/shared/action-error";
import { saveScheduleDraft } from "../actions";
import type { ScheduleEntries } from "../engine";
import { contractCalendarInput, scheduleToTargets } from "../targets";
import { ScheduleImportDialog } from "./schedule-import-dialog";
import { ScheduleWorkspace } from "./schedule-workspace";

export interface DbScheduleProps {
  projectId: string;
  code: string;
  name: string;
  canEdit: boolean;
  /** Jadwal awal sudah menjadi acuan tetap (PR-06). */
  frozen: boolean;
  planLabel: string;
  lockedNote: string;
  versionLabel: string;
  startDate: string;
  endDate: string;
  planRevision: number;
  rabChanged: boolean;
  savedAt: string | null;
  today: string;
  contract: Pick<
    RabContract,
    "number" | "taxLabel" | "taxRatePct" | "officialValue"
  >;
  rows: RabRow[];
  entries: ScheduleEntries;
  /** Realisasi resmi kumulatif per minggu; null = belum ada pengesahan. */
  realization: (number | null)[] | null;
  /** Dasar kontrak realisasi bila berbeda dari progres mingguan (U08). */
  realizationNote: string | null;
  basis: unknown;
  /** Syarat aktivasi di luar jadwal (identitas kontrak PR-01). */
  blockers: string[];
}

/**
 * Time Schedule T01 di atas database: kalender dari versi kontrak, jadwal dari
 * plan_targets, simpan dan impor TS lewat Server Action (satu transaksi, cek
 * revisi). Editor dipasang ulang per revisi jadwal setelah server memuat ulang.
 */
export function DbScheduleWorkspace(props: DbScheduleProps) {
  const hydrated = useHydrated();
  const [flash, setFlash] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const project: RabProject = useMemo(
    () => ({
      slug: `db:${props.code}`,
      code: props.code,
      name: props.name,
      contract: {
        status: props.canEdit ? "draf" : "aktif",
        version: props.versionLabel,
        ...props.contract,
      },
      rows: props.rows,
    }),
    [
      props.code,
      props.name,
      props.canEdit,
      props.versionLabel,
      props.contract,
      props.rows,
    ],
  );
  const calendar = useMemo(
    () => contractCalendarInput(props.startDate, props.endDate),
    [props.startDate, props.endDate],
  );
  const saved = useMemo(
    () => ({
      entries: props.entries,
      basis: props.basis,
      savedAt: props.savedAt,
    }),
    [props.entries, props.basis, props.savedAt],
  );

  if (!hydrated)
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Memuat jadwal…
      </p>
    );
  if (!calendar)
    return (
      <p
        role="alert"
        className="rounded-lg border border-warning/40 bg-warning-soft px-4 py-6 text-sm"
      >
        Tanggal mulai dan selesai kontrak belum diisi. Lengkapi identitas
        kontrak sebelum menyusun jadwal.
      </p>
    );
  if (props.rows.every((r) => r.kind !== "item"))
    return (
      <p
        role="alert"
        className="rounded-lg border border-warning/40 bg-warning-soft px-4 py-6 text-sm"
      >
        RAB belum berisi pekerjaan. Isi atau impor RAB sebelum menyusun jadwal.
      </p>
    );

  return (
    <ScheduleWorkspace
      key={props.planRevision}
      project={project}
      rabRows={props.rows}
      onOpenCco={() => {}}
      persistence={{
        editable: props.canEdit,
        calendar,
        saved,
        rabChanged: props.rabChanged,
        readOnlyLabel: props.frozen
          ? `${props.planLabel} • acuan tetap`
          : "Jadwal • hanya baca",
        readOnlyNote: props.lockedNote,
        blockers: props.blockers,
        referenceDate: props.today,
        realization: props.realization,
        realizationNote: props.realizationNote,
        initialNotice: flash,
        toolbar: props.canEdit ? (
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setImportOpen(true)}
            >
              <FileSpreadsheet aria-hidden />
              Import TS
            </Button>
            <ScheduleImportDialog
              open={importOpen}
              onOpenChange={setImportOpen}
              projectId={props.projectId}
              planRevision={props.planRevision}
              onImported={setFlash}
            />
          </>
        ) : null,
        save: async (schedule, basis) => {
          try {
            const res = await saveScheduleDraft({
              projectId: props.projectId,
              expectedRevision: props.planRevision,
              operationId: crypto.randomUUID(),
              targets: scheduleToTargets(schedule),
              basis,
            });
            if (res.status === "ok") {
              const at = new Intl.DateTimeFormat("id-ID", {
                hour: "2-digit",
                minute: "2-digit",
              }).format(new Date());
              const message = `Draf jadwal tersimpan pukul ${at}.`;
              setFlash(message);
              return { ok: true, message };
            }
            return { ok: false, message: res.message };
          } catch (e) {
            return {
              ok: false,
              message: actionFailure(
                e,
                "Belum tersambung ke server. Isian tetap di tabel; coba lagi.",
              ),
            };
          }
        },
      }}
    />
  );
}
