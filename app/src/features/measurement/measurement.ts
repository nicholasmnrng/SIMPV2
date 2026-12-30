import "server-only";
import { todayInZone } from "@/features/identity/membership";
import {
  type ContractData,
  type ContractState,
  loadContract,
} from "@/features/rab/contract";
import { parseDecimal, VOLUME_DP } from "@/features/rab/decimal";
import { plainToScaled } from "@/features/rab/import/cells";
import { itemPaths } from "@/features/reports/daily";
import type { DailyStatus } from "@/features/reports/types";
import { currentVersion } from "@/features/reports/versions";
import {
  buildCalendar,
  type ContractCalendar,
  type ContractWeek,
} from "@/features/schedule/calendar";
import {
  deserializeSchedule,
  recapWeeks,
  scheduleBasis,
  summarize,
} from "@/features/schedule/engine";
import { loadPlan, loadPlanTargets } from "@/features/schedule/plan";
import { contractCalendarInput } from "@/features/schedule/targets";
import { createSupabaseServerClient } from "@/shared/supabase/server";
import type { MeasuredItem, StoredRow } from "./entry";
import {
  contractMonth,
  contractMonthOf,
  datesBetween,
  isRequiredDay,
  monthsOfWeek,
} from "./periods";
import {
  addVolumes,
  officialByWeek,
  projectPercent,
  type Volumes,
} from "./progress";

type Supabase = NonNullable<
  Awaited<ReturnType<typeof createSupabaseServerClient>>
>;
type NotOk = Exclude<ContractState, { kind: "ok" }>;

export const EVIDENCE_BUCKET = "bukti-ukur";
const EVIDENCE_URL_SECONDS = 3600;

const field = (v: unknown, k: string): unknown =>
  typeof v === "object" && v !== null ? Reflect.get(v, k) : undefined;
const text = (v: unknown) => (typeof v === "string" ? v : null);
const number = (v: unknown) => (typeof v === "number" ? v : null);
const toScaled = (v: string) => plainToScaled(v, VOLUME_DP) ?? 0n;

function volumes(v: unknown): Volumes {
  return new Map(
    Object.entries(typeof v === "object" && v !== null ? v : {}).map(
      ([id, n]) => [id, toScaled(String(n))],
    ),
  );
}

export interface WeekRecord {
  week: number;
  hasDraft: boolean;
  approvedAt: string | null;
  approvedBy: string | null;
  versionNo: number | null;
  /** Laporan harian dikoreksi sesudah minggu disahkan (MG-04). */
  sourceChanged: boolean;
  /** Minggu sebelumnya yang disahkan ulang sesudah minggu ini. */
  changedBy: number | null;
  volumes: Volumes;
}

export interface MeasurementSummary {
  weeks: Map<number, WeekRecord>;
  /** Harian disetujui setelah tanggal tutup resmi terakhir (PG-05). */
  dailyAfter: Volumes;
}

export async function loadSummary(
  supabase: Supabase,
  projectId: string,
): Promise<MeasurementSummary | null> {
  const { data, error } = await supabase.rpc("get_measurement_summary", {
    p_project: projectId,
  });
  if (error) {
    console.error("measurement.summary", error.code);
    return null;
  }
  const list = field(data, "weeks");
  const weeks = (Array.isArray(list) ? list : []).map((w: unknown) => ({
    week: number(field(w, "week")) ?? 0,
    hasDraft: field(w, "has_draft") === true,
    approvedAt: text(field(w, "approved_at")),
    approvedBy: text(field(w, "approved_name")),
    versionNo: number(field(w, "version_no")),
    sourceChanged: field(w, "source_changed") === true,
    changedBy: number(field(w, "changed_by")),
    volumes: volumes(field(w, "volumes")),
  }));
  return {
    weeks: new Map(weeks.map((w) => [w.week, w])),
    dailyAfter: volumes(field(data, "daily_after")),
  };
}

const approvedWeeks = (s: MeasurementSummary) =>
  new Map(
    [...s.weeks]
      .filter(([, w]) => w.approvedAt)
      .map(([n, w]) => [n, w.volumes]),
  );

