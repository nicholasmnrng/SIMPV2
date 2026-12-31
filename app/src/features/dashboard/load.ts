import "server-only";
import {
  approvedWeeks,
  loadOverview,
  type MeasurementOverview,
  type OverviewState,
} from "@/features/measurement/measurement";
import type { VersionBasis } from "@/features/measurement/official";
import { datesBetween, isRequiredDay } from "@/features/measurement/periods";
import type { QueueEntry } from "@/features/projects/types";
import { type ContractData, loadDraftRows } from "@/features/rab/contract";
import { itemPaths } from "@/features/rab/paths";
import { reportNo } from "@/features/reports/content";
import { signPhotos } from "@/features/reports/daily";
import { loadPlan, loadPlanTargets } from "@/features/schedule/plan";
import { formatEventTime } from "@/features/team/history";
import type { DashboardModel, DocView } from "./build-dashboard";
import {
  buildProjectDashboard,
  openIssues,
  type ReportedIssue,
} from "./project-dashboard";

type Supabase = Extract<OverviewState, { kind: "ok" }>["supabase"];

const PHOTOS = 4;
/** Laporan terakhir yang diperiksa untuk mencari dokumentasi terbaru. */
const PHOTO_REPORTS = 14;

const NOTES = 5;

/** Catatan Engineer pada satu versi laporan harian. */
export interface ReviewNote {
  id: string;
  author: string;
  body: string;
  at: string;
  date: string;
  number: string;
  revision: number;
}

export interface TeamDashboard {
  overview: MeasurementOverview;
  model: DashboardModel;
  issues: ReportedIssue[];
  /** Catatan terakhir; hanya dimuat untuk tampilan Engineer. */
  notes: ReviewNote[];
}

export type TeamDashboardState =
  Exclude<OverviewState, { kind: "ok" }> | { kind: "ok"; data: TeamDashboard };

async function loadBasis(
  supabase: Supabase,
  version: VersionBasis["version"],
  known: MeasurementOverview,
): Promise<VersionBasis | null> {
  if (version.id === known.official.version.id) return known.official;
  const [rows, plan] = await Promise.all([
    version.id === known.contract.version.id
      ? known.contract.rows
      : loadDraftRows(supabase, version.id),
    loadPlan(supabase, version.id),
  ]);
  const entries = plan ? await loadPlanTargets(supabase, plan.id) : null;
  return rows && entries ? { version, rows, entries } : null;
}

