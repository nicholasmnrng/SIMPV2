import "server-only";
import { todayInZone } from "@/features/identity/membership";
import {
  type ContractData,
  type ContractState,
  loadContract,
  loadDraftRows,
  loadVersions,
} from "@/features/rab/contract";
import { VOLUME_DP } from "@/features/rab/decimal";
import { plainToScaled } from "@/features/rab/import/cells";
import {
  type VersionInfo,
  versionOn,
  versionsWithin,
} from "@/features/rab/versions";
import type { RabRow } from "@/features/rab/types";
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
import { contractVolumes, roomFor } from "./contract-basis";
import type { MeasuredItem, StoredRow } from "./entry";
import {
  contractMonth,
  contractMonthOf,
  datesBetween,
  isRequiredDay,
  monthsOfWeek,
  sundayOf,
} from "./periods";
import {
  addVolumes,
  BASIS_UNAVAILABLE,
  basisNote,
  type OfficialBasis,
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
  /** Versi kontrak yang menjadi dasar pengesahannya. */
  contractVersionId: string | null;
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
    contractVersionId: text(field(w, "contract_version_id")),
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

/**
 * Dasar dan nilai progres mingguan resmi, dengan perhitungan yang sama seperti
 * Laporan Mingguan. null = belum ada pengesahan; undefined = gagal dimuat.
 */
export async function loadOfficialBasis(
  supabase: Supabase,
  contract: ContractData,
  summary: MeasurementSummary,
  versions: readonly VersionInfo[],
  labelOf: (v: VersionInfo) => string,
): Promise<OfficialBasis | null | undefined> {
  const approved = [...summary.weeks.values()]
    .filter((w) => w.approvedAt)
    .sort((a, b) => a.week - b.week);
  const last = approved.at(-1);
  if (!last) return null;
  const labels = new Map(versions.map((v) => [v.id, labelOf(v)]));
  const id = last.contractVersionId ?? "";
  const label = labels.get(id);
  const rows =
    id === contract.version.id
      ? contract.rows
      : await loadDraftRows(supabase, id);
  if (!label || !rows) return undefined;
  return {
    label,
    percent:
      officialByWeek(
        rows,
        basisOf({ ...contract, rows }).work,
        approvedWeeks(summary),
        last.week,
      ).at(-1) ?? null,
    weeks: new Map(
      approved.map((w) => [
        w.week,
        labels.get(w.contractVersionId ?? "") ?? "",
      ]),
    ),
  };
}

/**
 * Realisasi resmi kumulatif per minggu untuk Time Schedule pada kontrak yang
 * ditampilkan, beserta penjelasan dasarnya; null = belum ada.
 */
export async function loadProjectRealization(
  contract: ContractData,
): Promise<{ weeks: (number | null)[]; note: string | null } | null> {
  if (contract.project.status === "draf") return null;
  const input = contractCalendarInput(
    contract.identity.startDate,
    contract.identity.endDate,
  );
  const built = input ? buildCalendar(input) : null;
  const supabase = await createSupabaseServerClient();
  if (!built?.ok || !supabase) return null;
  const [summary, versions] = await Promise.all([
    loadSummary(supabase, contract.project.id),
    loadVersions(supabase, contract.project.id),
  ]);
  if (!summary) return null;
  const approved = approvedWeeks(summary);
  if (!approved.size) return null;
  const weeks = officialByWeek(
    contract.rows,
    basisOf(contract).work,
    approved,
    built.calendar.weeks.length,
  );
  const official =
    versions &&
    (await loadOfficialBasis(
      supabase,
      contract,
      summary,
      versions,
      versionLabel,
    ));
  return {
    weeks,
    note: official
      ? basisNote(versionLabel(contract.version), weeks, official)
      : BASIS_UNAVAILABLE,
  };
}

export interface ProjectProgress {
  /** null = belum ada progres resmi (PG-04). */
  official: number | null;
  /** Tanggal tutup resmi terakhir. */
  closedOn: string | null;
  provisional: number | null;
  target: number | null;
  deviation: number | null;
  /** Dasar kontrak saat resmi dan sementara memakai versi berbeda (PG-06). */
  basis: { official: string; provisional: string } | null;
}

export interface MeasurementOverview {
  contract: ContractData;
  versions: VersionInfo[];
  calendar: ContractCalendar;
  today: string;
  isTeamLeader: boolean;
  summary: MeasurementSummary;
  progress: ProjectProgress;
}

/** Label dan nomor versi; label dapat sama antarrevisi. */
export const versionLabel = (v: { label: string; versionNo: number }) =>
  `${v.label} (versi ${v.versionNo})`;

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
  const [summary, leader, versions] = await Promise.all([
    loadSummary(supabase, contract.project.id),
    supabase.rpc("has_project_role", {
      p_project: contract.project.id,
      p_roles: ["team_leader"],
    }),
    loadVersions(supabase, contract.project.id),
  ]);
  if (!summary || leader.error || !versions) return { kind: "unavailable" };

  // CC-06, PG-06: progres resmi, target dan deviasi memakai kontrak penutup
  // minggu resmi terakhir; progres sementara memakai kontrak hari ini.
  const closing = [...summary.weeks.values()]
    .filter((w) => w.approvedAt)
    .sort((a, b) => a.week - b.week)
    .at(-1)?.contractVersionId;
  const officialState =
    closing && closing !== contract.version.id
      ? await loadContract(code, { versionId: closing })
      : state;
  if (officialState.kind !== "ok") return officialState;
  const official = officialState.data;
  const plan = await loadPlan(supabase, official.version.id);
  const entries = plan ? await loadPlanTargets(supabase, plan.id) : null;
  if (!entries) return { kind: "unavailable" };

  const basis = basisOf(official);
  const count = calendar.weeks.length;
  const real = officialByWeek(
    official.rows,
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
      versions,
      calendar,
      today: todayInZone(contract.project.timezone),
      isTeamLeader: leader.data === true && contract.project.status === "aktif",
      summary,
      progress: {
        official: current?.realCum ?? null,
        closedOn: calendar.weeks[last]?.end ?? null,
        provisional:
          current || summary.dailyAfter.size
            ? projectPercent(
                contract.rows,
                basisOf(contract).work,
                addVolumes(total, summary.dailyAfter),
              )
            : null,
        target:
          current?.planCum == null ? null : Number(current.planCum) / 1e10,
        deviation: current?.dev ?? null,
        basis:
          official.version.id === contract.version.id
            ? null
            : {
                official: versionLabel(official.version),
                provisional: versionLabel(contract.version),
              },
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
  /** Kontrak yang berlaku dalam minggu ini; terakhir = kontrak penutup (CC-08). */
  contracts: VersionInfo[];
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
  const { contract, calendar, summary, today, versions: all } = overview;
  const week = calendar.weeks[weekNo - 1];
  if (!week) return { kind: "no-week", contract };

  // Sama dengan database: kontrak penutup = yang berlaku pada hari Minggu.
  const contracts = versionsWithin(all, week.start, sundayOf(week.start));
  const closing = contracts.at(-1);
  if (!closing) return { kind: "unavailable" };
  const approved = [...summary.weeks.values()].filter((w) => w.approvedAt);
  const rowIds = new Set([
    ...contracts.map((v) => v.id),
    ...approved.flatMap((w) =>
      w.week > weekNo && w.contractVersionId ? [w.contractVersionId] : [],
    ),
  ]);
  const [loadedRows, reports, period] = await Promise.all([
    Promise.all(
      [...rowIds].map(async (id) => ({
        id,
        rows:
          id === contract.version.id
            ? contract.rows
            : await loadDraftRows(supabase, id),
      })),
    ),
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

  const rowsOf = new Map<string, RabRow[]>();
  for (const { id, rows } of loadedRows) {
    if (!rows) return { kind: "unavailable" };
    rowsOf.set(id, rows);
  }
  const volumesOf = new Map(
    [...rowsOf].map(([id, rows]) => [id, contractVolumes(rows)]),
  );

  const months = monthsOfWeek(calendar, week).map((no) => ({
    no,
    ...contractMonth(calendar.start, calendar.end, no),
  }));
  const daily = new Map<
    string,
    {
      total: bigint;
      months: Record<string, bigint>;
      versions: Record<string, bigint>;
    }
  >();
  for (const r of reports.data) {
    const month = contractMonthOf(calendar.start, r.report_date);
    const version = versionOn(contracts, r.report_date)?.id ?? closing.id;
    for (const c of r.approved?.daily_contributions ?? []) {
      if (c.volume === null) continue;
      const at = daily.get(c.work_item_id) ?? {
        total: 0n,
        months: {},
        versions: {},
      };
      const v = toScaled(c.volume);
      at.total += v;
      at.months[month] = (at.months[month] ?? 0n) + v;
      at.versions[version] = (at.versions[version] ?? 0n) + v;
      daily.set(c.work_item_id, at);
    }
  }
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

  const approvedVolumes = approved.map((w) => ({
    week: w.week,
    volumes: w.volumes,
    contract: volumesOf.get(w.contractVersionId ?? "") ?? new Map(),
  }));
  // Pekerjaan kontrak penutup, lalu pekerjaan versi lama yang masih bervolume.
  const listed = new Set<string>();
  const items = contracts.toReversed().flatMap((v) => {
    const rows = rowsOf.get(v.id) ?? [];
    const paths = itemPaths(rows);
    return rows.flatMap((r): MeasuredItem[] => {
      if (r.kind !== "item" || listed.has(r.id)) return [];
      const d = daily.get(r.id);
      if (v !== closing && !d && !content.stored[r.id]) return [];
      listed.add(r.id);
      const volume = volumesOf.get(closing.id)?.get(r.id) ?? 0n;
      return [
        {
          id: r.id,
          code: paths.get(r.id) ?? r.code,
          description: r.description,
          unit: r.unit,
          contract: volume,
          previous: approved.reduce(
            (s, w) => (w.week < weekNo ? s + (w.volumes.get(r.id) ?? 0n) : s),
            0n,
          ),
          room: roomFor(r.id, weekNo, volume, approvedVolumes),
          daily: d?.total ?? 0n,
          dailyByMonth: d?.months ?? {},
          byVersion: Object.fromEntries(
            contracts.flatMap((c) => {
              const own = volumesOf.get(c.id)?.get(r.id);
              return own === undefined
                ? []
                : [[c.id, { contract: own, daily: d?.versions[c.id] ?? 0n }]];
            }),
          ),
        },
      ];
    });
  });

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
      contracts,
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
        "work_item_id, daily_volume::text, measured_volume::text, reason, measurement_allocations(month_no, volume::text), measurement_version_parts(contract_version_id, volume::text)",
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
          parts: Object.fromEntries(
            r.measurement_version_parts.map((p) => [
              p.contract_version_id,
              toScaled(p.volume),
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
