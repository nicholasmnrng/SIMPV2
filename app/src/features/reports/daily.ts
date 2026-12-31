import "server-only";
import { randomUUID } from "node:crypto";
import { isActiveOn, todayInZone } from "@/features/identity/membership";
import { addDays, daysBetween } from "@/features/progress/calc";
import {
  type ContractData,
  type ContractState,
  loadContract,
} from "@/features/rab/contract";
import { isRequiredDay } from "@/features/measurement/periods";
import { itemPaths } from "@/features/rab/paths";
import { isIsoDate } from "@/shared/form-state";
import { createSupabaseServerClient } from "@/shared/supabase/server";
import { toDailyReport } from "./content";
import type { ReportSnapshot } from "./sync";
import type {
  DailyReport,
  DailyStatus,
  ItemContext,
  ReportContext,
} from "./types";
import { loadTasks, type ReportTask } from "./tasks";
import { currentVersion, type ReportVersion } from "./versions";

type Supabase = NonNullable<
  Awaited<ReturnType<typeof createSupabaseServerClient>>
>;

export const PHOTO_BUCKET = "laporan-foto";
/** Tautan foto privat berlaku satu jam; hak dibaca ulang setiap dibuat. */
const PHOTO_URL_SECONDS = 3600;

const REPORT_SELECT = `
  id, report_date, report_no, approved_revision_id,
  revisions:daily_revisions!daily_revisions_report_id_project_id_fkey (
    id, revision_no, status, closed_as, closed_reason, revision_reason,
    submitted_at, submitted_by, submitted_name, decided_at, decided_name,
    self_approval_reason, updated_at
  )
` as const;

const CONTENT_SELECT = `
  recap_version, condition, condition_reason,
  work_start, work_end, has_material, has_issue, notes,
  daily_contributions (
    id, work_item_id, author_id, author_name, location, description,
    volume::text, version, created_at,
    daily_photos (
      id, path, name, caption, created_at,
      latitude, longitude, accuracy_m, location_source
    )
  ),
  daily_workforce (role_id, headcount),
  daily_weather (period, condition, start_time, end_time),
  daily_materials (position, name, quantity::text, unit, status, reason),
  daily_issues (position, problem, location, impact, solution, status),
  daily_notes (id, author_name, body, created_at)
` as const;

export interface ReportNote {
  id: string;
  author: string;
  body: string;
  at: string;
}

export interface LoadedReport extends ReportSnapshot {
  reportId: string;
  submittedBy: string | null;
  /** Terbaru lebih dulu. */
  versions: ReportVersion[];
  notes: ReportNote[];
}

/** Tautan foto privat; path tanpa hak baca tidak ikut. */
export async function signPhotos(
  supabase: Supabase,
  paths: readonly string[],
): Promise<Map<string, string>> {
  const urls = new Map<string, string>();
  if (!paths.length) return urls;
  const signed = await supabase.storage
    .from(PHOTO_BUCKET)
    .createSignedUrls([...paths], PHOTO_URL_SECONDS);
  if (signed.error) console.error("report.photos", signed.error.name);
  for (const u of signed.data ?? [])
    if (u.path && u.signedUrl) urls.set(u.path, u.signedUrl);
  return urls;
}

/**
 * Laporan satu tanggal; null = belum dibuat, undefined = gagal dimuat. Tanpa
 * `versionNo`: revisi terbuka, atau versi berlaku bila tidak ada.
 */
