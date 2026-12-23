export function ownerHome(slug: string): string {
  return `/proyek/${slug}/owner`;
}

export function ownerReportHref(slug: string, date: string): string {
  return `/proyek/${slug}/owner/laporan/${date}`;
}