const basisOf = (d: ContractData) =>
  scheduleBasis(d.rows, {
    status: "aktif",
    version: d.version.label,
    number: d.identity.documentNumber,
    taxLabel: d.version.taxLabel,
    taxRatePct: d.identity.taxRate,
    officialValue: d.identity.officialValue || null,
  });

/** Realisasi resmi kumulatif per minggu untuk Time Schedule; null = belum ada. */
export async function loadProjectRealization(
  contract: ContractData,
): Promise<(number | null)[] | null> {
  if (contract.project.status === "draf") return null;
  const input = contractCalendarInput(
    contract.identity.startDate,
    contract.identity.endDate,
  );
  const built = input ? buildCalendar(input) : null;
  const supabase = await createSupabaseServerClient();
  if (!built?.ok || !supabase) return null;
  const summary = await loadSummary(supabase, contract.project.id);
  const approved = summary && approvedWeeks(summary);
  if (!approved?.size) return null;
  return officialByWeek(
    contract.rows,
    basisOf(contract).work,
    approved,
    built.calendar.weeks.length,
  );
}

export interface ProjectProgress {
  /** null = belum ada progres resmi (PG-04). */
  official: number | null;
  /** Tanggal tutup resmi terakhir. */
  closedOn: string | null;
  provisional: number | null;
  target: number | null;
  deviation: number | null;
}

export interface MeasurementOverview {
  contract: ContractData;
  calendar: ContractCalendar;
  today: string;
  isTeamLeader: boolean;
  summary: MeasurementSummary;
  progress: ProjectProgress;
}

export type OverviewState =
  | NotOk
  /** Proyek belum aktif atau periode kontrak belum diisi. */
  | { kind: "not-started"; contract: ContractData }
  | { kind: "ok"; data: MeasurementOverview; supabase: Supabase };

export async function loadOverview(code: string): Promise<OverviewState> {
  const state = await loadContract(code);
  if (state.kind !== "ok") return state;
  const contract = state.data;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { kind: "unconfigured" };
  const input = contractCalendarInput(
    contract.identity.startDate,
    contract.identity.endDate,
  );
  const built = input ? buildCalendar(input) : null;
  if (!built?.ok || contract.project.status === "draf")
    return { kind: "not-started", contract };
  const { calendar } = built;
  const [summary, leader, plan] = await Promise.all([
    loadSummary(supabase, contract.project.id),
    supabase.rpc("has_project_role", {
      p_project: contract.project.id,
      p_roles: ["team_leader"],
    }),
    loadPlan(supabase, contract.version.id),
  ]);
  const entries = plan ? await loadPlanTargets(supabase, plan.id) : null;
  if (!summary || leader.error || !entries) return { kind: "unavailable" };

  const basis = basisOf(contract);
  const count = calendar.weeks.length;
  const real = officialByWeek(
    contract.rows,
    basis.work,
    approvedWeeks(summary),
    count,
  );
  const recap = recapWeeks(
    summarize(basis, deserializeSchedule(entries), count),
    real,
    count,
  );
  const last = real.findLastIndex((v) => v !== null);
  const total = [...approvedWeeks(summary).values()].reduce(
    addVolumes,
    new Map<string, bigint>(),
  );
  const current = recap[last];
  return {
    kind: "ok",
    supabase,
    data: {
      contract,
      calendar,
      today: todayInZone(contract.project.timezone),
      isTeamLeader: leader.data === true && contract.project.status === "aktif",
      summary,
      progress: {
        official: current?.realCum ?? null,
        closedOn: calendar.weeks[last]?.end ?? null,
        provisional: summary.dailyAfter.size
          ? projectPercent(
              contract.rows,
              basis.work,
              addVolumes(total, summary.dailyAfter),
            )
          : (current?.realCum ?? null),
        target:
          current?.planCum == null ? null : Number(current.planCum) / 1e10,
        deviation: current?.dev ?? null,
      },
    },
  };
}

export interface WeekDay {
  date: string;
  required: boolean;
  status: DailyStatus | "belum-dibuat";
  approved: boolean;
}

export interface WeekVersion {
  id: string;
  versionNo: number;
  inUse: boolean;
  isDraft: boolean;
  draftVersion: number;
  reason: string | null;
  measuredBy: string | null;
  approvedAt: string | null;
  approvedBy: string | null;
}

