"use client";

import { Panel } from "@/components/ui/panel";
import { findProject } from "@/features/projects/sim-data";
import { useProjectReports } from "@/features/reports/store";
import { collectPhotos } from "../report-helpers";
import { PhotoGrid } from "./photo-grid";

export function PhotoIndex({ slug }: { slug: string }) {
  const project = findProject(slug);
  const reports = useProjectReports(slug);
  if (!project) return null;
  const photos = collectPhotos(project, reports);
  return (
    <Panel title={`Foto laporan (${photos.length})`} titleId="judul-foto">
      <PhotoGrid photos={photos} slug={slug} />
    </Panel>
  );
}
