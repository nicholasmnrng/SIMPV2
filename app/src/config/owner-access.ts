/**
 * Penugasan Owner simulasi (PRD 03: Owner melihat proyek yang ditugaskan).
 * Data sintetis; pada T02/T03 diganti penugasan proyek di database dan RLS.
 */
export const SIM_OWNER = {
  name: "Owner simulasi",
  projects: ["spam-zona-timur", "lab-terpadu-blok-c"] as readonly string[],
};

export function isOwnerAssigned(slug: string): boolean {
  return SIM_OWNER.projects.includes(slug);
}
