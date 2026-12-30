import { Header, stateNotice } from "@/features/rab/components/contract-views";
import { loadChanges, versionTitle } from "../changes";
import { versionTimeline } from "../engine";
import { DbCcoWorkspace } from "./db-cco-workspace";

/** CC-01–CC-08: dokumen perubahan, perbandingan versi dan riwayat kontrak. */
export async function CcoView({ code }: { code: string }) {
  const state = await loadChanges(code);
  if (state.kind !== "ok") return stateNotice(state.kind);
  const { contract: d, versions, changes, today } = state.data;
  const first = versions[0];
  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      <Header d={d} current="cco" />
      <DbCcoWorkspace
        projectId={d.project.id}
        code={d.project.code}
        name={d.project.name}
        draft={d.project.status === "draf"}
        canEdit={state.data.isTeamLeader}
        today={today}
        versionLabel={versionTitle(d.version)}
        startDate={d.identity.startDate}
        endDate={d.identity.endDate}
        contract={{
          number: d.identity.documentNumber,
          taxLabel: d.version.taxLabel,
          taxRatePct: d.identity.taxRate,
          officialValue: d.identity.officialValue || null,
        }}
        rows={d.rows}
        changes={changes}
        timeline={
          first
            ? versionTimeline(
                {
                  label: versionTitle(first),
                  effectiveDate: first.effectiveDate,
                },
                changes,
                today,
              )
            : []
        }
        realization={state.data.realization}
      />
    </div>
  );
}
