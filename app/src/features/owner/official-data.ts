import "server-only";
import { volumes } from "@/features/measurement/measurement";
import {
  type ProjectProgress,
  projectProgress,
  type VersionBasis,
} from "@/features/measurement/official";
import type { Volumes } from "@/features/measurement/progress";
import { todayInZone } from "@/features/identity/membership";
import type { DocView } from "@/features/dashboard/build-dashboard";
import { buildProjectDashboard } from "@/features/dashboard/project-dashboard";
import type { DashboardModel } from "@/features/dashboard/build-dashboard";
import type { ContractState } from "@/features/rab/contract";
import { dbNumberToInput } from "@/features/rab/contract-input";
import { itemPaths } from "@/features/rab/paths";
import type { RabRow } from "@/features/rab/types";
import { type VersionInfo, versionOn } from "@/features/rab/versions";
import { reportNo } from "@/features/reports/content";
import { signPhotos } from "@/features/reports/daily";
import {
  buildCalendar,
  type ContractCalendar,
} from "@/features/schedule/calendar";
import {
  contractCalendarInput,
  targetsToEntries,
} from "@/features/schedule/targets";
import { field, list, number, text } from "@/shared/json";
import { createSupabaseServerClient } from "@/shared/supabase/server";

/*
 * Data resmi untuk Owner (PRD 03, UX-03). Tabel internal tertutup oleh RLS;
 * seluruh isi berasal dari fungsi database yang hanya memuat kontrak berlaku,
 * minggu yang disahkan dan laporan yang disetujui.
 */

export type Supabase = NonNullable<
  Awaited<ReturnType<typeof createSupabaseServerClient>>
>;
type NotOk = Exclude<ContractState, { kind: "ok" }>;

export interface OwnerProject {
  id: string;
  code: string;
  name: string;
  status: "draf" | "aktif" | "arsip";
  timezone: string;
}

export interface OfficialVersion extends VersionInfo {
  startDate: string;
  endDate: string;
  documentNumber: string;
  officialValue: number | null;
}

export interface OfficialWeek {
  week: number;
  approvedAt: string;
  approvedBy: string | null;
  versionNo: number;
  contractVersionId: string;
  volumes: Volumes;
}

export interface OfficialProject {
  project: OwnerProject;
  today: string;
  calendar: ContractCalendar;
  location: string;
  contractor: string;
  /** Versi yang sudah berlaku, terlama lebih dulu. */
  versions: OfficialVersion[];
  current: OfficialVersion;
  weeks: OfficialWeek[];
  /** Laporan harian yang disetujui, terbaru lebih dulu. */
  reports: { date: string; number: string }[];
  photos: {
    id: string;
    path: string;
    caption: string;
    date: string;
    itemId: string;
    location: string;
    author: string;
  }[];
}

export type OfficialState =
  | NotOk
  | { kind: "not-started"; project: OwnerProject }
  | { kind: "ok"; data: OfficialProject; supabase: Supabase };

const str = (v: unknown, k: string) => text(field(v, k)) ?? "";

/** Proyek yang terlihat Owner beserta data resminya. */
export async function loadOfficialProject(
  code: string,
): Promise<OfficialState> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { kind: "unconfigured" };
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { kind: "signed-out" };
  const found = await supabase
    .from("projects")
    .select("id, code, name, status, timezone")
    .eq("code", code)
    .maybeSingle();
  if (found.error) {
    console.error("owner.project", found.error.code);
    return { kind: "unavailable" };
  }
  const project = found.data;
  if (!project) return { kind: "not-found" };
  const { data, error } = await supabase.rpc("get_official_overview", {
    p_project: project.id,
  });
  if (error) {
    console.error("owner.overview", error.code);
    return { kind: error.code === "42501" ? "forbidden" : "unavailable" };
  }
  const versions = list(data, "versions").map((v): OfficialVersion => {
    const value = text(field(v, "official_value"));
    return {
      id: str(v, "id"),
      versionNo: number(field(v, "version_no")) ?? 0,
      label: str(v, "label"),
      effectiveDate: str(v, "effective_date"),
      changeId: null,
      startDate: str(v, "start_date"),
      endDate: str(v, "end_date"),
      documentNumber: str(v, "document_number"),
      officialValue: value === null ? null : Number(value),
    };
  });
  const today = todayInZone(project.timezone);
  const current = versionOn(versions, today);
  const input = contractCalendarInput(current?.startDate, current?.endDate);
  const built = input ? buildCalendar(input) : null;
  if (!current || !built?.ok || project.status === "draf")
    return { kind: "not-started", project };
  const contract = field(data, "contract");
  return {
    kind: "ok",
    supabase,
    data: {
      project,
      today,
      calendar: built.calendar,
      location: str(contract, "location"),
      contractor: str(contract, "contractor"),
      versions,
      current,
      weeks: list(data, "weeks").map((w) => ({
        week: number(field(w, "week")) ?? 0,
        approvedAt: str(w, "approved_at"),
        approvedBy: text(field(w, "approved_name")),
        versionNo: number(field(w, "version_no")) ?? 1,
        contractVersionId: str(w, "contract_version_id"),
        volumes: volumes(field(w, "volumes")),
      })),
      reports: list(data, "reports").map((r) => ({
        date: str(r, "date"),
        number: reportNo(number(field(r, "number")) ?? 0),
      })),
      photos: list(data, "photos").map((p) => ({
        id: str(p, "id"),
        path: str(p, "path"),
        caption: str(p, "caption"),
        date: str(p, "date"),
        itemId: str(p, "work_item_id"),
        location: str(p, "location"),
        author: str(p, "author"),
      })),
    },
  };
}

