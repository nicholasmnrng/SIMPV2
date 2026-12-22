import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { findRabProject, RAB_PROJECTS } from "@/features/rab/data";
import { RabWorkspace } from "@/features/rab/components/rab-workspace";

export function generateStaticParams() {
  return RAB_PROJECTS.map((p) => ({ slug: p.slug }));
}

export const metadata: Metadata = { title: "RAB & Jadwal" };

export default async function RabPage({
  params,
}: PageProps<"/proyek/[slug]/rab">) {
  const { slug } = await params;
  if (!findRabProject(slug)) notFound();
  return (
    <div className="mx-auto flex w-full max-w-[1920px] flex-col gap-3 px-3 py-3 sm:gap-4 sm:px-4 lg:px-6 lg:py-4">
      <RabWorkspace slug={slug} />
    </div>
  );
}
