import "server-only";
import { randomUUID } from "node:crypto";
import {
  membershipState,
  type MembershipState,
  type ProjectRole,
  todayInZone,
} from "@/features/identity/membership";
import { createSupabaseServerClient } from "@/shared/supabase/server";
import { describeEvent, type TeamEvent } from "./history";
import type { ProjectStatus } from "./input";
import type { PicPeriod } from "./pic";

export interface TeamMember {
  id: string;
  userId: string;
  fullName: string;
  role: ProjectRole;
  isPic: boolean;
  activeFrom: string;
  activeUntil: string | null;
  state: MembershipState;
}

export interface ProjectTeam {
  project: {
    id: string;
    code: string;
    name: string;
    status: ProjectStatus;
    timezone: string;
  };
  today: string;
  isAdmin: boolean;
  /** Administrator atau Team Leader aktif: boleh mengelola tim. */
  canManage: boolean;
  members: TeamMember[];
  currentPic: TeamMember | null;
  nextPic: TeamMember | null;
  picPeriods: PicPeriod[];
  people: { id: string; fullName: string }[];
  /** Tanggal laporan yang masih terbuka dan ikut beralih ke PIC baru (AK-01). */
  openReports: { date: string; isRevision: boolean }[];
  history: TeamEvent[];
  /** ID operasi baru per tampilan formulir (anti kirim ganda). */
  operationIds: { pic: string; status: string };
}

export type TeamState =
  | { kind: "unconfigured" }
  | { kind: "signed-out" }
  | { kind: "not-found" }
  | { kind: "unavailable" }
  | { kind: "ok"; team: ProjectTeam };

const STATE_ORDER: Record<MembershipState, number> = {
  aktif: 0,
  mendatang: 1,
  berakhir: 2,
};
const ROLE_ORDER: Record<ProjectRole, number> = {
  team_leader: 0,
  inspector: 1,
  engineer: 2,
  owner: 3,
};

/**
 * Proyek, tim, calon anggota dan riwayat perubahan. Visibilitas diatur RLS:
 * proyek yang tidak boleh dilihat tampil sebagai tidak ditemukan.
 */
export async function loadProjectTeam(code: string): Promise<TeamState> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { kind: "unconfigured" };
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { kind: "signed-out" };
  const userId = auth.user.id;

  const project = await supabase
    .from("projects")
    .select("id, code, name, status, timezone")
    .eq("code", code)
    .maybeSingle();
  if (project.error) {
    console.error("team.load.project", project.error.code);
    return { kind: "unavailable" };
  }
  if (!project.data) return { kind: "not-found" };
  const p = project.data;
  const today = todayInZone(p.timezone);

  const [profile, members, history, open] = await Promise.all([
    supabase.from("profiles").select("is_admin").eq("id", userId).maybeSingle(),
    supabase
      .from("project_members")
      .select(
        "id, user_id, role, is_pic, active_from, active_until, profile:profiles!project_members_user_id_fkey(full_name)",
      )
      .eq("project_id", p.id)
      .order("active_from"),
    supabase
      .from("audit_events")
      .select("id, operation, reason, occurred_at, changes")
      .eq("project_id", p.id)
      // Riwayat laporan dan hasil ukur tampil di halamannya, bukan di riwayat tim.
      .not("operation", "like", "report.%")
      .not("operation", "like", "measurement.%")
      .order("occurred_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(20),
    supabase
      .from("daily_revisions")
      .select(
        "revision_no, report:daily_reports!daily_revisions_report_id_project_id_fkey(report_date)",
      )
      .eq("project_id", p.id)
      .in("status", ["draf", "perlu-revisi"])
      .is("closed_as", null),
  ]);
  if (profile.error || members.error || history.error || open.error) {
    console.error("team.load", {
      profile: profile.error?.code,
      members: members.error?.code,
      history: history.error?.code,
      open: open.error?.code,
    });
    return { kind: "unavailable" };
  }

  const team: TeamMember[] = members.data
    .map((m) => ({
      id: m.id,
      userId: m.user_id,
      fullName: m.profile?.full_name ?? "Nama tidak tersedia",
      role: m.role,
      isPic: m.is_pic,
      activeFrom: m.active_from,
      activeUntil: m.active_until,
      state: membershipState(m, today),
    }))
    .sort(
      (a, b) =>
        STATE_ORDER[a.state] - STATE_ORDER[b.state] ||
        ROLE_ORDER[a.role] - ROLE_ORDER[b.role] ||
        Number(b.isPic) - Number(a.isPic) ||
        a.fullName.localeCompare(b.fullName, "id"),
    );

  const isAdmin = profile.data?.is_admin ?? false;
  const canManage =
    isAdmin ||
    team.some(
      (m) =>
        m.userId === userId && m.role === "team_leader" && m.state === "aktif",
    );

  let people: ProjectTeam["people"] = [];
  if (canManage) {
    const list = await supabase.rpc("list_assignable_people", {
      p_project: p.id,
    });
    if (list.error) {
      console.error("team.load.people", list.error.code);
      return { kind: "unavailable" };
    }
    people = list.data.map((x) => ({ id: x.id, fullName: x.full_name }));
  }

  const pics = team.filter((m) => m.isPic);
  return {
    kind: "ok",
    team: {
      project: p,
      today,
      isAdmin,
      canManage,
      members: team,
      currentPic: pics.find((m) => m.state === "aktif") ?? null,
      nextPic:
        pics
          .filter((m) => m.state === "mendatang")
          .sort((a, b) => a.activeFrom.localeCompare(b.activeFrom))[0] ?? null,
      picPeriods: pics.map((m) => ({
        id: m.id,
        active_from: m.activeFrom,
        active_until: m.activeUntil,
      })),
      people,
      openReports: open.data
        .map((r) => ({
          date: r.report.report_date,
          isRevision: r.revision_no > 0,
        }))
        .sort((a, b) => a.date.localeCompare(b.date)),
      history: history.data.map(describeEvent),
      operationIds: { pic: randomUUID(), status: randomUUID() },
    },
  };
}

/** Boleh membuka pengelolaan tim: Administrator atau Team Leader aktif. */
export async function canManageTeam(projectId: string): Promise<boolean> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return false;
  const [admin, leader] = await Promise.all([
    supabase.rpc("is_admin"),
    supabase.rpc("has_project_role", {
      p_project: projectId,
      p_roles: ["team_leader"],
    }),
  ]);
  return admin.data === true || leader.data === true;
}
