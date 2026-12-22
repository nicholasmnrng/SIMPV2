import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ReportIndex } from "@/features/inspector/components/report-index";
import { InspectorHeader } from "@/features/inspector/components/inspector-header";
import { findProject, SIM_PROJECTS } from "@/features/projects/sim-data";

export function generateStaticParams() {
  return SIM_PROJECTS.map((p) => ({ slug: p.slug }));
}

export const metadata: Metadata = { title: "Laporan saya" };

export default async function Page({
  params,
}: PageProps<"/proyek/[slug]/inspector/laporan">) {
  const { slug } = await params;
  const project = findProject(slug);
  if (!project) notFound();
  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-3 px-3 py-3 sm:gap-4 sm:px-4 lg:px-6 lg:py-4">
      <InspectorHeader project={project} suffix="/inspector/laporan" />
      <ReportIndex slug={slug} />
    </div>
  );
}
