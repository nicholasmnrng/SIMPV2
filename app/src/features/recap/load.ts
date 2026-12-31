import "server-only";
import {
  loadSummary,
  type WeekRecord,
} from "@/features/measurement/measurement";
import type { VersionBasis } from "@/features/measurement/official";
import { contractMonthOf } from "@/features/measurement/periods";
import {
  loadOfficialBasis,
  loadOfficialProject,
  type OfficialProject,
  type OfficialState,
  type OfficialVersion,
  type Supabase,
} from "@/features/owner/official-data";
import { VOLUME_DP } from "@/features/rab/decimal";
import { plainToScaled } from "@/features/rab/import/cells";
import { buildCalendar, type ContractWeek } from "@/features/schedule/calendar";
import { contractCalendarInput } from "@/features/schedule/targets";
import { field, list, number, text } from "@/shared/json";
import {
  activeUntil,
  type Approval,
  buildRecap,
  type IssuedRecap,
  type MonthScope,
  monthScope,
  type Recap,
  sameSources,
  splitMonth,
  sumParts,
  targetAt,
  type VolumePart,
  volumesByWeek,
  weekSources,
} from "./recap";

/*
 * Data rekap untuk tim internal dan Owner. Semua angka berasal dari fungsi
 * database yang sama dengan dashboard Owner: hanya pengesahan mingguan.
 */

type NotOk = Exclude<OfficialState, { kind: "ok" }>;

export interface RecapIndex {
  official: OfficialProject;
  internal: boolean;
  canIssue: boolean;
  approvals: Approval[];
  issued: IssuedRecap[];
  /** Minggu disahkan yang perlu ditinjau (MG-04); hanya untuk tim internal. */
  flagged: number[];
}

const str = (v: unknown, k: string) => text(field(v, k)) ?? "";

export async function loadRecapIndex(
  code: string,
): Promise<NotOk | { kind: "ok"; data: RecapIndex; supabase: Supabase }> {
  const state = await loadOfficialProject(code);
  if (state.kind !== "ok") return state;
  const { supabase, data: official } = state;
  const { data, error } = await supabase.rpc("get_recap_index", {
    p_project: official.project.id,
  });
  if (error) {
    console.error("recap.index", error.code);
    return { kind: "unavailable" };
  }
  const internal = field(data, "internal") === true;
  const summary = internal
    ? await loadSummary(supabase, official.project.id)
    : null;
  if (internal && !summary) return { kind: "unavailable" };
  const stale = (w: WeekRecord) =>
    w.approvedAt !== null && (w.sourceChanged || w.changedBy !== null);
  return {
    kind: "ok",
    supabase,
    data: {
      official,
      internal,
      canIssue: field(data, "can_issue") === true,
      approvals: list(data, "approvals").map((a) => ({
        id: str(a, "id"),
        week: number(field(a, "week")) ?? 0,
        versionNo: number(field(a, "version_no")) ?? 1,
        approvedAt: str(a, "approved_at"),
        approvedBy: text(field(a, "approved_name")),
        contractVersionId: str(a, "contract_version_id"),
        active: field(a, "active") === true,
      })),
      issued: list(data, "recaps").map((r) => ({
        id: str(r, "id"),
        month: number(field(r, "month")) ?? 0,
        versionNo: number(field(r, "version_no")) ?? 1,
        periodStart: str(r, "period_start"),
        periodEnd: str(r, "period_end"),
        contractVersionId: str(r, "contract_version_id"),
        issuedAt: str(r, "issued_at"),
        issuedBy: text(field(r, "issued_name")),
        reason: text(field(r, "reason")),
        sources: list(r, "sources").flatMap((s) => text(s) ?? []),
      })),
      flagged: [...(summary?.weeks.values() ?? [])]
        .filter(stale)
        .map((w) => w.week)
        .sort((a, b) => a - b),
    },
  };
}

export async function loadParts(
  supabase: Supabase,
  projectId: string,
  approvals: readonly string[],
): Promise<VolumePart[] | null> {
  if (!approvals.length) return [];
  const { data, error } = await supabase.rpc("get_approval_volumes", {
    p_project: projectId,
    p_approvals: [...new Set(approvals)],
  });
  if (error) {
    console.error("recap.volumes", error.code);
    return null;
  }
  return (Array.isArray(data) ? data : []).map((p) => ({
    approval: str(p, "approval"),
    item: str(p, "item"),
    month: number(field(p, "month")) ?? 0,
    volume: plainToScaled(str(p, "volume"), VOLUME_DP) ?? 0n,
  }));
}