/** RAB dan jadwal satu versi yang berlaku. */
export async function loadOfficialBasis(
  supabase: Supabase,
  projectId: string,
  version: VersionBasis["version"],
): Promise<VersionBasis | null> {
  const { data, error } = await supabase.rpc("get_contract_basis", {
    p_project: projectId,
    p_version: version.id,
  });
  if (error || data === null) {
    console.error("owner.basis", error?.code);
    return null;
  }
  return {
    version,
    rows: list(data, "rows").map((r): RabRow => ({
      id: str(r, "work_item_id"),
      parentId: text(field(r, "parent_item_id")),
      kind: field(r, "kind") === "item" ? "item" : "kelompok",
      code: str(r, "code"),
      description: str(r, "description"),
      unit: str(r, "unit"),
      volume: dbNumberToInput(text(field(r, "volume"))),
      unitPrice: dbNumberToInput(text(field(r, "unit_price"))),
    })),
    entries: targetsToEntries(
      list(data, "targets").map((t) => ({
        work_item_id: str(t, "work_item_id"),
        week: number(field(t, "week")) ?? 0,
        proportion: str(t, "proportion"),
      })),
    ),
  };
}

export interface OwnerDashboard {
  official: OfficialProject;
  progress: ProjectProgress;
  model: DashboardModel;
}

export async function loadOwnerDashboard(
  code: string,
): Promise<
  Exclude<OfficialState, { kind: "ok" }> | { kind: "ok"; data: OwnerDashboard }
> {
  const state = await loadOfficialProject(code);
  if (state.kind !== "ok") return state;
  const { data: d, supabase } = state;
  const { project, current, versions, weeks, calendar } = d;
  const closing = weeks.at(-1)?.contractVersionId;
  const officialVersion = versions.find((v) => v.id === closing) ?? current;
  const first = versions[0];
  const needed = [
    ...new Set([current, officialVersion, ...(first ? [first] : [])]),
  ];
  const [bases, urls] = await Promise.all([
    Promise.all(needed.map((v) => loadOfficialBasis(supabase, project.id, v))),
    signPhotos(
      supabase,
      d.photos.map((p) => p.path),
    ),
  ]);
  const basis = (id: string | undefined) =>
    bases.find((b) => b?.version.id === id) ?? null;
  const now = basis(current.id);
  const official = basis(officialVersion.id);
  const initial = current.versionNo > 1 ? basis(first?.id) : null;
  if (!now || !official || bases.includes(null)) return { kind: "unavailable" };

  const approved = new Map(weeks.map((w) => [w.week, w.volumes]));
  const { progress } = projectProgress({
    official,
    current: now,
    weekEnds: calendar.weeks.map((w) => w.end),
    approved,
    dailyAfter: null,
  });
  const paths = itemPaths(now.rows);
  const names = new Map(now.rows.map((r) => [r.id, r.description]));
  const docs = d.photos.map((p): DocView => {
    const name = names.get(p.itemId) ?? "";
    return {
      id: p.id,
      date: p.date,
      itemCode: paths.get(p.itemId) ?? "—",
      itemDescription: name,
      location: p.location || "Tanpa lokasi",
      caption: p.caption || name || "Foto pekerjaan",
      author: p.author,
      url: urls.get(p.path),
      failed: !urls.has(p.path),
    };
  });
  return {
    kind: "ok",
    data: {
      official: d,
      progress,
      model: buildProjectDashboard({
        project,
        identity: {
          location: d.location,
          contractor: d.contractor,
          documentNumber: current.documentNumber,
          officialValue: current.officialValue,
        },
        calendar,
        today: d.today,
        current: now,
        official,
        initial,
        versions,
        progress,
        approved,
        weekContracts: new Map(weeks.map((w) => [w.week, w.contractVersionId])),
        lastApprovedDay: null,
        queue: [],
        docs,
      }),
    },
  };
}
