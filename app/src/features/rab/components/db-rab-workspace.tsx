"use client";

import { useMemo, useState } from "react";
import { useHydrated } from "@/features/reports/store";
import { actionFailure } from "@/shared/action-error";
import { saveRabRows } from "../actions";
import type { RabContract, RabProject, RabRow } from "../types";
import { ExcelImportDialog } from "./excel-import-dialog";
import { discardPendingRab, RabEditor } from "./rab-workspace";

export interface DbRabProps {
  projectId: string;
  code: string;
  name: string;
  canEdit: boolean;
  lockedNote: string;
  versionLabel: string;
  rabRevision: number;
  contract: Pick<
    RabContract,
    "number" | "taxLabel" | "taxRatePct" | "officialValue"
  >;
  rows: RabRow[];
}

/**
 * Editor RAB T01 di atas database: simpan dan impor lewat Server Action
 * (satu transaksi, cek revisi). Setelah berhasil server memuat ulang data dan
 * editor dipasang ulang per revisi, sehingga ID pekerjaan mengikuti database.
 */
export function DbRabWorkspace(props: DbRabProps) {
  const hydrated = useHydrated();
  const [flash, setFlash] = useState("");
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

  if (!hydrated)
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Memuat RAB…
      </p>
    );

  return (
    <RabEditor
      key={props.rabRevision}
      project={project}
      saved={props.rows}
      persistence={{
        editable: props.canEdit,
        initialNotice: flash,
        lockedNote: props.lockedNote,
        save: async (rows) => {
          try {
            const res = await saveRabRows({
              projectId: props.projectId,
              expectedRevision: String(props.rabRevision),
              operationId: crypto.randomUUID(),
              rows,
            });
            if (res.status === "ok") {
              const at = new Intl.DateTimeFormat("id-ID", {
                hour: "2-digit",
                minute: "2-digit",
              }).format(new Date());
              setFlash(`Draf RAB tersimpan pukul ${at}.`);
              return { ok: true, message: `Draf RAB tersimpan pukul ${at}.` };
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
        importDialog: ({ open, onOpenChange, dirty }) => (
          <ExcelImportDialog
            open={open}
            onOpenChange={onOpenChange}
            projectId={props.projectId}
            rabRevision={props.rabRevision}
            contract={project.contract}
            currentRows={props.rows.length}
            dirty={dirty}
            onImported={(message) => {
              discardPendingRab(project.slug);
              setFlash(message);
            }}
          />
        ),
      }}
    />
  );
}
