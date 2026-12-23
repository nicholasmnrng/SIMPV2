"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { DailyReport } from "@/features/reports/types";
import { formatDateWeekday } from "@/lib/format";
import { reportHref } from "../report-helpers";
import { ReportStatusBadge } from "./report-status";

export function ReportList({
  reports,
  hrefFor = (r) => reportHref(r.projectSlug, r.date),
}: {
  reports: readonly DailyReport[];
  /** Tujuan tautan per laporan; bawaan form Inspector. */
  hrefFor?: (r: DailyReport) => string;
}) {
  if (reports.length === 0) {
    return (
      <p className="px-4 py-5 text-sm text-muted-foreground">
        Belum ada laporan.
      </p>
    );
  }
  return (
    <ul className="divide-y">
      {reports.map((r) => {
        const photos = r.activities.reduce((s, a) => s + a.photos.length, 0);
        return (
          <li key={r.id}>
            <Link
              href={hrefFor(r)}
              className="flex min-h-14 items-center gap-3 px-4 py-2.5 hover:bg-accent"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <p className="text-[15px] font-semibold">{r.number}</p>
                  <ReportStatusBadge status={r.status} />
                </div>
                <p className="mt-0.5 text-[13px] leading-5 text-muted-foreground">
                  {formatDateWeekday(r.date)} •{" "}
                  {r.condition === "ada-kegiatan" || r.activities.length
                    ? `${r.activities.length} pekerjaan • ${photos} foto`
                    : "Tanpa kegiatan"}
                </p>
              </div>
              <ChevronRight
                aria-hidden
                className="size-4 shrink-0 text-muted-foreground"
              />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
