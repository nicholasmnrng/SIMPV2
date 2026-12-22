import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { InfoPopover } from "@/components/ui/info-popover";
import { Panel } from "@/components/ui/panel";
import { buildDashboard } from "@/features/dashboard/build-dashboard";
import { DelayedWork } from "@/features/dashboard/components/delayed-work";
import { ProgressSummary } from "@/features/dashboard/components/progress-summary";
import { ProjectHeader } from "@/features/dashboard/components/project-header";
import { RecentDocs } from "@/features/dashboard/components/recent-docs";
import { ReviewQueue } from "@/features/dashboard/components/review-queue";
import { SCurveChart } from "@/features/dashboard/components/s-curve-chart";
import {
  findProject,
  SIM_PROJECTS,
  SIM_REFERENCE_DATE,
} from "@/features/projects/sim-data";
import { formatDateShortYear } from "@/lib/format";
import { cn } from "@/lib/utils";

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
  if (!project) notFound();
  const model = buildDashboard(project, SIM_REFERENCE_DATE);
  const hasQueue = model.queue.length > 0;
  const options = SIM_PROJECTS.map(({ slug: s, code, name }) => ({
    slug: s,
    code,
    name,
  }));

  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-3 px-3 py-3 sm:gap-4 sm:px-4 lg:px-6 lg:py-4">
      <ProjectHeader model={model} projects={options} />
      <ProgressSummary model={model} />

      {/* Urutan DOM = urutan HP. Di laptop grid menempatkan Kurva S di 2/3 kiri. */}
      <div className="grid gap-3 sm:gap-4 lg:grid-cols-3 lg:items-start">
        {hasQueue ? (
          <Panel
            id="antrean"
            title="Periksa laporan"
            titleId="judul-antrean"
            titleAddon={
              <span className="tabular rounded-full bg-primary px-2 text-[12px] leading-5 font-semibold text-primary-foreground">
                {model.queue.length}
              </span>
            }
            className="scroll-mt-20 lg:col-start-3 lg:row-start-1"
          >
            <ReviewQueue entries={model.queue} />
          </Panel>
        ) : null}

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
                yang disetujui setelah minggu terakhir disahkan. Angkanya dapat
                berubah setelah validasi mingguan.
              </p>
            </InfoPopover>
          }
          className={cn(
            "lg:row-start-1",
            hasQueue ? "lg:col-span-2 lg:col-start-1" : "lg:col-span-3",
          )}
        >
          <SCurveChart model={model} />
        </Panel>

        <Panel
          title="Pekerjaan terlambat"
          titleId="judul-terlambat"
          titleAddon={
            <InfoPopover subject="pekerjaan terlambat">
              Item dengan fisik {model.thresholds.itemDelayPoints} poin atau
              lebih di bawah target, dihitung dari progres {model.delayedBasis}{" "}
              per {formatDateShortYear(model.delayedBasisDate)}. Diurutkan
              menurut dampak terbesar terhadap progres proyek. Ambang ini usulan
              dan dapat diubah.
            </InfoPopover>
          }
          className="lg:col-span-2 lg:col-start-1 lg:row-start-2"
        >
          <DelayedWork
            items={model.delayed}
            thresholdPoints={model.thresholds.itemDelayPoints}
          />
        </Panel>

        <Panel
          title="Dokumentasi terbaru"
          titleId="judul-dokumentasi"
          className="lg:col-start-3 lg:row-start-2"
        >
          <RecentDocs docs={model.docs} />
        </Panel>
      </div>
    </div>
  );
}
