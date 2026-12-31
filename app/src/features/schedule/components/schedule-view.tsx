import { formatEventTime } from "@/features/team/history";
import {
  Header,
  lockedNote,
  stateNotice,
} from "@/features/rab/components/contract-views";
import { DocumentPanel } from "@/features/documents/components/document-panel";
import { identityActivationIssues } from "@/features/rab/contract-input";
import { loadProjectRealization } from "@/features/measurement/measurement";
import { loadSchedule } from "../plan";
import { DbScheduleWorkspace } from "./db-schedule-workspace";

/**
 * PR-03 + PR-06: Time Schedule versi kontrak dari database dengan editor T01,
 * impor TS dan ringkasan masalah aktivasi. Setelah aktivasi, jadwal awal
 * menjadi acuan tetap dan hanya dapat dibaca.
 */
export async function ScheduleView({ code }: { code: string }) {
  const state = await loadSchedule(code);
  if (state.kind !== "ok") return stateNotice(state.kind);
  const { contract: d, plan, activationIssues } = state.data;
  const realization = await loadProjectRealization(d);
  const frozen = plan.status === "acuan";
  const note = frozen
    ? `${plan.label} sudah menjadi acuan tetap sejak aktivasi. Perubahan melalui revisi jadwal atau CCO & Addendum.`
    : lockedNote(d);
  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      <Header d={d} current="jadwal" />
      {frozen && plan.frozenAt ? (
        <p className="text-[13px] text-muted-foreground" role="note">
          {plan.label} menjadi acuan tetap pada{" "}
          {formatEventTime(plan.frozenAt, d.project.timezone)}.
        </p>
      ) : activationIssues ? (
        <section
          aria-label="Kesiapan aktivasi proyek"
          className="rounded-lg border bg-card px-4 py-2 text-[13px]"
        >
          {activationIssues.length === 0 ? (
            <p className="text-success">
              Kontrak, RAB dan jadwal siap diaktivasi. Saat proyek diaktifkan,
              keduanya disimpan sebagai acuan tetap.
            </p>
          ) : (
            <>
              <p className="font-medium text-warning">Belum siap diaktivasi:</p>
              <ul className="list-disc pl-5">
                {activationIssues.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            </>
          )}
        </section>
      ) : null}
      <DbScheduleWorkspace
        projectId={d.project.id}
        code={d.project.code}
        name={d.project.name}
        canEdit={d.canEdit && !frozen}
        frozen={frozen}
        planLabel={plan.label}
        lockedNote={note}
        versionLabel={`${d.version.label} • v${d.version.versionNo}`}
        startDate={d.identity.startDate}
        endDate={d.identity.endDate}
        planRevision={plan.revision}
        rabChanged={plan.rabChanged}
        savedAt={plan.savedAt}
        today={state.data.today}
        contract={{
          number: d.identity.documentNumber,
          taxLabel: d.version.taxLabel,
          taxRatePct: d.identity.taxRate,
          officialValue: d.identity.officialValue || null,
        }}
        rows={d.rows}
        entries={state.data.entries}
        realization={realization?.weeks ?? null}
        realizationNote={realization?.note ?? null}
        basis={plan.basis}
        blockers={identityActivationIssues(d.identity)}
      />
      {frozen ? (
        <DocumentPanel code={code} kind="jadwal" period="terkini" />
      ) : null}
    </div>
  );
}
