"use client";

import { GitCompareArrows, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  type Conflict,
  type ReportSnapshot,
  withNilCheck,
} from "@/features/reports/sync";
import type { DailyReport, ReportContext } from "@/features/reports/types";
import { formatTime } from "@/lib/format";
import { useHydrated } from "@/lib/use-hydrated";
import { newUuid } from "../photo-utils";
import { type SyncTarget, useReportSync } from "../use-report-sync";
import { ReportFormView } from "./report-form-view";

/** LH-10: isian pengguna di samping versi terbaru; pengguna yang memilih. */
function ConflictPanel({
  conflict,
  onResolve,
}: {
  conflict: Conflict;
  onResolve: (choice: "terbaru" | "saya") => void;
}) {
  return (
    <section
      role="alert"
      aria-label={`Perbedaan isian ${conflict.title}`}
      className="mb-4 rounded-md border border-warning/50 bg-card p-3 text-sm"
    >
      <p className="flex items-center gap-2 font-semibold">
        <GitCompareArrows aria-hidden className="size-4 text-warning" />
        {conflict.title} juga diubah pengguna lain
      </p>
      <p className="mt-0.5 text-muted-foreground">
        Isian Anda masih ada di layar dan belum menimpa versi terbaru.
      </p>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-left">
          <thead className="text-[13px] text-muted-foreground">
            <tr>
              <th scope="col" className="py-1 pr-3 font-medium">
                Bagian
              </th>
              <th scope="col" className="py-1 pr-3 font-medium">
                Isian Anda
              </th>
              <th scope="col" className="py-1 font-medium">
                Versi terbaru
              </th>
            </tr>
          </thead>
          <tbody>
            {conflict.rows.map((r) => (
              <tr key={r.label} className="border-t align-top">
                <th scope="row" className="py-1.5 pr-3 font-medium">
                  {r.label}
                </th>
                <td className="py-1.5 pr-3 break-words">{r.mine}</td>
                <td className="py-1.5 break-words">{r.latest}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button
          variant="outline"
          className="h-11"
          onClick={() => onResolve("terbaru")}
        >
          Pakai versi terbaru
        </Button>
        <Button className="h-11" onClick={() => onResolve("saya")}>
          Simpan isian saya
        </Button>
      </div>
    </section>
  );
}

interface FormProps {
  initial: ReportSnapshot;
  target: SyncTarget;
  context: ReportContext;
  previous: DailyReport | null;
  isKeeper: boolean;
  backHref: string;
  /** Keterangan revisi atas laporan yang sudah disetujui. */
  revisionNotice?: React.ReactNode;
  footer: React.ReactNode;
}

/**
 * Formulir baru ditampilkan setelah siap menerima isian. Ketikan pada HTML yang
 * belum aktif (HP lambat) akan terlihat di layar tetapi tidak pernah tersimpan.
 */
export function DbReportForm(props: FormProps) {
  return useHydrated() ? (
    <FormBody {...props} />
  ) : (
    <p className="py-10 text-center text-sm text-muted-foreground">
      Memuat laporan…
    </p>
  );
}

function FormBody({
  initial,
  target,
  context,
  previous,
  isKeeper,
  backHref,
  revisionNotice,
  footer,
}: FormProps) {
  const s = useReportSync(initial, target);
  const saveText =
    s.save.kind === "saved"
      ? `Tersimpan pukul ${formatTime(s.save.at)}`
      : s.save.kind === "saving"
        ? "Menyimpan…"
        : s.save.message;
  return (
    <ReportFormView
      report={s.report}
      context={context}
      // Pekerjaan yang disalin dari kemarin menjadi catatan orang yang menyalin.
      previous={
        previous
          ? {
              ...previous,
              activities: previous.activities.map((a) => ({
                ...a,
                author: target.userName,
              })),
            }
          : undefined
      }
      update={s.update}
      handlers={s.handlers}
      newActivityId={newUuid}
      save={{
        text: saveText,
        error: s.save.kind === "error",
        retry: s.retry,
      }}
      onSubmit={s.submit}
      submitting={s.submitting}
      backHref={backHref}
      backLabel="Laporan harian"
      canEditRecap={isKeeper}
      canEditActivity={(a) => isKeeper || s.isMine(a.id)}
      activitiesAlwaysOpen={
        !s.report.condition || s.report.activities.length > 0
      }
      check={withNilCheck}
      notice={
        <>
          {revisionNotice}
          {isKeeper ? null : (
            <p
              role="note"
              className="mb-4 rounded-md border bg-card p-3 text-sm text-muted-foreground"
            >
              Tambahkan pekerjaan, volume dan foto Anda. Cuaca, tenaga kerja dan
              pengiriman laporan diisi PIC ({context.identity.pic}).
            </p>
          )}
          {s.notice ? (
            <p
              role="alert"
              className="mb-4 flex gap-2 rounded-md border border-danger/40 bg-danger-soft p-3 text-sm"
            >
              <TriangleAlert
                aria-hidden
                className="size-5 shrink-0 text-danger"
              />
              {s.notice}
            </p>
          ) : null}
          {s.conflicts.map((c) => (
            <ConflictPanel
              key={c.key}
              conflict={c}
              onResolve={(choice) => s.resolve(c.key, choice)}
            />
          ))}
        </>
      }
      footer={footer}
    />
  );
}
