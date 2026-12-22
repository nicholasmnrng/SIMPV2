import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ReviewReport } from "@/features/dashboard/components/review-report";
import { findProject, SIM_PROJECTS } from "@/features/projects/sim-data";
import { reportDates } from "@/features/reports/context";

export function generateStaticParams() {
  return SIM_PROJECTS.flatMap((p) =>
    reportDates(p).map((tanggal) => ({ slug: p.slug, tanggal })),
  );
}

export const metadata: Metadata = { title: "Periksa laporan" };

export default async function Page({
  params,
}: PageProps<"/proyek/[slug]/periksa/[tanggal]">) {
  const { slug, tanggal } = await params;
  if (!findProject(slug) || !/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) notFound();
  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-3 px-3 py-3 sm:gap-4 sm:px-4 lg:px-6 lg:py-4">
      <ReviewReport slug={slug} date={tanggal} />
    </div>
  );
}
