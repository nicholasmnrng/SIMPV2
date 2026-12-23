import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { isRabOnlyProject } from "@/features/rab/data";
import { InfoPopover } from "@/components/ui/info-popover";
import { Panel } from "@/components/ui/panel";
import { buildDashboard } from "@/features/dashboard/build-dashboard";
import { DashboardSections } from "@/features/dashboard/components/dashboard-sections";
import { DelayedWork } from "@/features/dashboard/components/delayed-work";
import { ProgressSummary } from "@/features/dashboard/components/progress-summary";
import { ProjectHeader } from "@/features/dashboard/components/project-header";
import { RecentDocs } from "@/features/dashboard/components/recent-docs";
import { SCurveChart } from "@/features/dashboard/components/s-curve-chart";
import {
  findProject,
  SIM_PROJECTS,
  SIM_REFERENCE_DATE,
} from "@/features/projects/sim-data";
import { formatDateShortYear } from "@/lib/format";

export function generateStaticParams() {
  return SIM_PROJECTS.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({
  params,
}: PageProps<"/proyek/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const project = findProject(slug);
  return {
    title: project ? `Dashboard ${project.code}` : "Proyek tidak ditemukan",
  };
}

export default async function ProjectDashboardPage({
  params,
}: PageProps<"/proyek/[slug]">) {
  const { slug } = await params;
  const project = findProject(slug);
  if (!project) {
    // Proyek draf atau fixture kontrak: belum ada dashboard, arahkan ke RAB & Jadwal.
    if (isRabOnlyProject(slug)) redirect(`/proyek/${slug}/rab`);
    notFound();
  }
  const model = buildDashboard(project, SIM_REFERENCE_DATE);
  const options = SIM_PROJECTS.map(({ slug: s, code, name }) => ({
    slug: s,
    code,
    name,
  }));

  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-3 px-3 py-3 sm:gap-4 sm:px-4 lg:px-6 lg:py-4">
      <ProjectHeader model={model} projects={options} />
      <ProgressSummary model={model} />

      <DashboardSections
        slug={model.slug}
        weeklyQueue={model.queue}
        chart={
          <Panel
            title="Kurva S"
            titleId="judul-kurva-s"
            titleAddon={
              <InfoPopover subject="Kurva S">
                <p>
                  Garis navy adalah rencana kumulatif jadwal aktif. Garis oranye
                  adalah realisasi resmi dari hasil ukur mingguan yang sudah
                  disahkan.
                </p>
                <p className="mt-2">
                  Garis putus-putus adalah progres sementara dari laporan harian
                  yang disetujui setelah minggu terakhir disahkan. Angkanya
                  dapat berubah setelah validasi mingguan.
                </p>
              </InfoPopover>
            }
          >
            <SCurveChart model={model} />
          </Panel>
        }
        delayed={
          <Panel
            title="Pekerjaan terlambat"
            titleId="judul-terlambat"
            titleAddon={
              <InfoPopover subject="pekerjaan terlambat">
                Item dengan fisik {model.thresholds.itemDelayPoints} poin atau
                lebih di bawah target, dihitung dari progres{" "}
                {model.delayedBasis} per{" "}
                {formatDateShortYear(model.delayedBasisDate)}. Diurutkan menurut
                dampak terbesar terhadap progres proyek. Ambang ini usulan dan
                dapat diubah.
              </InfoPopover>
            }
          >
            <DelayedWork
              items={model.delayed}
              thresholdPoints={model.thresholds.itemDelayPoints}
            />
          </Panel>
        }
        docs={
          <Panel title="Dokumentasi terbaru" titleId="judul-dokumentasi">
            <RecentDocs docs={model.docs} />
          </Panel>
        }
      />
    </div>
  );
}
