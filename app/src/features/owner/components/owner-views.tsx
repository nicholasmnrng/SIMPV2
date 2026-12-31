import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import type * as React from "react";
import { InfoPopover } from "@/components/ui/info-popover";
import { Panel } from "@/components/ui/panel";
import { CurvePanel } from "@/features/dashboard/components/curve-panel";
import { ProgressSummary } from "@/features/dashboard/components/progress-summary";
import { ProjectMeta } from "@/features/dashboard/components/project-header";
import { RecentDocs } from "@/features/dashboard/components/recent-docs";
import { DocumentPanel } from "@/features/documents/components/document-panel";
import { ReportPreview } from "@/features/inspector/components/report-preview";
import { ReportStatusBadge } from "@/features/inspector/components/report-status";
import { ReportTabs } from "@/features/measurement/components/report-tabs";
import { stateNotice } from "@/features/rab/components/contract-views";
import { formatDateWeekday } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  loadOfficialProject,
  loadOwnerDashboard,
  type OfficialProject,
  type OwnerProject,
} from "../official-data";
import { loadApprovedReport } from "../report";

const RECENT = 5;
const linkClass =
  "inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline";

export const ownerBase = (p: Pick<OwnerProject, "code">) =>
  `/akun/proyek/${encodeURIComponent(p.code)}`;

/** Hanya halaman yang boleh dibuka Owner (PRD 03, UX-03). */
export function OwnerHeader({
  project,
  current,
}: {
  project: OwnerProject;
  current: "dashboard" | "laporan" | "dokumen";
}) {
  const base = ownerBase(project);
  const tab = (href: string, label: string, active: boolean) => (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "px-1 pb-1 text-sm",
        active
          ? "border-b-2 border-brand font-semibold"
          : "font-medium text-primary underline-offset-4 hover:underline",
      )}
    >
      {label}
    </Link>
  );
  return (
    <header className="flex flex-col gap-2">
      <h1 className="text-lg font-semibold">{project.name}</h1>
      <nav aria-label="Bagian proyek" className="flex flex-wrap gap-4 border-b">
        {tab("/akun", "← Proyek saya", false)}
        {tab(`${base}/dashboard`, "Ringkasan resmi", current === "dashboard")}
        {tab(`${base}/laporan`, "Laporan", current === "laporan")}
        {tab(`${base}/dokumen`, "Dokumen", current === "dokumen")}
      </nav>
    </header>
  );
}

export function OwnerNote({
  project,
  current,
  children,
}: {
  project: OwnerProject;
  current: "dashboard" | "laporan" | "dokumen";
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4">
      <OwnerHeader project={project} current={current} />
      <p role="note" className="text-sm text-muted-foreground">
        {children}
      </p>
    </div>
  );
}

export const OWNER_NOT_STARTED =
  "Proyek belum berjalan. Hasil resmi tampil setelah proyek diaktifkan.";

function ReportLinks({
  reports,
  base,
}: {
  reports: OfficialProject["reports"];
  base: string;
}) {
  if (!reports.length)
    return (
      <p className="px-4 py-5 text-sm text-muted-foreground">
        Belum ada laporan yang disetujui.
      </p>
    );
  return (
    <ul className="divide-y" aria-label="Laporan harian disetujui">
      {reports.map((r) => (
        <li key={r.date}>
          <Link
            href={`${base}/laporan/${r.date}`}
            className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 px-4 py-2 text-sm hover:bg-accent"
          >
            <span className="font-medium">{formatDateWeekday(r.date)}</span>
            <span className="tabular text-muted-foreground">{r.number}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Ringkasan resmi Owner: tanpa angka sementara, antrean dan catatan internal. */
export async function OwnerDashboardView({ code }: { code: string }) {
  const state = await loadOwnerDashboard(code);
  if (state.kind === "not-started")
    return (
      <OwnerNote project={state.project} current="dashboard">
        {OWNER_NOT_STARTED}
      </OwnerNote>
    );
  if (state.kind !== "ok") return stateNotice(state.kind);
  const { official, model } = state.data;
  const base = ownerBase(official.project);
  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      <div className="flex flex-col gap-2">
        <OwnerHeader project={official.project} current="dashboard" />
        <ProjectMeta model={model} />
      </div>
      <ProgressSummary model={model} queue={[]} audience="owner" />
      <div className="grid gap-3 sm:gap-4 lg:grid-cols-3 lg:items-start">
        <div className="min-w-0 lg:col-span-2 lg:row-span-2">
          <CurvePanel model={model} officialOnly />
        </div>
        <Panel
          title="Laporan harian disetujui"
          titleId="judul-laporan-owner"
          titleAddon={
            <InfoPopover subject="laporan disetujui">
              Hanya laporan yang sudah disetujui Team Leader.
            </InfoPopover>
          }
        >
          <ReportLinks
            reports={official.reports.slice(0, RECENT)}
            base={base}
          />
          {official.reports.length > RECENT ? (
            <div className="border-t px-4">
              <Link href={`${base}/laporan`} className={linkClass}>
                Semua laporan ({official.reports.length})
                <ChevronRight aria-hidden className="size-4" />
              </Link>
            </div>
          ) : null}
        </Panel>
        <Panel title="Dokumentasi disetujui" titleId="judul-dokumentasi">
          <RecentDocs docs={model.docs} />
        </Panel>
      </div>
    </div>
  );
}

/** Laporan → Harian untuk Owner. */
export async function OwnerReportsView({ code }: { code: string }) {
  const state = await loadOfficialProject(code);
  if (state.kind === "not-started")
    return (
      <OwnerNote project={state.project} current="laporan">
        {OWNER_NOT_STARTED}
      </OwnerNote>
    );
  if (state.kind !== "ok") return stateNotice(state.kind);
  const { project, reports } = state.data;
  return (
    <div className="flex flex-col gap-4">
      <OwnerHeader project={project} current="laporan" />
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        <ReportTabs base={`${ownerBase(project)}/laporan`} current="harian" />
        <Panel title="Laporan harian disetujui" titleId="judul-laporan-owner">
          <ReportLinks reports={reports} base={ownerBase(project)} />
        </Panel>
      </div>
    </div>
  );
}

/** Satu laporan harian yang disetujui, tanpa riwayat pemeriksaan internal. */
export async function OwnerDayView({
  code,
  date,
}: {
  code: string;
  date: string;
}) {
  const state = await loadApprovedReport(code, date);
  if (state.kind === "not-started" || state.kind === "not-approved")
    return (
      <OwnerNote project={state.project} current="laporan">
        Laporan tanggal ini belum disetujui sehingga belum dapat dilihat.
      </OwnerNote>
    );
  if (state.kind !== "ok") return stateNotice(state.kind);
  const { project, report, context } = state.data;
  return (
    <div className="mx-auto w-full max-w-3xl">
      <Link href={`${ownerBase(project)}/laporan`} className={linkClass}>
        <ChevronLeft aria-hidden className="size-4" />
        Laporan harian
      </Link>
      <div className="mb-4 flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-semibold tracking-tight">
            Laporan {report.number}
          </h1>
          <ReportStatusBadge status={report.status} />
        </div>
        <p className="text-sm text-muted-foreground">
          {formatDateWeekday(report.date)} • {project.name}
        </p>
      </div>
      <div className="rounded-lg border bg-card px-4 py-1">
        <ReportPreview report={report} context={context} />
      </div>
      <DocumentPanel code={code} kind="harian" period={date} />
    </div>
  );
}