/** Minggu kontrak pada satu versi, agar rekap lama tidak mengikuti kontrak baru. */
export function weeksOf(v: OfficialVersion): readonly ContractWeek[] {
  const input = contractCalendarInput(v.startDate, v.endDate);
  const built = input ? buildCalendar(input) : null;
  return built?.ok ? built.calendar.weeks : [];
}

export interface Target {
  target: number | null;
  deviation: number | null;
}

export interface WeekRecapPage {
  index: RecapIndex;
  week: ContractWeek;
  shown: Approval;
  versions: Approval[];
  contract: OfficialVersion;
  recap: Recap;
  target: Target | null;
  /** Minggu sebelumnya yang disahkan ulang sesudah versi aktif ini. */
  outdatedBy: number[];
}

export async function loadWeekRecap(
  code: string,
  weekNo: number,
  versionNo?: number,
): Promise<
  | NotOk
  | { kind: "none"; index: RecapIndex }
  | { kind: "ok"; data: WeekRecapPage }
> {
  const state = await loadRecapIndex(code);
  if (state.kind !== "ok") return state;
  const { data: index, supabase } = state;
  const { project, versions } = index.official;
  const own = index.approvals.filter((a) => a.week === weekNo);
  const shown = own.find((a) =>
    versionNo === undefined ? a.active : a.versionNo === versionNo,
  );
  const contract = versions.find((v) => v.id === shown?.contractVersionId);
  if (!shown || !contract) return { kind: "none", index };
  const weeks = weeksOf(contract);
  const week = weeks[weekNo - 1];
  const sources = weekSources(index.approvals, shown);
  const [parts, basis] = await Promise.all([
    loadParts(
      supabase,
      project.id,
      sources.map((s) => s.id),
    ),
    loadOfficialBasis(supabase, project.id, contract),
  ]);
  if (!parts || !basis || !week) return { kind: "unavailable" };
  const byWeek = volumesByWeek(sources, parts);
  const before = sumParts(parts.filter((p) => p.approval !== shown.id));
  return {
    kind: "ok",
    data: {
      index,
      week,
      shown,
      versions: own.toReversed(),
      contract,
      recap: buildRecap(basis, before, byWeek.get(weekNo) ?? new Map()),
      target: targetAt(basis, weeks, byWeek, week.end),
      outdatedBy: shown.active
        ? index.approvals
            .filter(
              (a) =>
                a.active &&
                a.week < weekNo &&
                !sources.some((s) => s.id === a.id),
            )
            .map((a) => a.week)
        : [],
    },
  };
}

export type MonthStatus =
  "terbit" | "perlu-ditinjau" | "berjalan" | "belum-terbit";

export interface MonthEntry {
  scope: MonthScope<OfficialVersion>;
  issued: IssuedRecap[];
  status: MonthStatus;
}

/** Pengesahan yang akan dipakai bila bulan ini diterbitkan sekarang. */
const currentSources = (
  index: RecapIndex,
  scope: MonthScope<OfficialVersion>,
): Approval[] =>
  activeUntil(index.approvals, weeksOf(scope.version), scope.end);

/** Ada pengesahan atau kontrak yang berubah setelah rekap terakhir terbit. */
function changed(
  index: RecapIndex,
  scope: MonthScope<OfficialVersion>,
  last: IssuedRecap,
): boolean {
  return (
    last.contractVersionId !== scope.version.id ||
    last.periodEnd !== scope.end ||
    !sameSources(
      last.sources,
      currentSources(index, scope).map((a) => a.id),
    )
  );
}

function monthEntry(
  index: RecapIndex,
  scope: MonthScope<OfficialVersion>,
): MonthEntry {
  const issued = index.issued.filter((r) => r.month === scope.no);
  const last = issued.at(-1);
  const weeks = weeksOf(scope.version);
  const flagged = index.flagged.some(
    (n) => (weeks[n - 1]?.start ?? "9999") <= scope.end,
  );
  return {
    scope,
    issued,
    status: last
      ? flagged || changed(index, scope, last)
        ? "perlu-ditinjau"
        : "terbit"
      : scope.end >= index.official.today
        ? "berjalan"
        : "belum-terbit",
  };
}