export async function loadSnapshot(
  supabase: Supabase,
  project: { id: string; code: string },
  date: string,
  paths: ReadonlyMap<string, string>,
  pic: string,
  versionNo?: number,
): Promise<LoadedReport | null | undefined> {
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
  if (!data) return null;
  const versions = data.revisions
    .map((r): ReportVersion => ({
      id: r.id,
      no: r.revision_no,
      status: r.status,
      closedAs: r.closed_as as ReportVersion["closedAs"],
      closedReason: r.closed_reason,
      inUse: r.id === data.approved_revision_id,
      reason: r.revision_reason,
      submittedAt: r.submitted_at,
      submittedBy: r.submitted_name,
      decidedAt: r.decided_at,
      decidedBy: r.decided_name,
      selfApprovalReason: r.self_approval_reason,
    }))
    .sort((a, b) => b.no - a.no);
  const chosen =
    versionNo === undefined
      ? currentVersion(versions)
      : versions.find((v) => v.no === versionNo);
  const meta = data.revisions.find((r) => r.id === chosen?.id);
  if (!meta) return null;
  const content = await supabase
    .from("daily_revisions")
    .select(CONTENT_SELECT)
    .eq("id", meta.id)
    .single();
  if (content.error) {
    console.error("report.load.content", content.error.code);
    return undefined;
  }
  const rev = content.data;

  const contributions = rev.daily_contributions
    .slice()
    .sort(
      (a, b) =>
        a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id),
    );
  const photoPaths = contributions.flatMap((c) =>
    c.daily_photos.map((p) => p.path),
  );
  const urls = await signPhotos(supabase, photoPaths);
  const report = toDailyReport(
    project.code,
    {
      id: data.id,
      date: data.report_date,
      no: data.report_no,
      status: meta.status,
      pic,
      revisionReason: meta.revision_reason,
      revisionNo: meta.revision_no,
      submittedAt: meta.submitted_at,
      updatedAt: meta.updated_at,
    },
    rev,
    paths,
    urls,
  );
  return {
    reportId: data.id,
    report,
    revisionId: meta.id,
    submittedBy: meta.submitted_by,
    versions,
    notes: rev.daily_notes
      .map((n) => ({
        id: n.id,
        author: n.author_name,
        body: n.body,
        at: n.created_at,
      }))
      .sort((a, b) => a.at.localeCompare(b.at)),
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
  /** Memutuskan: setujui, minta, buka dan batalkan revisi. */
  isTeamLeader: boolean;
  /** Boleh memberi catatan pada laporan yang menunggu (opsional). */
  isEngineer: boolean;
}

export interface ReportHistoryRow {
  id: number;
  text: string;
  reason: string | null;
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
  snapshot: LoadedReport | null;
  /** Membuka versi lama atau versi yang bukan giliran sekarang: hanya baca. */
  viewingOld: boolean;
  /** K1: pengguna ini mengirim atau mencatat pekerjaan pada versi ini. */
  ownReport: boolean;
  /** ID catatan Engineer berikutnya; kirim ulang tidak menggandakan catatan. */
  noteId: string;
  previous: DailyReport | null;
  history: ReportHistoryRow[];
}

export type NotOk = Exclude<ContractState, { kind: "ok" }>;

