import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DailyReportForm } from "@/features/inspector/components/daily-report-form";
import { findProject, SIM_PROJECTS } from "@/features/projects/sim-data";
import { reportDates } from "@/features/reports/context";

export function generateStaticParams() {
  return SIM_PROJECTS.flatMap((p) =>
    reportDates(p).map((tanggal) => ({ slug: p.slug, tanggal })),
  );
}

export const metadata: Metadata = { title: "Laporan harian" };

export default async function Page({
  params,
}: PageProps<"/proyek/[slug]/inspector/laporan/[tanggal]">) {
  const { slug, tanggal } = await params;
  if (!findProject(slug) || !/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) notFound();
  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-3 px-3 py-3 sm:gap-4 sm:px-4 lg:px-6 lg:py-4">
      <DailyReportForm slug={slug} date={tanggal} />
    </div>
  );
}
