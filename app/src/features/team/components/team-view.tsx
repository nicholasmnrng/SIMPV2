import Link from "next/link";
import { redirect } from "next/navigation";
import type * as React from "react";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import {
  type MembershipState,
  PROJECT_ROLE_LABEL,
} from "@/features/identity/membership";
import { formatDateShortYear } from "@/lib/format";
import { formatEventTime } from "../history";
import {
  ADMIN_ROLES,
  PROJECT_TIMEZONES,
  type ProjectStatus,
  TEAM_LEADER_ROLES,
} from "../input";
import { loadProjectTeam, type ProjectTeam, type TeamMember } from "../team";
import { AddMemberForm } from "./add-member-form";
import { EndMemberForm } from "./end-member-form";
import { PicForm } from "./pic-form";
import { StatusForm } from "./status-form";

const PROJECT_STATUS: Record<ProjectStatus, [string, StatusTone]> = {
  draf: ["Draf", "info"],
  aktif: ["Aktif", "success"],
  arsip: ["Arsip", "neutral"],
};
const MEMBER_STATE: Record<MembershipState, [string, StatusTone]> = {
  aktif: ["Aktif", "success"],
  mendatang: ["Akan mulai", "info"],
  berakhir: ["Berakhir", "neutral"],
};

function Notice({ title, children }: { title: string; children: string }) {
  return (
    <section className="rounded-lg border bg-card px-4 py-5">
      <h1 className="text-base font-semibold">{title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{children}</p>
    </section>
  );
}

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="rounded-lg border bg-card">
      <h2 id={id} className="border-b px-4 py-2.5 text-sm font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

function period(m: TeamMember): string {
  return m.activeUntil
    ? `${formatDateShortYear(m.activeFrom)} – ${formatDateShortYear(m.activeUntil)}`
    : `Mulai ${formatDateShortYear(m.activeFrom)}`;
}

function MemberRow({ m, team }: { m: TeamMember; team: ProjectTeam }) {
  const [stateLabel, tone] = MEMBER_STATE[m.state];
  const roles = team.isAdmin ? ADMIN_ROLES : TEAM_LEADER_ROLES;
  const canEnd =
    team.canManage &&
    team.project.status !== "arsip" &&
    m.state === "aktif" &&
    m.activeUntil === null &&
    !m.isPic &&
    roles.includes(m.role);
  return (
    <li
      data-member={m.fullName}
      className="flex flex-wrap items-end justify-between gap-3 px-4 py-3"
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-semibold">{m.fullName}</p>
          <StatusBadge tone={tone}>{stateLabel}</StatusBadge>
          {m.isPic ? <StatusBadge tone="brand">PIC</StatusBadge> : null}
        </div>
        <p className="mt-0.5 text-[13px] text-muted-foreground">
          {PROJECT_ROLE_LABEL[m.role]} • {period(m)}
        </p>
      </div>
      {canEnd ? (
        <EndMemberForm
          memberId={m.id}
          memberName={m.fullName}
          today={team.today}
        />
      ) : null}
    </li>
  );
}

/** PR-04 dan AK-01: tim, PIC, status dan riwayat satu proyek. */
export async function TeamView({ code }: { code: string }) {
  const state = await loadProjectTeam(code);
  if (state.kind === "signed-out") redirect("/masuk");
  if (state.kind === "unconfigured")
    return (
      <Notice title="Layanan belum dikonfigurasi">
        Supabase lokal belum disiapkan untuk aplikasi ini.
      </Notice>
    );
  if (state.kind === "unavailable")
    return (
      <Notice title="Data tim belum dapat dimuat">
        Belum tersambung ke server. Muat ulang halaman untuk mencoba lagi.
      </Notice>
    );
  if (state.kind === "not-found")
    return (
      <Notice title="Proyek tidak ditemukan">
        Proyek ini tidak ada atau tidak ditugaskan kepada Anda.
      </Notice>
    );

  const { team } = state;
  const { project } = team;
  if (!team.canManage)
    return (
      <Notice title="Tim proyek">
        Pengelolaan tim hanya untuk Administrator dan Team Leader proyek ini.
      </Notice>
    );

  const [statusLabel, statusTone] = PROJECT_STATUS[project.status];
  const zone =
    PROJECT_TIMEZONES.find((z) => z.value === project.timezone)?.label ??
    project.timezone;
  const archived = project.status === "arsip";
  const activeIds = new Set(
    team.members.filter((m) => m.state !== "berakhir").map((m) => m.userId),
  );
  const teamInspectors = team.members
    .filter((m) => m.role === "inspector" && m.state === "aktif" && !m.isPic)
    .map((m) => ({ id: m.userId, fullName: m.fullName }));
  const inspectorIds = new Set(teamInspectors.map((p) => p.id));
  const others = team.people.filter(
    (p) => !inspectorIds.has(p.id) && p.id !== team.currentPic?.userId,
  );

  return (
    <div className="flex flex-col gap-4">
      <Link
        href="/akun"
        className="self-start text-sm font-medium text-primary underline-offset-4 hover:underline"
      >
        ← Proyek saya
      </Link>
      <section className="rounded-lg border bg-card px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-lg font-semibold">{project.name}</h1>
          <StatusBadge tone={statusTone}>{statusLabel}</StatusBadge>
        </div>
        <p className="text-sm text-muted-foreground">
          {project.code} • {zone}
        </p>
        <p className="mt-1 flex flex-wrap gap-x-4 text-sm">
          <Link
            href={`/akun/proyek/${encodeURIComponent(project.code)}/kontrak`}
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            Identitas kontrak
          </Link>
          <Link
            href={`/akun/proyek/${encodeURIComponent(project.code)}/rab`}
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            RAB
          </Link>
        </p>
      </section>

      {archived ? (
        <p
          role="note"
          className="rounded-md border bg-muted px-3 py-2 text-sm text-muted-foreground"
        >
          Proyek diarsipkan dan hanya dapat dibaca. Tim, PIC dan riwayat tetap
          tersimpan.
        </p>
      ) : null}

      <Section id="judul-pic" title="PIC proyek">
        <div className="flex flex-col gap-4 px-4 py-3">
          <p className="text-sm">
            {team.currentPic
              ? `${team.currentPic.fullName} • sejak ${formatDateShortYear(team.currentPic.activeFrom)}`
              : "Belum ada PIC aktif hari ini."}
            {team.nextPic
              ? ` Berikutnya: ${team.nextPic.fullName} mulai ${formatDateShortYear(team.nextPic.activeFrom)}.`
              : ""}
          </p>
          {archived ? null : (
            <PicForm
              projectId={project.id}
              today={team.today}
              operationId={team.operationIds.pic}
              hasPic={team.picPeriods.length > 0}
              picPeriods={team.picPeriods}
              teamInspectors={teamInspectors}
              others={others}
              openReports={team.openReports}
            />
          )}
        </div>
      </Section>

      <Section id="judul-tim" title="Tim proyek">
        {team.members.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">
            Belum ada anggota tim.
          </p>
        ) : (
          <ul className="divide-y">
            {team.members.map((m) => (
              <MemberRow key={m.id} m={m} team={team} />
            ))}
          </ul>
        )}
      </Section>

      {archived ? null : (
        <Section id="judul-tambah" title="Tambah anggota">
          <div className="px-4 py-3">
            <AddMemberForm
              projectId={project.id}
              today={team.today}
              roles={team.isAdmin ? ADMIN_ROLES : TEAM_LEADER_ROLES}
              people={team.people.filter((p) => !activeIds.has(p.id))}
            />
          </div>
        </Section>
      )}

      {team.isAdmin ? (
        <Section id="judul-status" title="Status proyek">
          <div className="px-4 py-3">
            <StatusForm
              projectId={project.id}
              status={project.status}
              operationId={team.operationIds.status}
            />
          </div>
        </Section>
      ) : null}

      <Section id="judul-riwayat" title="Riwayat perubahan">
        {team.history.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">
            Belum ada perubahan tercatat.
          </p>
        ) : (
          <ol className="divide-y">
            {team.history.map((e) => (
              <li key={e.id} className="px-4 py-3">
                <p className="text-sm font-medium">{e.summary}</p>
                {e.reason ? (
                  <p className="text-sm">Alasan: {e.reason}</p>
                ) : null}
                <p className="text-[13px] text-muted-foreground">
                  {e.actor} • {formatEventTime(e.occurredAt, project.timezone)}
                </p>
              </li>
            ))}
          </ol>
        )}
      </Section>
    </div>
  );
}
