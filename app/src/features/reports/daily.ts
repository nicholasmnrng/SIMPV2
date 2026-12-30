import "server-only";
import { isActiveOn, todayInZone } from "@/features/identity/membership";
import { addDays, daysBetween } from "@/features/progress/calc";
import {
  type ContractData,
  type ContractState,
  loadContract,
} from "@/features/rab/contract";
import { dbNumberToInput } from "@/features/rab/contract-input";
import type { RabRow } from "@/features/rab/types";
import { isIsoDate } from "@/shared/form-state";
import { createSupabaseServerClient } from "@/shared/supabase/server";
import { emptyWeather, emptyWorkforce } from "./context";
import type { ReportSnapshot } from "./sync";
import type {
  Condition,
  DailyReport,
  DailyStatus,
  ItemContext,
  IssueEntry,
  MaterialEntry,
  ReportContext,
  WeatherCondition,
  WeatherPeriod,
} from "./types";

type Supabase = NonNullable<
  Awaited<ReturnType<typeof createSupabaseServerClient>>
>;

export const PHOTO_BUCKET = "laporan-foto";
/** Tautan foto privat berlaku satu jam; hak dibaca ulang setiap dibuat. */
const PHOTO_URL_SECONDS = 3600;

const REPORT_SELECT = `
  id, report_date, report_no,
  daily_revisions (
    id, revision_no, status, recap_version, condition, condition_reason,
    work_start, work_end, has_material, has_issue, notes,
    submitted_at, submitted_name, created_at, updated_at,
    daily_contributions (
      id, work_item_id, author_id, author_name, location, description,
      volume::text, version, created_at,
      daily_photos (id, path, name, caption, created_at)
    ),
    daily_workforce (role_id, headcount),
    daily_weather (period, condition, start_time, end_time),
    daily_materials (position, name, quantity::text, unit, status, reason),
    daily_issues (position, problem, location, impact, solution, status)
  )
` as const;

const time = (v: string | null) => v?.slice(0, 5) ?? "";

/** Kode lengkap setiap pekerjaan ("II.A.2") dari baris RAB berurutan. */
export function itemPaths(rows: readonly RabRow[]): Map<string, string> {
  const paths = new Map<string, string>();
  for (const r of rows) {
    const parent = r.parentId ? paths.get(r.parentId) : undefined;
    paths.set(r.id, parent ? `${parent}.${r.code}` : r.code);
  }
  return paths;
}

/** Laporan satu tanggal; null = belum dibuat, undefined = gagal dimuat. */
export async function loadSnapshot(
  supabase: Supabase,
  project: { id: string; code: string },
  date: string,
  paths: ReadonlyMap<string, string>,
  pic: string,
): Promise<(ReportSnapshot & { reportId: string }) | null | undefined> {
  const { data, error } = await supabase
    .from("daily_reports")
    .select(REPORT_SELECT)
    .eq("project_id", project.id)
    .eq("report_date", date)
    .maybeSingle();
  if (error) {
    console.error("report.load", error.code);
    return undefined;
  }
  const rev = data?.daily_revisions
    .slice()
    .sort((a, b) => b.revision_no - a.revision_no)[0];
  if (!data || !rev) return null;

  const contributions = rev.daily_contributions
    .slice()
    .sort(
      (a, b) =>
        a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id),
    );
  const photoPaths = contributions.flatMap((c) =>
    c.daily_photos.map((p) => p.path),
  );
  const urls = new Map<string, string>();
  if (photoPaths.length) {
    const signed = await supabase.storage
      .from(PHOTO_BUCKET)
      .createSignedUrls(photoPaths, PHOTO_URL_SECONDS);
    if (signed.error) console.error("report.photos", signed.error.name);
    for (const u of signed.data ?? [])
      if (u.path && u.signedUrl) urls.set(u.path, u.signedUrl);
  }

  const weather = emptyWeather();
  for (const w of rev.daily_weather)
    weather[w.period as WeatherPeriod] = {
      condition: w.condition as WeatherCondition,
      start: time(w.start_time),
      end: time(w.end_time),
    };
  const report: DailyReport = {
    id: data.id,
    projectSlug: project.code,
    date: data.report_date,
    number: `LH-${String(data.report_no).padStart(3, "0")}`,
    status: rev.status,
    pic,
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
    resubmitted: rev.revision_no > 0,
    submittedAt: rev.submitted_at ?? undefined,
    updatedAt: rev.updated_at,
    history: [],
  };
  return {
    reportId: data.id,
    report,
    revisionId: rev.id,
    recapVersion: rev.recap_version,
    contributions: Object.fromEntries(
      contributions.map((c) => [
        c.id,
        { version: c.version, authorId: c.author_id },
      ]),
    ),
  };
}

export interface ReportAccess {
  userId: string;
  userName: string;
  /** Inspector atau Team Leader aktif di proyek aktif. */
  canWrite: boolean;
  /** PIC hari ini atau Team Leader: rekap, semua pekerjaan dan pengiriman. */
  isKeeper: boolean;
}

export interface ReportHistoryRow {
  id: number;
  text: string;
  occurredAt: string;
}

