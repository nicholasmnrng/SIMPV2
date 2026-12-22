"use client";

import { useMemo } from "react";
import type { QueueEntry } from "@/features/projects/types";
import { useProjectReports } from "./store";
import type { DailyReport } from "./types";

export function reportToQueueEntry(r: DailyReport): QueueEntry {
  const photos = r.activities.reduce((s, a) => s + a.photos.length, 0);
  return {
    id: r.id,
    kind: "harian",
    number: r.number,
    date: r.date,
    author: r.pic,
    authorRole: "Inspector PIC",
    status: r.resubmitted ? "revisi-dikirim-ulang" : "menunggu-persetujuan",
    submittedAt: r.submittedAt ?? r.updatedAt,
    summary: `${r.activities.length} pekerjaan • ${photos} foto`,
  };
}

/** Laporan harian dalam periode mingguan yang belum disetujui. */
export function withPrerequisite(
  entry: QueueEntry,
  reports: readonly DailyReport[],
): QueueEntry {
  if (entry.kind !== "mingguan" || !entry.endDate) return entry;
  const end = entry.endDate;
  const pendingDaily = reports
    .filter(
      (r) => r.date >= entry.date && r.date <= end && r.status !== "disetujui",
    )
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((r) => r.number);
  return pendingDaily.length > 0 ? { ...entry, pendingDaily } : entry;
}

/** Antrean Team Leader: validasi mingguan (statis) + laporan harian dari shared state. */
export function useReviewQueue(
  slug: string,
  weekly: readonly QueueEntry[],
): QueueEntry[] {
  const reports = useProjectReports(slug);
  return useMemo(
    () =>
      [
        ...weekly.map((w) => withPrerequisite(w, reports)),
        ...reports
          .filter((r) => r.status === "menunggu-persetujuan")
          .map(reportToQueueEntry),
      ].sort((a, b) => a.submittedAt.localeCompare(b.submittedAt)),
    [reports, weekly],
  );
}
