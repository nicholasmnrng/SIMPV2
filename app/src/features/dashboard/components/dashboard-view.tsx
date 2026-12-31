import { CircleCheck } from "lucide-react";
import Link from "next/link";
import type * as React from "react";
import { InfoPopover } from "@/components/ui/info-popover";
import { Panel } from "@/components/ui/panel";
import { loadAccount } from "@/features/identity/account";
import { InspectorDashboard } from "@/features/inspector/components/inspector-dashboard";
import { OwnerDashboardView } from "@/features/owner/components/owner-views";
import { Header, stateNotice } from "@/features/rab/components/contract-views";
import type { ContractData } from "@/features/rab/contract";
import { formatDateShortYear } from "@/lib/format";
import { loadTeamDashboard } from "../load";
import type { ReportedIssue } from "../project-dashboard";
import { dashboardRole, isTechnicalReviewer } from "../role-view";
import { CurvePanel } from "./curve-panel";
import { DashboardSections } from "./dashboard-sections";
import { DelayedWork } from "./delayed-work";
import { ProgressSummary } from "./progress-summary";
import { ProjectMeta } from "./project-header";
import { RecentDocs } from "./recent-docs";
import { TechnicalReview } from "./technical-review";

const ISSUES = 5;

/** Proyek Saya → dashboard sesuai peran. */
export async function DashboardView({ code }: { code: string }) {
  const state = await loadAccount();
  if (state.kind !== "signed-in") return stateNotice(state.kind);
  const project = state.account.projects.find((p) => p.code === code);
  if (!project) return stateNotice("not-found");
  switch (dashboardRole(state.account.isAdmin, project.roles)) {
    case "inspector":
      return <InspectorDashboard code={code} />;
    case "owner":
      return <OwnerDashboardView code={code} />;
    default:
      return (
        <TeamDashboardView
          code={code}
          technical={isTechnicalReviewer(state.account.isAdmin, project.roles)}
        />
      );
  }
}

function Issues({
  issues,
  base,
}: {
  issues: readonly ReportedIssue[];
  base: string;
}) {
  if (!issues.length)
    return (
      <p className="flex items-center gap-2 px-4 py-5 text-sm text-muted-foreground">
        <CircleCheck aria-hidden className="size-5 text-success" />
        Tidak ada masalah terbuka.
      </p>
    );
  return (
    <>
      <ul className="divide-y">
        {issues.slice(0, ISSUES).map((i) => (
          <li key={`${i.date}-${i.problem}-${i.location}`}>
            <Link
              href={`${base}/${i.date}`}
              className="block min-h-11 px-4 py-2.5 text-sm hover:bg-accent"
            >
              <span className="block font-medium">{i.problem}</span>
              <span className="block text-[13px] text-muted-foreground">
                {[i.location, `dicatat ${formatDateShortYear(i.date)}`]
                  .filter(Boolean)
                  .join(" • ")}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {issues.length > ISSUES ? (
        <p className="border-t px-4 py-2 text-[13px] text-muted-foreground">
          {issues.length - ISSUES} masalah lain ada di laporan harian.
        </p>
      ) : null}
    </>
  );
}

/** Proyek yang belum memiliki kontrak berjalan: arahkan ke persiapannya. */
function NotStarted({ contract }: { contract: ContractData }) {
  const base = `/akun/proyek/${encodeURIComponent(contract.project.code)}`;
  return (
    <section
      aria-labelledby="judul-persiapan"
      className="max-w-3xl rounded-lg border bg-card px-4 py-5"
    >
      <h2 id="judul-persiapan" className="text-base font-semibold">
        Proyek belum berjalan
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Progres dan Kurva S tampil setelah kontrak, RAB, jadwal dan tim lengkap
        lalu proyek diaktifkan.
      </p>
      <ul className="mt-2 flex flex-wrap gap-x-5">
        {(
          [
            [`${base}/kontrak`, "Lengkapi identitas kontrak"],
            [`${base}/rab`, "Buka RAB"],
            [`${base}/jadwal`, "Buka jadwal"],
          ] as const
        ).map(([href, label]) => (
          <li key={href}>
            <Link
              href={href}
              className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

async function TeamDashboardView({
  code,
  technical,
}: {
  code: string;
  technical: boolean;
}) {
  const state = await loadTeamDashboard(code, { withNotes: technical });
  if (state.kind === "not-started")
    return (
      <div className="flex flex-col gap-4">
        <Header d={state.contract} current="dashboard" />
        <NotStarted contract={state.contract} />
      </div>
    );
  if (state.kind !== "ok") return stateNotice(state.kind);
  const { overview, model, issues, notes } = state.data;
  // Pengesahan mingguan bukan tugas Engineer (PRD 03).
  const queue = technical
    ? model.queue.filter((q) => q.kind === "harian")
    : model.queue;
  const base = `/akun/proyek/${encodeURIComponent(model.code)}/laporan`;
  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      <div className="flex flex-col gap-2">
        <Header d={overview.contract} current="dashboard" />
        <ProjectMeta model={model} showCode={false} />
      </div>
      <ProgressSummary model={model} queue={queue} />
      <DashboardSections
        slug={model.slug}
        queue={queue}
        review={
          technical ? (
            <TechnicalReview
              queue={queue}
              notes={notes}
              slug={model.slug}
              base={base}
            />
          ) : undefined
        }
        chart={<CurvePanel model={model} />}
        delayed={
          <Panel
            title="Pekerjaan terlambat"
            titleId="judul-terlambat"
            titleAddon={
              <InfoPopover subject="pekerjaan terlambat">
                Pekerjaan dengan fisik {model.thresholds.itemDelayPoints} poin
                atau lebih di bawah target pada tanggal tutup resmi terakhir.
                Diurutkan menurut dampak terbesar terhadap progres proyek.
                Ambang ini usulan dan dapat diubah.
              </InfoPopover>
            }
          >
            {model.official ? (
              <DelayedWork
                items={model.delayed}
                thresholdPoints={model.thresholds.itemDelayPoints}
              />
            ) : (
              <EmptyText>
                Dihitung setelah hasil ukur mingguan pertama disahkan.
              </EmptyText>
            )}
          </Panel>
        }
        docs={
          <div className="flex flex-col gap-3 sm:gap-4">
            <Panel
              title="Masalah terbuka"
              titleId="judul-masalah"
              titleAddon={
                <InfoPopover subject="masalah terbuka">
                  Dari laporan harian yang disetujui. Masalah hilang dari daftar
                  setelah dicatat lagi dengan uraian dan lokasi yang sama dan
                  berstatus Selesai.
                </InfoPopover>
              }
            >
              <Issues issues={issues} base={base} />
            </Panel>
            <Panel title="Dokumentasi terbaru" titleId="judul-dokumentasi">
              <RecentDocs docs={model.docs} />
            </Panel>
          </div>
        }
      />
    </div>
  );
}

const EmptyText = ({ children }: { children: React.ReactNode }) => (
  <p className="px-4 py-5 text-sm text-muted-foreground">{children}</p>
);
