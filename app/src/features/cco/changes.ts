import "server-only";
import { todayInZone } from "@/features/identity/membership";
import {
  loadOfficialBasis,
  loadSummary,
} from "@/features/measurement/measurement";
import { addVolumes } from "@/features/measurement/progress";
import {
  type ContractData,
  type ContractState,
  loadContract,
  loadDraftRows,
  loadVersion,
  loadVersions,
} from "@/features/rab/contract";
import { dbNumberToInput, durationDays } from "@/features/rab/contract-input";
import type { VersionInfo } from "@/features/rab/versions";
import { loadPlan, loadPlanTargets } from "@/features/schedule/plan";
import { createSupabaseServerClient } from "@/shared/supabase/server";
import type { OfficialRealization } from "./data";
import { addedFromDb, editsFromDb, targetsFromDb } from "./payload";
import type { ContractChange, VersionBase } from "./types";

type Supabase = NonNullable<
  Awaited<ReturnType<typeof createSupabaseServerClient>>
>;

export const CONTRACT_BUCKET = "dokumen-kontrak";
const FILE_URL_SECONDS = 3600;

export interface ChangeFile {
  id: string;
  kind: "pendukung" | "pengesahan";
  name: string;
  url: string | null;
}

/** Dokumen perubahan dari database beserta versi drafnya. */
export interface DbChange extends ContractChange {
  draftVersion: number;
  files: ChangeFile[];
  activatedBy: string | null;
}

export interface ChangesPage {
  contract: ContractData;
  today: string;
  isTeamLeader: boolean;
  versions: VersionInfo[];
  changes: DbChange[];
  realization: OfficialRealization;
}

export type ChangesState =
  Exclude<ContractState, { kind: "ok" }> | { kind: "ok"; data: ChangesPage };

/** Label versi tampilan; nomor versi membuatnya unik. */
export const versionTitle = (v: { label: string; versionNo: number }) =>
  `${v.label} • v${v.versionNo}`;

/** Isi satu versi kontrak sebagai dasar perbandingan (CC-01). */
async function loadBase(
  supabase: Supabase,
  projectId: string,
  versionId: string,
): Promise<VersionBase | null> {
  const [version, rows, plan] = await Promise.all([
    loadVersion(supabase, projectId, { versionId }),
    loadDraftRows(supabase, versionId),
    loadPlan(supabase, versionId),
  ]);
  const schedule = plan ? await loadPlanTargets(supabase, plan.id) : null;
  if (!version || !rows || !schedule) return null;
  const start = version.start_date ?? "";
  return {
    label: versionTitle({
      label: version.label,
      versionNo: version.version_no,
    }),
    effectiveDate: version.effective_date ?? start,
    rows,
    contract: {
      number: version.document_number ?? "",
      taxLabel: version.tax_label,
      taxRatePct: dbNumberToInput(version.tax_rate),
      officialValue: dbNumberToInput(version.official_value) || null,
    },
    start,
    durationDays: durationDays(start, version.end_date ?? "") ?? 0,
    schedule,
  };
}

