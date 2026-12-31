import { dbNumberToInput } from "@/features/rab/contract-input";
import { emptyWeather, emptyWorkforce } from "./context";
import type {
  Condition,
  DailyReport,
  DailyStatus,
  IssueEntry,
  MaterialEntry,
  PhotoLocation,
  WeatherCondition,
  WeatherPeriod,
} from "./types";

/** Isi satu versi laporan sebagaimana dibaca dari database. */
export interface RevisionContent {
  condition: string | null;
  condition_reason: string;
  work_start: string | null;
  work_end: string | null;
  has_material: boolean | null;
  has_issue: boolean | null;
  notes: string;
  daily_contributions: {
    id: string;
    work_item_id: string;
    author_name: string;
    location: string;
    description: string;
    volume: string | null;
    created_at: string;
    daily_photos: {
      id: string;
      path: string;
      name: string;
      caption: string;
      created_at: string;
      latitude: number | null;
      longitude: number | null;
      accuracy_m: number | null;
      location_source: string | null;
    }[];
  }[];
  daily_workforce: { role_id: string; headcount: number }[];
  daily_weather: {
    period: string;
    condition: string;
    start_time: string | null;
    end_time: string | null;
  }[];
  daily_materials: {
    position: number;
    name: string;
    quantity: string | null;
    unit: string;
    status: string | null;
    reason: string;
  }[];
  daily_issues: {
    position: number;
    problem: string;
    location: string;
    impact: string;
    solution: string;
    status: string | null;
  }[];
}

export interface RevisionMeta {
  id: string;
  date: string;
  no: number;
  status: DailyStatus;
  pic: string;
  revisionReason: string | null;
  revisionNo: number;
  submittedAt: string | null;
  updatedAt: string;
}

const time = (v: string | null) => v?.slice(0, 5) ?? "";

/** Nomor laporan harian (LH-02): hari ke- masa pelaksanaan. */
export const reportNo = (no: number) => `LH-${String(no).padStart(3, "0")}`;

/** Isi database → bentuk laporan yang dipakai formulir dan tampilan baca. */
export function toDailyReport(
  projectCode: string,
  meta: RevisionMeta,
  rev: RevisionContent,
  paths: ReadonlyMap<string, string>,
  urls: ReadonlyMap<string, string>,
): DailyReport {
  const contributions = rev.daily_contributions
    .slice()
    .sort(
      (a, b) =>
        a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id),
    );
  const weather = emptyWeather();
  for (const w of rev.daily_weather)
    weather[w.period as WeatherPeriod] = {
      condition: w.condition as WeatherCondition,
      start: time(w.start_time),
      end: time(w.end_time),
    };
  return {
    id: meta.id,
    projectSlug: projectCode,
    date: meta.date,
    number: reportNo(meta.no),
    status: meta.status,
    pic: meta.pic,
    condition: (rev.condition ?? "") as Condition,
    conditionReason: rev.condition_reason,
    activities: contributions.map((c) => ({
      id: c.id,
      itemCode: paths.get(c.work_item_id) ?? "—",
      location: c.location,
      description: c.description,
      volume: dbNumberToInput(c.volume),
      author: c.author_name,
      photos: c.daily_photos
        .slice()
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
        .map((p) => ({
          id: p.id,
          name: p.name,
          caption: p.caption,
          dataUrl: urls.get(p.path),
          status: "terunggah" as const,
          attempts: 1,
          location:
            p.location_source && p.latitude !== null && p.longitude !== null
              ? {
                  latitude: p.latitude,
                  longitude: p.longitude,
                  accuracy: p.accuracy_m,
                  source: p.location_source as PhotoLocation["source"],
                }
              : null,
        })),
    })),
    workforce: {
      ...emptyWorkforce(),
      ...Object.fromEntries(
        rev.daily_workforce.map((w) => [w.role_id, w.headcount]),
      ),
    },
    workStart: time(rev.work_start),
    workEnd: time(rev.work_end),
    weather,
    hasMaterial: rev.has_material,
    materials: rev.daily_materials
      .slice()
      .sort((a, b) => a.position - b.position)
      .map((m) => ({
        id: `m${m.position}`,
        name: m.name,
        quantity: dbNumberToInput(m.quantity),
        unit: m.unit,
        status: (m.status ?? "") as MaterialEntry["status"],
        reason: m.reason,
      })),
    hasIssue: rev.has_issue,
    issues: rev.daily_issues
      .slice()
      .sort((a, b) => a.position - b.position)
      .map((i) => ({
        id: `i${i.position}`,
        problem: i.problem,
        location: i.location,
        impact: i.impact,
        solution: i.solution,
        status: (i.status ?? "") as IssueEntry["status"],
      })),
    notes: rev.notes,
    revisionNote: meta.revisionReason ?? undefined,
    resubmitted: meta.revisionNo > 0,
    submittedAt: meta.submittedAt ?? undefined,
    updatedAt: meta.updatedAt,
    history: [],
  };
}