export interface ReportPage {
  contract: ContractData;
  date: string;
  today: string;
  /** Tanggal dalam masa pelaksanaan dan tidak di masa depan (LH-02). */
  reportable: boolean;
  access: ReportAccess;
  context: ReportContext;
  /** Kode lengkap → ID pekerjaan stabil. */
  itemIds: Record<string, string>;
  snapshot: ReportSnapshot | null;
  previous: DailyReport | null;
  history: ReportHistoryRow[];
}

export type NotOk = Exclude<ContractState, { kind: "ok" }>;

async function loadAccess(supabase: Supabase, contract: ContractData) {
  const { data: auth } = await supabase.auth.getUser();
  const userId = auth.user?.id ?? "";
  const [keeper, writer, profile, members] = await Promise.all([
    supabase.rpc("is_report_keeper", { p_project: contract.project.id }),
    supabase.rpc("has_project_role", {
      p_project: contract.project.id,
      p_roles: ["team_leader", "inspector"],
    }),
    supabase
      .from("profiles")
      .select("full_name")
      .eq("id", userId)
      .maybeSingle(),
    supabase
      .from("project_members")
      .select(
        "user_id, role, is_pic, active_from, active_until, profile:profiles!project_members_user_id_fkey(full_name)",
      )
      .eq("project_id", contract.project.id)
      .eq("role", "inspector"),
  ]);
  const failed = keeper.error ?? writer.error ?? profile.error ?? members.error;
  if (failed) {
    console.error("report.access", failed.code);
    return null;
  }
  const active = contract.project.status === "aktif";
  const access: ReportAccess = {
    userId,
    userName: profile.data?.full_name ?? "Pengguna",
    canWrite: active && writer.data === true,
    isKeeper: active && keeper.data === true,
  };
  return { access, members: members.data ?? [] };
}

