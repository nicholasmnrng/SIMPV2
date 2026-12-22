import { ProjectSwitcher } from "@/features/dashboard/components/project-switcher";
import { SIM_PROJECTS, SIM_REFERENCE_DATE } from "@/features/projects/sim-data";
import type { SimProject } from "@/features/projects/types";
import { dayNumberOf } from "@/features/reports/context";
import { formatDateWeekday } from "@/lib/format";

/** Kepala halaman Inspector: proyek aktif, tanggal, hari dan minggu pelaksanaan. */
export function InspectorHeader({
  project,
  suffix,
}: {
  project: SimProject;
  suffix: string;
}) {
  const day = dayNumberOf(project, SIM_REFERENCE_DATE);
  const week = Math.ceil(day / 7);
  return (
    <div className="flex flex-col gap-0.5">
      <ProjectSwitcher
        projects={SIM_PROJECTS.map(({ slug, code, name }) => ({
          slug,
          code,
          name,
        }))}
        current={project.slug}
        pathSuffix={suffix}
      />
      <p className="text-sm text-muted-foreground">
        <span>{project.code}</span> • {formatDateWeekday(SIM_REFERENCE_DATE)}
      </p>
      <p className="tabular text-sm font-medium">
        Hari ke-{day} • Minggu ke-{week}
      </p>
    </div>
  );
}
