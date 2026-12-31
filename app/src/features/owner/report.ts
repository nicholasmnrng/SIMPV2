import "server-only";
import { daysBetween } from "@/features/progress/calc";
import { itemPaths } from "@/features/rab/paths";
import {
  type RevisionContent,
  toDailyReport,
} from "@/features/reports/content";
import { signPhotos, weekOf } from "@/features/reports/daily";
import type { DailyReport, ReportContext } from "@/features/reports/types";
import { isIsoDate } from "@/shared/form-state";
import { field, list, number, text } from "@/shared/json";
import {
  loadOfficialBasis,
  loadOfficialProject,
  type OfficialState,
  type OwnerProject,
} from "./official-data";

const str = (v: unknown, k: string) => text(field(v, k)) ?? "";
const maybe = (v: unknown, k: string) => text(field(v, k));
const flag = (v: unknown, k: string) => {
  const b = field(v, k);
  return typeof b === "boolean" ? b : null;
};

/** jsonb get_approved_report → isi versi laporan. */
export function parseContent(d: unknown): RevisionContent {
  return {
    condition: maybe(d, "condition"),
    condition_reason: str(d, "condition_reason"),
    work_start: maybe(d, "work_start"),
    work_end: maybe(d, "work_end"),
    has_material: flag(d, "has_material"),
    has_issue: flag(d, "has_issue"),
    notes: str(d, "notes"),
    daily_contributions: list(d, "daily_contributions").map((c) => ({
      id: str(c, "id"),
      work_item_id: str(c, "work_item_id"),
      author_name: str(c, "author_name"),
      location: str(c, "location"),
      description: str(c, "description"),
      volume: maybe(c, "volume"),
      created_at: str(c, "created_at"),
      daily_photos: list(c, "daily_photos").map((p) => ({
        id: str(p, "id"),
        path: str(p, "path"),
        name: str(p, "name"),
        caption: str(p, "caption"),
        created_at: str(p, "created_at"),
        // Koordinat hanya untuk pemeriksaan internal; tidak dikirim ke Owner.
        latitude: null,
        longitude: null,
        accuracy_m: null,
        location_source: null,
      })),
    })),
    daily_workforce: list(d, "daily_workforce").map((w) => ({
      role_id: str(w, "role_id"),
      headcount: number(field(w, "headcount")) ?? 0,
    })),
    daily_weather: list(d, "daily_weather").map((w) => ({
      period: str(w, "period"),
      condition: str(w, "condition"),
      start_time: maybe(w, "start_time"),
      end_time: maybe(w, "end_time"),
    })),
    daily_materials: list(d, "daily_materials").map((m) => ({
      position: number(field(m, "position")) ?? 0,
      name: str(m, "name"),
      quantity: maybe(m, "quantity"),
      unit: str(m, "unit"),
      status: maybe(m, "status"),
      reason: str(m, "reason"),
    })),
    daily_issues: list(d, "daily_issues").map((i) => ({
      position: number(field(i, "position")) ?? 0,
      problem: str(i, "problem"),
      location: str(i, "location"),
      impact: str(i, "impact"),
      solution: str(i, "solution"),
      status: maybe(i, "status"),
    })),
  };
}

export type ApprovedReportState =
  | Exclude<OfficialState, { kind: "ok" }>
  | { kind: "not-approved"; project: OwnerProject }
  | {
      kind: "ok";
      data: {
        project: OwnerProject;
        report: DailyReport;
        context: ReportContext;
      };
    };

/** Laporan harian yang disetujui untuk Owner, pada kontrak tanggalnya. */
export async function loadApprovedReport(
  code: string,
  date: string,
): Promise<ApprovedReportState> {
  if (!isIsoDate(date)) return { kind: "not-found" };
  const state = await loadOfficialProject(code);
  if (state.kind !== "ok") return state;
  const { data: d, supabase } = state;
  const { project } = d;
  const { data, error } = await supabase.rpc("get_approved_report", {
    p_project: project.id,
    p_date: date,
  });
  if (error) {
    console.error("owner.report", error.code);
    return { kind: "unavailable" };
  }
  if (data === null) return { kind: "not-approved", project };
  const version = d.versions.find(
    (v) => v.id === str(data, "contract_version_id"),
  );
  const basis = version
    ? await loadOfficialBasis(supabase, project.id, version)
    : null;
  if (!version || !basis) return { kind: "unavailable" };
  const content = parseContent(data);
  const paths = itemPaths(basis.rows);
  const urls = await signPhotos(
    supabase,
    content.daily_contributions.flatMap((c) =>
      c.daily_photos.map((p) => p.path),
    ),
  );
  const pic = maybe(data, "pic") ?? "Belum ada PIC";
  const approvedAt = str(data, "approved_at");
  const report = toDailyReport(
    project.code,
    {
      id: str(data, "id"),
      date,
      no: number(field(data, "report_no")) ?? 0,
      status: "disetujui",
      pic,
      revisionReason: null,
      revisionNo: 0,
      submittedAt: null,
      updatedAt: approvedAt,
    },
    content,
    paths,
    urls,
  );
  return {
    kind: "ok",
    data: {
      project,
      report,
      context: {
        identity: {
          projectSlug: project.code,
          projectName: project.name,
          projectCode: project.code,
          date,
          number: report.number,
          dayNumber: daysBetween(version.startDate, date) + 1,
          weekNumber: weekOf(version.startDate, date),
          remainingDays: daysBetween(date, version.endDate),
          pic,
          members: [],
        },
        items: basis.rows
          .filter((r) => r.kind === "item")
          .map((r) => ({
            code: paths.get(r.id) ?? r.code,
            description: r.description,
            location: "",
            unit: r.unit,
            decimals: 6,
            contractVolume: 0,
            previousVolume: 0,
          })),
      },
    },
  };
}