export async function loadReportPage(
  code: string,
  date: string,
): Promise<NotOk | { kind: "ok"; data: ReportPage }> {
  if (!isIsoDate(date)) return { kind: "not-found" };
  const state = await loadContract(code);
  if (state.kind !== "ok") return state;
  const contract = state.data;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { kind: "unconfigured" };
  const who = await loadAccess(supabase, contract);
  if (!who) return { kind: "unavailable" };

  const { project, identity } = contract;
  const today = todayInZone(project.timezone);
  const picOn = (d: string) => {
    const m = who.members.find((x) => x.is_pic && isActiveOn(x, d));
    return m?.profile?.full_name ?? "Belum ada PIC";
  };
  const paths = itemPaths(contract.rows);
  const [found, totals, prior] = await Promise.all([
    loadSnapshot(supabase, project, date, paths, picOn(today)),
    supabase.rpc("get_item_totals", { p_project: project.id, p_date: date }),
    supabase
      .from("daily_reports")
      .select("report_date")
      .eq("project_id", project.id)
      .lt("report_date", date)
      .order("report_date", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (found === undefined || totals.error || prior.error) {
    console.error("report.page", totals.error?.code, prior.error?.code);
    return { kind: "unavailable" };
  }
  const open =
    found?.report.status === "draf" || found?.report.status === "perlu-revisi";
  // Laporan terkirim menampilkan PIC pada tanggal laporannya.
  const pic = !found || open ? picOn(today) : picOn(date);
  if (found) found.report.pic = pic;

  const previous =
    who.access.isKeeper && open && prior.data
      ? await loadSnapshot(
          supabase,
          project,
          prior.data.report_date,
          paths,
          pic,
        )
      : null;
  const events = found
    ? await supabase
        .from("audit_events")
        .select("id, operation, occurred_at, changes")
        .eq("project_id", project.id)
        .like("operation", "report.%")
        .eq("changes->>report_id", found.reportId)
        .order("id", { ascending: false })
        .limit(20)
    : null;
  if (events?.error) console.error("report.history", events.error.code);

  const before = new Map(
    (totals.data ?? []).map((t) => [t.work_item_id, Number(t.before)]),
  );
  const items: ItemContext[] = contract.rows
    .filter((r) => r.kind === "item")
    .map((r) => ({
      code: paths.get(r.id) ?? r.code,
      description: r.description,
      location: "",
      unit: r.unit,
      decimals: 6,
      contractVolume: numberOf(r.volume),
      previousVolume: before.get(r.id) ?? 0,
    }));
  const { startDate: start, endDate: end } = identity;
  const inPeriod = Boolean(start && end) && date >= start && date <= end;
  return {
    kind: "ok",
    data: {
      contract,
      date,
      today,
      reportable: inPeriod && date <= today,
      access: who.access,
      context: {
        identity: {
          projectSlug: project.code,
          projectName: project.name,
          projectCode: project.code,
          date,
          number: found?.report.number ?? "",
          dayNumber: inPeriod ? daysBetween(start, date) + 1 : 0,
          weekNumber: inPeriod ? weekOf(start, date) : 0,
          remainingDays: inPeriod ? daysBetween(date, end) : 0,
          pic,
          members: who.members
            .filter((m) => !m.is_pic && isActiveOn(m, today))
            .map((m) => m.profile?.full_name ?? "Inspector"),
        },
        items,
      },
      itemIds: Object.fromEntries(
        contract.rows
          .filter((r) => r.kind === "item")
          .map((r) => [paths.get(r.id) ?? r.code, r.id]),
      ),
      snapshot: found ?? null,
      previous: previous?.report ?? null,
      history: (events?.data ?? []).map((e) => ({
        id: e.id,
        text: historyText(e.operation, e.changes),
        occurredAt: e.occurred_at,
      })),
    },
  };
}

function numberOf(input: string): number {
  return Number(input.replaceAll(".", "").replace(",", "."));
}

/** Minggu kontrak Senin–Minggu, sama dengan contract_week_count (usulan K2). */
export function weekOf(start: string, date: string): number {
  const weekday = (new Date(`${start}T00:00:00Z`).getUTCDay() + 6) % 7;
  return Math.floor((daysBetween(start, date) + weekday) / 7) + 1;
}

function historyText(operation: string, changes: unknown): string {
  const get = (k: string) => {
    const v: unknown =
      typeof changes === "object" && changes !== null
        ? Reflect.get(changes, k)
        : null;
    return typeof v === "string" ? v : "";
  };
  const actor = get("actor_name") || "Sistem";
  switch (operation) {
    case "report.create":
      return `${actor} membuat laporan`;
    case "report.submit":
      return `${actor} mengirim laporan`;
    case "report.contribution_edit":
      return `${actor} mengubah pekerjaan yang dicatat ${get("author_name")}`;
    case "report.contribution_delete":
      return `${actor} menghapus pekerjaan yang dicatat ${get("author_name")}`;
    default:
      return `${actor} memperbarui laporan`;
  }
}

export interface ReportDay {
  date: string;
  status: DailyStatus | "belum-dibuat";
  summary: string;
}

export interface ReportMonth {
  contract: ContractData;
  today: string;
  canWrite: boolean;
  /** Hari ini dalam masa pelaksanaan dan proyek aktif. */
  canOpenToday: boolean;
  month: string;
  previousMonth: string | null;
  nextMonth: string | null;
  days: ReportDay[];
}

const NIL_LABEL: Record<string, string> = {
  libur: "Libur",
  "tidak-ada-kegiatan": "Tidak ada kegiatan",
  dihentikan: "Dihentikan sementara",
};

/** Daftar laporan satu bulan, termasuk tanggal yang belum diisi. */
export async function loadReportMonth(
  code: string,
  requested: string | undefined,
): Promise<NotOk | { kind: "ok"; data: ReportMonth }> {
  const state = await loadContract(code);
  if (state.kind !== "ok") return state;
  const contract = state.data;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { kind: "unconfigured" };
  const who = await loadAccess(supabase, contract);
  if (!who) return { kind: "unavailable" };
  const today = todayInZone(contract.project.timezone);
  const { startDate: start, endDate: end } = contract.identity;
  const started = Boolean(start && end) && start <= today;
  const last = started ? (end < today ? end : today) : "";
  const lastMonth = last.slice(0, 7);
  const firstMonth = start.slice(0, 7);
  const month =
    requested && requested >= firstMonth && requested <= lastMonth
      ? requested
      : lastMonth;

  const days: ReportDay[] = [];
  if (started && contract.project.status !== "draf") {
    const from = month === firstMonth ? start : `${month}-01`;
    const to = month === lastMonth ? last : lastDay(month);
    const { data, error } = await supabase
      .from("daily_reports")
      .select(
        "report_date, daily_revisions(revision_no, status, condition, daily_contributions(author_name))",
      )
      .eq("project_id", contract.project.id)
      .gte("report_date", from)
      .lte("report_date", to);
    if (error) {
      console.error("report.month", error.code);
      return { kind: "unavailable" };
    }
    const byDate = new Map(data.map((r) => [r.report_date, r]));
    for (let d = to; d >= from; d = addDays(d, -1)) {
      const rev = byDate
        .get(d)
        ?.daily_revisions.slice()
        .sort((a, b) => b.revision_no - a.revision_no)[0];
      if (!rev) {
        days.push({ date: d, status: "belum-dibuat", summary: "" });
        continue;
      }
      const list = rev.daily_contributions;
      const names = [...new Set(list.map((c) => c.author_name))];
      days.push({
        date: d,
        status: rev.status,
        summary:
          NIL_LABEL[rev.condition ?? ""] ??
          `${list.length} pekerjaan${names.length ? ` • ${names.join(", ")}` : ""}`,
      });
    }
  }
  return {
    kind: "ok",
    data: {
      contract,
      today,
      canWrite: who.access.canWrite,
      canOpenToday: who.access.canWrite && started && today <= end,
      month,
      previousMonth: month > firstMonth ? shiftMonth(month, -1) : null,
      nextMonth: month < lastMonth ? shiftMonth(month, 1) : null,
      days,
    },
  };
}

function shiftMonth(month: string, by: number): string {
  const d = new Date(`${month}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + by);
  return d.toISOString().slice(0, 7);
}

function lastDay(month: string): string {
  return addDays(`${shiftMonth(month, 1)}-01`, -1);
}
