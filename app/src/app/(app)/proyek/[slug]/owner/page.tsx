import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { InfoPopover } from "@/components/ui/info-popover";
import { Panel } from "@/components/ui/panel";
import { isOwnerAssigned, SIM_OWNER } from "@/config/owner-access";
import { buildDashboard } from "@/features/dashboard/build-dashboard";
import { SimProgressSummary } from "@/features/dashboard/components/sim-dashboard";
import { ProjectHeader } from "@/features/dashboard/components/project-header";
import { RecentDocs } from "@/features/dashboard/components/recent-docs";
import { SCurveChart } from "@/features/dashboard/components/s-curve-chart";
import { OwnerReports } from "@/features/owner/components/owner-reports";
import { ownerHome } from "@/features/owner/paths";
import {
  findProject,
  SIM_PROJECTS,
  SIM_REFERENCE_DATE,
} from "@/features/projects/sim-data";

export function generateStaticParams() {
  return SIM_PROJECTS.map((p) => ({ slug: p.slug }));
}

export const metadata: Metadata = { title: "Ringkasan resmi" };

/** Tampilan Owner: hanya baca, angka resmi dan isi yang sudah disetujui (PRD 03, UX-03). */
export default async function OwnerPage({
  params,
}: PageProps<"/proyek/[slug]/owner">) {
  const { slug } = await params;
  const project = findProject(slug);
  if (!project) notFound();
  const assigned = SIM_PROJECTS.filter((p) => isOwnerAssigned(p.slug));

  if (!isOwnerAssigned(slug))
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-3 py-6 sm:px-4">
        <section
          aria-labelledby="judul-akses"
          className="rounded-lg border bg-card px-4 py-5"
        >
          <h1 id="judul-akses" className="text-base font-semibold">
            Proyek ini tidak ditugaskan kepada Anda
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {SIM_OWNER.name} hanya dapat melihat proyek yang ditugaskan. Hubungi
            Administrator bila akses diperlukan.
          </p>
          <ul className="mt-3 flex flex-col gap-1">
            {assigned.map((p) => (
              <li key={p.slug}>
                <Link
                  href={ownerHome(p.slug)}
                  className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline"
                >
                  {p.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    );

  const model = buildDashboard(project, SIM_REFERENCE_DATE);
  // Dokumentasi hanya dari laporan yang sudah disetujui.
  const docs = model.docs.filter((d) => d.date <= project.approvedThrough);
  const options = assigned.map(({ slug: s, code, name }) => ({
    slug: s,
    code,
    name,
  }));

  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-3 px-3 py-3 sm:gap-4 sm:px-4 lg:px-6 lg:py-4">
      <ProjectHeader model={model} projects={options} pathSuffix="/owner" />
      <SimProgressSummary model={model} audience="owner" />
      <div className="grid gap-3 sm:gap-4 lg:grid-cols-3 lg:items-start">
        <div className="min-w-0 lg:col-span-2 lg:row-span-2">
          <Panel
            title="Kurva S"
            titleId="judul-kurva-s"
            titleAddon={
              <InfoPopover subject="Kurva S">
                Garis navy adalah rencana kumulatif jadwal aktif. Garis oranye
                adalah realisasi resmi dari hasil ukur mingguan yang sudah
                disahkan.
              </InfoPopover>
            }
          >
            <SCurveChart model={model} officialOnly />
          </Panel>
        </div>
        <Panel
          title="Laporan harian disetujui"
          titleId="judul-laporan-owner"
          titleAddon={
            <InfoPopover subject="laporan disetujui">
              Hanya laporan yang sudah disetujui Team Leader. Unduhan PDF dan
              Excel resmi belum tersedia pada prototipe ini.
            </InfoPopover>
          }
          className="min-w-0"
        >
          <OwnerReports slug={slug} />
        </Panel>
        <Panel
          title="Dokumentasi disetujui"
          titleId="judul-dokumentasi"
          className="min-w-0"
        >
          <RecentDocs docs={docs} />
        </Panel>
      </div>
    </div>
  );
}
