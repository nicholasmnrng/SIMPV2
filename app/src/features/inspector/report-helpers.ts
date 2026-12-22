import type { SimProject } from "@/features/projects/types";
import type { DailyReport, ReportPhoto } from "@/features/reports/types";

export interface PhotoView {
  photo: ReportPhoto;
  reportId: string;
  date: string;
  number: string;
  itemCode: string;
  itemName: string;
  location: string;
  author: string;
}

/** Semua foto dari laporan (state simulasi bersama), terbaru lebih dulu. */
export function collectPhotos(
  project: SimProject,
  reports: readonly DailyReport[],
): PhotoView[] {
  const names = new Map(project.items.map((i) => [i.code, i.description]));
  return reports.flatMap((r) =>
    r.activities.flatMap((a) =>
      a.photos.map((photo) => ({
        photo,
        reportId: r.id,
        date: r.date,
        number: r.number,
        itemCode: a.itemCode,
        itemName: names.get(a.itemCode) ?? "",
        location: a.location,
        author: a.author,
      })),
    ),
  );
}

export function reportHref(slug: string, date: string): string {
  return `/proyek/${slug}/inspector/laporan/${date}`;
}

/** Label tombol utama sesuai status laporan hari ini. */
export function primaryActionLabel(r: DailyReport | undefined): string {
  if (!r) return "Buat laporan hari ini";
  if (r.status === "draf") return "Lanjutkan draf";
  if (r.status === "perlu-revisi") return "Perbaiki laporan";
  return "Lihat laporan";
}
