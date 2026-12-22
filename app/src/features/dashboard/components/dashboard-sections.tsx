"use client";

import type * as React from "react";
import { Panel } from "@/components/ui/panel";
import type { QueueEntry } from "@/features/projects/types";
import { useReviewQueue } from "@/features/reports/queue";
import { cn } from "@/lib/utils";
import { ReviewQueue } from "./review-queue";

interface DashboardSectionsProps {
  slug: string;
  weeklyQueue: readonly QueueEntry[];
  chart: React.ReactNode;
  delayed: React.ReactNode;
  docs: React.ReactNode;
}

/**
 * Tata letak bagian dashboard Team Leader. Urutan DOM = urutan HP
 * (antrean → Kurva S → terlambat → dokumentasi). Antrean dibaca dari shared state,
 * sehingga laporan yang dikirim Inspector langsung tampil di sini.
 */
export function DashboardSections({
  slug,
  weeklyQueue,
  chart,
  delayed,
  docs,
}: DashboardSectionsProps) {
  const queue = useReviewQueue(slug, weeklyQueue);
  const hasQueue = queue.length > 0;
  return (
    <div className="grid gap-3 sm:gap-4 lg:grid-cols-3 lg:items-start">
      {hasQueue ? (
        <Panel
          id="antrean"
          title="Periksa laporan"
          titleId="judul-antrean"
          titleAddon={
            <span className="tabular rounded-full bg-primary px-2 text-[12px] leading-5 font-semibold text-primary-foreground">
              {queue.length}
            </span>
          }
          className="scroll-mt-20 lg:col-start-3 lg:row-start-1"
        >
          <ReviewQueue entries={queue} slug={slug} />
        </Panel>
      ) : null}
      <div
        className={cn(
          "min-w-0 lg:row-start-1",
          hasQueue ? "lg:col-span-2 lg:col-start-1" : "lg:col-span-3",
        )}
      >
        {chart}
      </div>
      <div className="min-w-0 lg:col-span-2 lg:col-start-1 lg:row-start-2">
        {delayed}
      </div>
      <div className="min-w-0 lg:col-start-3 lg:row-start-2">{docs}</div>
    </div>
  );
}
