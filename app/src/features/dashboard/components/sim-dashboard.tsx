"use client";

import type * as React from "react";
import type { DashboardModel } from "@/features/dashboard/build-dashboard";
import type { QueueEntry } from "@/features/projects/types";
import { useReviewQueue } from "@/features/reports/queue";
import { DashboardSections } from "./dashboard-sections";
import { ProgressSummary } from "./progress-summary";

/*
 * Pembungkus data simulasi T01: antrean dibaca dari penyimpanan peramban.
 * Dashboard aplikasi utama mengisi antreannya dari database.
 */

export function SimProgressSummary({
  model,
  audience,
}: {
  model: DashboardModel;
  audience?: "team-leader" | "owner";
}) {
  const queue = useReviewQueue(model.slug, model.queue);
  return <ProgressSummary model={model} queue={queue} audience={audience} />;
}

export function SimDashboardSections({
  weeklyQueue,
  ...props
}: {
  slug: string;
  weeklyQueue: readonly QueueEntry[];
  chart: React.ReactNode;
  delayed: React.ReactNode;
  docs: React.ReactNode;
}) {
  const queue = useReviewQueue(props.slug, weeklyQueue);
  return <DashboardSections {...props} queue={queue} />;
}