/** Bulan yang sudah dimulai, terbaru lebih dulu; Owner hanya yang terbit. */
export function monthEntries(index: RecapIndex): MonthEntry[] {
  const { versions, current, today } = index.official;
  const start = versions[0]?.startDate ?? current.startDate;
  if (today < start) return [];
  const until = today < current.endDate ? today : current.endDate;
  return Array.from({ length: contractMonthOf(start, until) }, (_, i) =>
    monthScope(versions, i + 1, today),
  )
    .flatMap((s) => (s ? [monthEntry(index, s)] : []))
    .filter((m) => index.internal || m.issued.length)
    .toReversed();
}

export interface MonthRecapPage {
  index: RecapIndex;
  entry: MonthEntry;
  /** Versi terbit yang dibuka; null = pratinjau dari pengesahan aktif. */
  shown: IssuedRecap | null;
  period: { start: string; end: string };
  contract: OfficialVersion;
  sources: Approval[];
  recap: Recap;
  /** Tanggal tutup angka; null = belum ada minggu yang disahkan. */
  closedOn: string | null;
  /** null = tanggal tutup bukan akhir minggu, target tidak tersedia. */
  target: Target | null;
  /** Progres kumulatif rekap terakhir yang terbit, pembanding pratinjau. */
  previous: number | null;
  /** Yang menahan penerbitan (hanya pratinjau). */
  issues: string[];
}

export async function loadMonthRecap(
  code: string,
  month: number,
  version?: number | "baru",
): Promise<
  | NotOk
  | { kind: "none"; index: RecapIndex }
  | { kind: "ok"; data: MonthRecapPage }
> {
  const state = await loadRecapIndex(code);
  if (state.kind !== "ok") return state;
  const { data: index, supabase } = state;
  const { project, versions } = index.official;
  const entry = monthEntries(index).find((m) => m.scope.no === month);
  if (!entry) return { kind: "none", index };
  const last = entry.issued.at(-1) ?? null;
  const preview =
    index.internal &&
    (!last || (version === "baru" && entry.status === "perlu-ditinjau"));
  const shown = preview
    ? null
    : typeof version === "number"
      ? (entry.issued.find((r) => r.versionNo === version) ?? null)
      : last;
  if ((!preview && !shown) || (preview && typeof version === "number"))
    return { kind: "none", index };

  const contract = shown
    ? versions.find((v) => v.id === shown.contractVersionId)
    : entry.scope.version;
  const old = versions.find((v) => v.id === last?.contractVersionId);
  if (!contract) return { kind: "unavailable" };
  const sources = shown
    ? index.approvals.filter((a) => shown.sources.includes(a.id))
    : currentSources(index, entry.scope);
  const compared = preview ? last : null;
  const [parts, basis, oldBasis, issues] = await Promise.all([
    loadParts(supabase, project.id, [
      ...sources.map((a) => a.id),
      ...(compared?.sources ?? []),
    ]),
    loadOfficialBasis(supabase, project.id, contract),
    compared && old ? loadOfficialBasis(supabase, project.id, old) : null,
    preview
      ? supabase.rpc("get_recap_issues", {
          p_project: project.id,
          p_month: month,
        })
      : null,
  ]);
  if (issues?.error) console.error("recap.issues", issues.error.code);
  if (!parts || !basis || issues?.error || (compared && !oldBasis))
    return { kind: "unavailable" };
  const recapOf = (b: VersionBasis, ids: readonly string[]) => {
    const { before, during } = splitMonth(
      parts.filter((p) => ids.includes(p.approval)),
      month,
    );
    return buildRecap(b, before, during);
  };
  const period = shown
    ? { start: shown.periodStart, end: shown.periodEnd }
    : { start: entry.scope.start, end: entry.scope.end };
  // Pratinjau hanya mencakup minggu yang sudah disahkan; target dan deviasi
  // memakai tanggal yang sama (PG-06).
  const weeks = weeksOf(contract);
  const sealed = weeks[Math.max(0, ...sources.map((a) => a.week)) - 1]?.end;
  const closedOn =
    shown || (sealed && sealed >= period.end) ? period.end : (sealed ?? null);
  return {
    kind: "ok",
    data: {
      index,
      entry,
      shown,
      period,
      contract,
      sources,
      recap: recapOf(
        basis,
        sources.map((a) => a.id),
      ),
      closedOn,
      target: closedOn
        ? targetAt(basis, weeks, volumesByWeek(sources, parts), closedOn)
        : null,
      previous:
        compared && oldBasis
          ? recapOf(oldBasis, compared.sources).cumulative
          : null,
      issues: issues?.data ?? [],
    },
  };
}