async function loadRealization(
  supabase: Supabase,
  contract: ContractData,
): Promise<OfficialRealization | null> {
  const projectId = contract.project.id;
  const [versions, summary, periods] = await Promise.all([
    loadVersions(supabase, projectId),
    loadSummary(supabase, projectId),
    supabase
      .from("measurement_periods")
      .select("week_no, period_end")
      .eq("project_id", projectId)
      .not("active_approval_id", "is", null)
      .order("week_no", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (periods.error)
    console.error("contract.changes.period", periods.error.code);
  if (!versions || !summary || periods.error) return null;
  const approved = [...summary.weeks.values()].filter((w) => w.approvedAt);
  const volumes = approved.reduce(
    (sum, w) => addVolumes(sum, w.volumes),
    new Map<string, bigint>(),
  );
  return {
    closedWeek: periods.data?.week_no ?? 0,
    closedThrough: periods.data?.period_end ?? null,
    volumes,
    weeks: new Map(approved.map((w) => [w.week, w.volumes])),
    recorded: addVolumes(volumes, summary.dailyAfter),
    basis: await loadOfficialBasis(
      supabase,
      contract,
      summary,
      versions,
      versionTitle,
    ),
  };
}

const KIND_NAME = {
  addendum: "Addendum",
  jadwal: "Revisi jadwal",
} as const;

export async function loadChanges(code: string): Promise<ChangesState> {
  const state = await loadContract(code);
  if (state.kind !== "ok") return state;
  const contract = state.data;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { kind: "unconfigured" };
  const projectId = contract.project.id;
  const [rows, files, versions, leader, realization] = await Promise.all([
    supabase
      .from("contract_changes")
      .select(
        "id, kind, status, seq, draft_version, number, doc_date, effective_date, reason, duration_days, official_value::text, edits, added, targets, base_version_id, source_id, activated_at, activated_name, created_at, updated_at",
      )
      .eq("project_id", projectId)
      .order("created_at"),
    supabase
      .from("contract_change_files")
      .select("id, change_id, kind, path, name")
      .eq("project_id", projectId)
      .order("created_at"),
    loadVersions(supabase, projectId),
    supabase.rpc("has_project_role", {
      p_project: projectId,
      p_roles: ["team_leader"],
    }),
    loadRealization(supabase, contract),
  ]);
  if (rows.error || files.error || leader.error) {
    console.error(
      "contract.changes.load",
      rows.error?.code,
      files.error?.code,
      leader.error?.code,
    );
    return { kind: "unavailable" };
  }
  if (!versions || !realization) return { kind: "unavailable" };

  // Satu salinan per versi dasar, dipakai bersama semua dokumennya.
  const bases = new Map(
    await Promise.all(
      [...new Set(rows.data.map((r) => r.base_version_id))].map(
        async (id) => [id, await loadBase(supabase, projectId, id)] as const,
      ),
    ),
  );
  const signed = files.data.length
    ? await supabase.storage.from(CONTRACT_BUCKET).createSignedUrls(
        files.data.map((f) => f.path),
        FILE_URL_SECONDS,
      )
    : null;
  if (signed?.error) console.error("contract.changes.url", signed.error.name);
  const urls = new Map(signed?.data?.map((u) => [u.path, u.signedUrl]));

  const nextNo = Math.max(0, ...versions.map((v) => v.versionNo)) + 1;
  const changes: DbChange[] = [];
  for (const r of rows.data) {
    const base = bases.get(r.base_version_id);
    if (!base) return { kind: "unavailable" };
    const kind = r.kind === "cco" || r.kind === "jadwal" ? r.kind : "addendum";
    const name =
      kind === "cco"
        ? `Usulan CCO-${String(r.seq).padStart(2, "0")}`
        : `${KIND_NAME[kind]} ${r.seq}`;
    const active = versions.find((v) => v.changeId === r.id);
    const own = files.data
      .filter((f) => f.change_id === r.id)
      .map((f): ChangeFile => ({
        id: f.id,
        kind: f.kind === "pengesahan" ? "pengesahan" : "pendukung",
        name: f.name,
        url: urls.get(f.path) ?? null,
      }));
    const names = (k: ChangeFile["kind"]) =>
      own
        .filter((f) => f.kind === k)
        .map((f) => f.name)
        .join(", ");
    const targets = targetsFromDb(r.targets);
    changes.push({
      id: r.id,
      slug: `db:${contract.project.code}`,
      kind,
      number: r.number,
      docDate: r.doc_date ?? "",
      effectiveDate: r.effective_date ?? "",
      reason: r.reason,
      supportDoc: names("pendukung"),
      approvalDoc: names("pengesahan"),
      durationDays: r.duration_days === null ? "" : String(r.duration_days),
      officialValue: dbNumberToInput(r.official_value),
      base,
      edits: editsFromDb(r.edits),
      added: addedFromDb(r.added),
      status:
        r.status === "usulan" || r.status === "disahkan" ? r.status : "draf",
      activatedAt: r.activated_at,
      versionLabel: active
        ? versionTitle(active)
        : kind === "cco"
          ? name
          : `${name} • v${nextNo}`,
      sourceId: r.source_id,
      ...(targets ? { scheduleSeed: targets } : {}),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      draftVersion: r.draft_version,
      files: own,
      activatedBy: r.activated_name,
    });
  }
  return {
    kind: "ok",
    data: {
      contract,
      today: todayInZone(contract.project.timezone),
      isTeamLeader: leader.data === true && contract.project.status === "aktif",
      versions,
      changes,
      realization,
    },
  };
}