export interface Evidence {
  id: string;
  name: string;
  url: string | null;
}

export interface WeekPage {
  overview: MeasurementOverview;
  week: ContractWeek;
  months: { no: number; start: string; end: string }[];
  days: WeekDay[];
  items: MeasuredItem[];
  versions: WeekVersion[];
  /** Versi yang ditampilkan; null bila minggu ini belum pernah diisi. */
  shown: WeekVersion | null;
  stored: Record<string, StoredRow>;
  evidence: Evidence[];
  /** Yang menahan pengesahan di luar isian per pekerjaan (MG-03). */
  blockers: string[];
  record: WeekRecord | null;
  /** Dampak koreksi: minggu berikutnya yang sudah disahkan. */
  laterWeeks: number[];
}

export async function loadWeek(
  code: string,
  weekNo: number,
  versionNo?: number,
): Promise<
  | Exclude<OverviewState, { kind: "ok" }>
  /** Minggu di luar masa pelaksanaan atau versi tidak ada. */
  | { kind: "no-week"; contract: ContractData }
  | { kind: "ok"; data: WeekPage }
> {
  const state = await loadOverview(code);
  if (state.kind !== "ok") return state;
  const { data: overview, supabase } = state;
  const { contract, calendar, summary, today } = overview;
  const week = calendar.weeks[weekNo - 1];
  if (!week) return { kind: "no-week", contract };

  const [reports, period] = await Promise.all([
    supabase
      .from("daily_reports")
      .select(
        "report_date, approved_revision_id, versions:daily_revisions!daily_revisions_report_id_project_id_fkey(revision_no, status, closed_as), approved:daily_revisions!daily_reports_approved_fkey(daily_contributions(work_item_id, volume::text))",
      )
      .eq("project_id", contract.project.id)
      .gte("report_date", week.start)
      .lte("report_date", week.end),
    supabase
      .from("measurement_periods")
      .select(
        "active_approval_id, versions:measurement_approvals!measurement_approvals_period_id_project_id_fkey(id, version_no, draft_version, revision_reason, measured_name, approved_at, approved_name)",
      )
      .eq("project_id", contract.project.id)
      .eq("week_no", weekNo)
      .maybeSingle(),
  ]);
  if (reports.error || period.error) {
    console.error("measurement.week", reports.error?.code, period.error?.code);
    return { kind: "unavailable" };
  }

  const months = monthsOfWeek(calendar, week).map((no) => ({
    no,
    ...contractMonth(calendar.start, calendar.end, no),
  }));
  const daily = new Map<
    string,
    { total: bigint; by: Record<number, bigint> }
  >();
  for (const r of reports.data) {
    const month = contractMonthOf(calendar.start, r.report_date);
    for (const c of r.approved?.daily_contributions ?? []) {
      if (c.volume === null) continue;
      const at = daily.get(c.work_item_id) ?? { total: 0n, by: {} };
      const v = toScaled(c.volume);
      at.total += v;
      at.by[month] = (at.by[month] ?? 0n) + v;
      daily.set(c.work_item_id, at);
    }
  }
  const before = new Map<string, bigint>();
  const others = new Map<string, bigint>();
  for (const [n, vols] of approvedWeeks(summary))
    for (const [id, v] of vols) {
      if (n < weekNo) before.set(id, (before.get(id) ?? 0n) + v);
      if (n !== weekNo) others.set(id, (others.get(id) ?? 0n) + v);
    }
  const paths = itemPaths(contract.rows);
  const items = contract.rows
    .filter((r) => r.kind === "item")
    .map((r): MeasuredItem => {
      const volume = parseDecimal(r.volume, VOLUME_DP);
      const d = daily.get(r.id);
      return {
        id: r.id,
        code: paths.get(r.id) ?? r.code,
        description: r.description,
        unit: r.unit,
        contract: volume.ok ? volume.scaled : 0n,
        previous: before.get(r.id) ?? 0n,
        others: others.get(r.id) ?? 0n,
        daily: d?.total ?? 0n,
        dailyByMonth: d?.by ?? {},
      };
    });

  const versions = (period.data?.versions ?? [])
    .map((v): WeekVersion => ({
      id: v.id,
      versionNo: v.version_no,
      inUse: v.id === period.data?.active_approval_id,
      isDraft: v.approved_at === null,
      draftVersion: v.draft_version,
      reason: v.revision_reason,
      measuredBy: v.measured_name,
      approvedAt: v.approved_at,
      approvedBy: v.approved_name,
    }))
    .sort((a, b) => b.versionNo - a.versionNo);
  // Draf hanya dibuka Team Leader; peran lain melihat versi yang disahkan.
  const readable = overview.isTeamLeader
    ? versions
    : versions.filter((v) => !v.isDraft);
  const shown =
    versionNo === undefined
      ? (readable[0] ?? null)
      : (readable.find((v) => v.versionNo === versionNo) ?? null);
  if (versionNo !== undefined && !shown) return { kind: "no-week", contract };

  const content = shown
    ? await loadVersionContent(supabase, shown.id)
    : { stored: {}, evidence: [] };
  if (!content) return { kind: "unavailable" };

  const byDate = new Map(reports.data.map((r) => [r.report_date, r]));
  const days = datesBetween(week.start, week.end).map((date): WeekDay => {
    const r = byDate.get(date);
    const current = currentVersion(
      (r?.versions ?? []).map((v) => ({
        no: v.revision_no,
        closedAs: v.closed_as,
        status: v.status,
      })),
    );
    return {
      date,
      required: isRequiredDay(date),
      approved: Boolean(r?.approved_revision_id),
      status: r?.approved_revision_id
        ? "disetujui"
        : (current?.status ?? "belum-dibuat"),
    };
  });
  const blockers: string[] = [];
  if (today < week.end) blockers.push("Minggu ini belum berakhir.");
  if (
    days.some((d) => !d.approved && (d.required || d.status !== "belum-dibuat"))
  )
    blockers.push("Masih ada laporan harian yang belum disetujui.");
  if (weekNo > 1 && !summary.weeks.get(weekNo - 1)?.approvedAt)
    blockers.push(`Minggu ${weekNo - 1} belum disahkan.`);
  return {
    kind: "ok",
    data: {
      overview,
      week,
      months,
      days,
      items,
      versions: readable,
      shown,
      ...content,
      blockers,
      record: summary.weeks.get(weekNo) ?? null,
      laterWeeks: [...summary.weeks.values()]
        .filter((w) => w.week > weekNo && w.approvedAt)
        .map((w) => w.week),
    },
  };
}