async function loadAccess(supabase: Supabase, contract: ContractData) {
  const { data: auth } = await supabase.auth.getUser();
  const userId = auth.user?.id ?? "";
  const role = (p_roles: ("team_leader" | "inspector" | "engineer")[]) =>
    supabase.rpc("has_project_role", {
      p_project: contract.project.id,
      p_roles,
    });
  const [keeper, leader, inspector, engineer, profile, members] =
    await Promise.all([
      supabase.rpc("is_report_keeper", { p_project: contract.project.id }),
      role(["team_leader"]),
      role(["inspector"]),
      role(["engineer"]),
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
  const failed =
    keeper.error ??
    leader.error ??
    inspector.error ??
    engineer.error ??
    profile.error ??
    members.error;
  if (failed) {
    console.error("report.access", failed.code);
    return null;
  }
  const active = contract.project.status === "aktif";
  const access: ReportAccess = {
    userId,
    userName: profile.data?.full_name ?? "Pengguna",
    canWrite: active && (leader.data === true || inspector.data === true),
    isKeeper: active && keeper.data === true,
    isTeamLeader: active && leader.data === true,
    isEngineer: active && engineer.data === true,
  };
  return { access, members: members.data ?? [] };
}

export async function loadReportPage(
  code: string,
  date: string,
  versionNo?: number,
): Promise<NotOk | { kind: "ok"; data: ReportPage }> {
  if (!isIsoDate(date)) return { kind: "not-found" };
  // Laporan lama tetap memakai versi kontraknya (CC-06).
  const state = await loadContract(code, { reportDate: date });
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
    loadSnapshot(supabase, project, date, paths, picOn(today), versionNo),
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
  const viewingOld = Boolean(
    found && currentVersion(found.versions)?.id !== found.revisionId,
  );
  const open =
    !viewingOld &&
    (found?.report.status === "draf" ||
      found?.report.status === "perlu-revisi");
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
        .select("id, operation, reason, occurred_at, changes")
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
      viewingOld,
      noteId: randomUUID(),
      ownReport: Boolean(
        found &&
        who.access.userId &&
        (found.submittedBy === who.access.userId ||
          Object.values(found.contributions).some(
            (c) => c.authorId === who.access.userId,
          )),
      ),
      previous: previous?.report ?? null,
      history: (events?.data ?? []).map((e) => ({
        id: e.id,
        text: historyText(e.operation, e.changes),
        reason: e.reason,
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

export function historyText(operation: string, changes: unknown): string {
  const raw = (k: string): unknown =>
    typeof changes === "object" && changes !== null
      ? Reflect.get(changes, k)
      : null;
  const get = (k: string) => {
    const v = raw(k);
    return typeof v === "string" ? v : "";
  };
  const actor = get("actor_name") || "Sistem";
  switch (operation) {
    case "report.create":
      return `${actor} membuat laporan`;
    case "report.submit":
      return Number(raw("revision_no")) > 0
        ? `${actor} mengirim ulang laporan`
        : `${actor} mengirim laporan`;
    case "report.approve":
      return raw("self_approval") === true
        ? `${actor} menyetujui laporan yang juga dikerjakannya`
        : `${actor} menyetujui laporan`;
    case "report.revision_request":
      return `${actor} meminta revisi`;
    case "report.revision_open":
      return `${actor} membuka revisi atas laporan yang disetujui`;
    case "report.revision_cancel":
      return `${actor} membatalkan revisi`;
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
  /** Versi yang berlaku bila sudah ada, selain itu versi yang berjalan. */
  status: DailyStatus | "belum-dibuat";
  summary: string;
  /** Label revisi (LH-11): nomor versi terbaru dan revisi yang masih terbuka. */
  revisionLabel: string | null;
  /** Lebih dari satu versi: tombol Riwayat ditampilkan. */
  hasVersions: boolean;
  /** Hari Minggu tanpa laporan: tidak wajib diisi (K2). */
  optional: boolean;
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
  tasks: ReportTask[];
}

const NIL_LABEL: Record<string, string> = {
  libur: "Libur",
  "tidak-ada-kegiatan": "Tidak ada kegiatan",
  dihentikan: "Dihentikan sementara",
};

const REVISION_STATE: Record<DailyStatus, string> = {
  draf: "sedang diisi",
  "perlu-revisi": "perlu diperbaiki",
  "menunggu-persetujuan": "menunggu persetujuan",
  disetujui: "",
};

const DAY_SELECT =
  "report_date, approved_revision_id, revisions:daily_revisions!daily_revisions_report_id_project_id_fkey(id, revision_no, status, closed_as, condition, daily_contributions(author_name))" as const;

interface DayRow {
  report_date: string;
  approved_revision_id: string | null;
  revisions: {
    id: string;
    revision_no: number;
    status: DailyStatus;
    closed_as: string | null;
    condition: string | null;
    daily_contributions: { author_name: string }[];
  }[];
}

/** Ringkasan satu laporan; null bila belum memiliki versi yang berjalan. */
function toReportDay(row: DayRow): ReportDay | null {
  const versions = row.revisions.map((r) => ({
    ...r,
    no: r.revision_no,
    closedAs: r.closed_as,
  }));
  const current = currentVersion(versions);
  const rev =
    versions.find((r) => r.id === row.approved_revision_id) ?? current;
  if (!rev || !current) return null;
  const list = rev.daily_contributions;
  const names = [...new Set(list.map((c) => c.author_name))];
  return {
    date: row.report_date,
    status: rev.status,
    summary:
      NIL_LABEL[rev.condition ?? ""] ??
      `${list.length} pekerjaan${names.length ? ` • ${names.join(", ")}` : ""}`,
    revisionLabel:
      current.id !== rev.id
        ? `Revisi ${current.no} ${REVISION_STATE[current.status]}`
        : rev.no > 0
          ? `Revisi ${rev.no}`
          : null,
    hasVersions: versions.length > 1,
    optional: false,
  };
}

const RECENT_REPORTS = 5;

export interface ReportSummary {
  /** Jumlah laporan per status; "belum-dibuat" hanya menghitung hari wajib. */
  counts: Record<ReportDay["status"], number>;
  recent: ReportDay[];
}

/** Ringkasan laporan seluruh masa pelaksanaan; null = gagal dimuat. */
export async function loadReportSummary(
  supabase: Supabase,
  { project, identity }: ContractData,
  today: string,
): Promise<ReportSummary | null> {
  const [all, latest] = await Promise.all([
    supabase
      .from("daily_reports")
      .select(
        "report_date, approved_revision_id, revisions:daily_revisions!daily_revisions_report_id_project_id_fkey(status, closed_as)",
      )
      .eq("project_id", project.id),
    supabase
      .from("daily_reports")
      .select(DAY_SELECT)
      .eq("project_id", project.id)
      .order("report_date", { ascending: false })
      .limit(RECENT_REPORTS),
  ]);
  if (all.error || latest.error) {
    console.error("report.summary", all.error?.code, latest.error?.code);
    return null;
  }
  const counts: ReportSummary["counts"] = {
    "belum-dibuat": 0,
    draf: 0,
    "menunggu-persetujuan": 0,
    "perlu-revisi": 0,
    disetujui: 0,
  };
  const have = new Set<string>();
  for (const r of all.data) {
    have.add(r.report_date);
    // Laporan yang sedang direvisi tetap terhitung disetujui, seperti di daftar.
    const status = r.approved_revision_id
      ? "disetujui"
      : r.revisions.find((v) => v.closed_as === null)?.status;
    if (status) counts[status]++;
  }
  const last = identity.endDate < today ? identity.endDate : today;
  if (identity.startDate)
    for (let d = identity.startDate; d <= last; d = addDays(d, 1))
      if (isRequiredDay(d) && !have.has(d)) counts["belum-dibuat"]++;
  return { counts, recent: latest.data.flatMap((r) => toReportDay(r) ?? []) };
}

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
      .select(DAY_SELECT)
      .eq("project_id", contract.project.id)
      .gte("report_date", from)
      .lte("report_date", to);
    if (error) {
      console.error("report.month", error.code);
      return { kind: "unavailable" };
    }
    const byDate = new Map(data.map((r) => [r.report_date, r]));
    for (let d = to; d >= from; d = addDays(d, -1)) {
      const found = byDate.get(d);
      days.push(
        (found && toReportDay(found)) ?? {
          date: d,
          status: "belum-dibuat",
          summary: "",
          revisionLabel: null,
          hasVersions: false,
          optional: !isRequiredDay(d),
        },
      );
    }
  }
  const tasks =
    started && contract.project.status === "aktif"
      ? await loadTasks(
          supabase,
          contract.project.id,
          {
            toFill: who.access.isKeeper && !who.access.isTeamLeader,
            toRevise: who.access.isKeeper,
            toApprove: who.access.isTeamLeader || who.access.isEngineer,
          },
          { from: start, to: last },
        )
      : [];
  if (!tasks) return { kind: "unavailable" };
  return {
    kind: "ok",
    data: {
      contract,
      today,
      tasks,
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