/** Dokumentasi terbaru: satu foto per pekerjaan dari laporan yang disetujui. */
export async function loadPhotos(
  supabase: Supabase,
  contract: ContractData,
): Promise<DocView[] | null> {
  const { data, error } = await supabase
    .from("daily_reports")
    .select(
      "report_date, approved:daily_revisions!daily_reports_approved_fkey(daily_contributions(work_item_id, location, author_name, created_at, daily_photos(id, path, caption, created_at)))",
    )
    .eq("project_id", contract.project.id)
    .not("approved_revision_id", "is", null)
    .order("report_date", { ascending: false })
    .limit(PHOTO_REPORTS);
  if (error) {
    console.error("dashboard.photos", error.code);
    return null;
  }
  const oldest = <T extends { created_at: string }>(rows: readonly T[]) =>
    [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const found = data
    .flatMap((r) =>
      oldest(r.approved?.daily_contributions ?? []).flatMap((c) => {
        const photo = oldest(c.daily_photos)[0];
        return photo ? [{ date: r.report_date, c, photo }] : [];
      }),
    )
    .slice(0, PHOTOS);
  const urls = await signPhotos(
    supabase,
    found.map((f) => f.photo.path),
  );
  const { rows } = contract;
  const paths = itemPaths(rows);
  const byId = new Map(rows.map((r) => [r.id, r]));
  return found.map(({ date, c, photo }) => {
    const item = byId.get(c.work_item_id);
    return {
      id: photo.id,
      date,
      itemCode: paths.get(c.work_item_id) ?? "—",
      itemDescription: item?.description ?? "",
      location: c.location || "Tanpa lokasi",
      caption: photo.caption || item?.description || "Foto pekerjaan",
      author: c.author_name,
      url: urls.get(photo.path),
      failed: !urls.has(photo.path),
    };
  });
}

/** Catatan pemeriksaan terakhir di proyek ini; null = gagal dimuat. */
async function loadNotes(
  supabase: Supabase,
  contract: ContractData,
): Promise<ReviewNote[] | null> {
  const { data, error } = await supabase
    .from("daily_notes")
    .select(
      "id, author_name, body, created_at, revision:daily_revisions!daily_notes_revision_id_project_id_fkey(revision_no, report:daily_reports!daily_revisions_report_id_project_id_fkey(report_date, report_no))",
    )
    .eq("project_id", contract.project.id)
    .order("created_at", { ascending: false })
    .limit(NOTES);
  if (error) {
    console.error("dashboard.notes", error.code);
    return null;
  }
  return data.map((n) => ({
    id: n.id,
    author: n.author_name,
    body: n.body,
    at: formatEventTime(n.created_at, contract.project.timezone),
    date: n.revision.report.report_date,
    number: reportNo(n.revision.report.report_no),
    revision: n.revision.revision_no,
  }));
}

/** Yang perlu diputuskan: harian terkirim, minggu berakhir dan minggu terdampak. */
function buildQueue(
  o: MeasurementOverview,
  waiting: {
    date: string;
    no: number;
    revision: number;
    author: string | null;
    at: string | null;
  }[],
  approvedDays: ReadonlySet<string>,
): QueueEntry[] {
  const { project } = o.contract;
  if (project.status !== "aktif") return [];
  const base = `/akun/proyek/${encodeURIComponent(project.code)}/laporan`;
  const daily = waiting.map((w): QueueEntry => ({
    id: `harian-${w.date}`,
    kind: "harian",
    number: reportNo(w.no),
    date: w.date,
    author: w.author ?? "—",
    authorRole: "",
    status: w.revision > 0 ? "revisi-dikirim-ulang" : "menunggu-persetujuan",
    submittedAt: w.at ?? "",
    submittedLabel: w.at ? formatEventTime(w.at, project.timezone) : undefined,
    summary: "",
    href: `${base}/${w.date}`,
  }));
  const weekly = o.calendar.weeks.flatMap((w): QueueEntry[] => {
    const record = o.summary.weeks.get(w.n);
    const review =
      record?.approvedAt && (record.sourceChanged || record.changedBy !== null);
    if (w.end > o.today || (record?.approvedAt && !review)) return [];
    let missing = 0;
    for (const day of datesBetween(w.start, w.end))
      if (isRequiredDay(day) && !approvedDays.has(day)) missing++;
    return [
      {
        id: `mingguan-${w.n}`,
        kind: "mingguan",
        number: String(w.n),
        date: w.start,
        endDate: w.end,
        author: "",
        authorRole: "",
        status: review ? "perlu-ditinjau" : "menunggu-pengesahan",
        submittedAt: "",
        summary: "",
        href: `${base}/mingguan/${w.n}`,
        note: review
          ? "Angka resmi tetap memakai versi aktif sampai koreksi disahkan."
          : missing
            ? `Prasyarat belum lengkap: ${missing} hari wajib belum disetujui`
            : undefined,
      },
    ];
  });
  return [...daily, ...weekly];
}

/** Dashboard Team Leader, Engineer dan Administrator (UX-02). */
export async function loadTeamDashboard(
  code: string,
  { withNotes = false }: { withNotes?: boolean } = {},
): Promise<TeamDashboardState> {
  const state = await loadOverview(code);
  if (state.kind !== "ok") return state;
  const { data: overview, supabase } = state;
  const { contract, versions, summary } = overview;
  const projectId = contract.project.id;
  const first = versions[0];
  const [current, initial, reports, open, docs, notes] = await Promise.all([
    loadBasis(supabase, contract.version, overview),
    contract.version.versionNo > 1 && first
      ? loadBasis(supabase, first, overview)
      : null,
    supabase
      .from("daily_reports")
      .select(
        "report_date, approved:daily_revisions!daily_reports_approved_fkey(daily_issues(problem, location, impact, status))",
      )
      .eq("project_id", projectId)
      .not("approved_revision_id", "is", null)
      .order("report_date", { ascending: false }),
    supabase
      .from("daily_revisions")
      .select(
        "revision_no, submitted_at, submitted_name, report:daily_reports!daily_revisions_report_id_project_id_fkey(report_date, report_no)",
      )
      .eq("project_id", projectId)
      .eq("status", "menunggu-persetujuan")
      .is("closed_as", null)
      .order("submitted_at"),
    loadPhotos(supabase, contract),
    withNotes ? loadNotes(supabase, contract) : [],
  ]);
  if (reports.error || open.error)
    console.error("dashboard.load", reports.error?.code, open.error?.code);
  if (
    !current ||
    reports.error ||
    open.error ||
    !docs ||
    !notes ||
    (contract.version.versionNo > 1 && !initial)
  )
    return { kind: "unavailable" };

  const officialValue = dbToNumber(contract.identity.officialValue);
  const model = buildProjectDashboard({
    project: contract.project,
    identity: {
      location: contract.identity.location,
      contractor: contract.identity.contractor,
      documentNumber: contract.identity.documentNumber,
      officialValue,
    },
    calendar: overview.calendar,
    today: overview.today,
    current,
    official: overview.official,
    initial,
    versions,
    progress: overview.progress,
    approved: approvedWeeks(summary),
    weekContracts: new Map(
      [...summary.weeks]
        .filter(([, w]) => w.approvedAt)
        .map(([n, w]) => [n, w.contractVersionId]),
    ),
    lastApprovedDay: reports.data[0]?.report_date ?? null,
    queue: buildQueue(
      overview,
      open.data.map((r) => ({
        date: r.report.report_date,
        no: r.report.report_no,
        revision: r.revision_no,
        author: r.submitted_name,
        at: r.submitted_at,
      })),
      new Set(reports.data.map((r) => r.report_date)),
    ),
    docs,
  });
  return {
    kind: "ok",
    data: {
      overview,
      model,
      notes,
      issues: openIssues(
        reports.data.flatMap((r) =>
          (r.approved?.daily_issues ?? []).map((i) => ({
            ...i,
            date: r.report_date,
          })),
        ),
      ),
    },
  };
}

/** Nilai rupiah isian id-ID ("1.110.000,50") untuk tampilan ringkas. */
function dbToNumber(input: string): number | null {
  return input ? Number(input.replaceAll(".", "").replace(",", ".")) : null;
}