async function loadVersionContent(
  supabase: Supabase,
  approvalId: string,
): Promise<{ stored: Record<string, StoredRow>; evidence: Evidence[] } | null> {
  const [rows, files] = await Promise.all([
    supabase
      .from("measured_items")
      .select(
        "work_item_id, daily_volume::text, measured_volume::text, reason, measurement_allocations(month_no, volume::text)",
      )
      .eq("approval_id", approvalId),
    supabase
      .from("measurement_evidence")
      .select("id, name, path")
      .eq("approval_id", approvalId)
      .order("created_at"),
  ]);
  if (rows.error || files.error) {
    console.error("measurement.version", rows.error?.code, files.error?.code);
    return null;
  }
  const signed = files.data.length
    ? await supabase.storage.from(EVIDENCE_BUCKET).createSignedUrls(
        files.data.map((f) => f.path),
        EVIDENCE_URL_SECONDS,
      )
    : null;
  if (signed?.error)
    console.error("measurement.evidence.url", signed.error.name);
  const urls = new Map(signed?.data?.map((u) => [u.path, u.signedUrl]));
  return {
    stored: Object.fromEntries(
      rows.data.map((r) => [
        r.work_item_id,
        {
          daily: toScaled(r.daily_volume),
          measured:
            r.measured_volume === null ? null : toScaled(r.measured_volume),
          reason: r.reason,
          allocations: Object.fromEntries(
            r.measurement_allocations.map((a) => [
              a.month_no,
              toScaled(a.volume),
            ]),
          ),
        },
      ]),
    ),
    evidence: files.data.map((f) => ({
      id: f.id,
      name: f.name,
      url: urls.get(f.path) ?? null,
    })),
  };
}
