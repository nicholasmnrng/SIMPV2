"use client";

import {
  CalendarRange,
  ChevronDown,
  FileText,
  History,
  Hourglass,
  Stamp,
  TriangleAlert,
} from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import type { QueueEntry, QueueStatus } from "@/features/projects/types";
import {
  formatDateRange,
  formatDateShort,
  formatDateShortYear,
} from "@/lib/format";

const STATUS: Record<
  QueueStatus,
  { label: string; tone: "info" | "warning" | "brand"; icon: typeof Hourglass }
> = {
  "menunggu-persetujuan": {
    label: "Perlu persetujuan",
    tone: "info",
    icon: Hourglass,
  },
  "revisi-dikirim-ulang": {
    label: "Revisi masuk",
    tone: "warning",
    icon: History,
  },
  "menunggu-pengesahan": {
    label: "Perlu pengesahan",
    tone: "brand",
    icon: Stamp,
  },
  "perlu-ditinjau": {
    label: "Perlu Ditinjau",
    tone: "warning",
    icon: TriangleAlert,
  },
};

const timeFmt = new Intl.DateTimeFormat("id-ID", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Jakarta",
});

/** Jumlah item yang tampil sebelum "Lihat semua". */
export const QUEUE_PREVIEW = 3;

export function ReviewQueue({
  entries,
  slug,
  technical = false,
}: {
  entries: readonly QueueEntry[];
  slug: string;
  /** Engineer hanya memeriksa; keputusan tetap pada Team Leader. */
  technical?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const visible = expanded ? entries : entries.slice(0, QUEUE_PREVIEW);
  const hiddenCount = entries.length - QUEUE_PREVIEW;

  return (
    <div className="flex flex-col">
      <ol id={listId} className="divide-y">
        {visible.map((e) => {
          const s = STATUS[e.status];
          const Icon = e.kind === "harian" ? FileText : CalendarRange;
          const period =
            e.kind === "mingguan" && e.endDate
              ? formatDateRange(e.date, e.endDate)
              : formatDateShortYear(e.date);
          const href =
            e.href ??
            (e.kind === "harian" ? `/proyek/${slug}/periksa/${e.date}` : null);
          const title = `${e.kind === "harian" ? "Harian" : "Mingguan"} ${e.number}`;
          const warning =
            e.note ??
            (e.pendingDaily?.length
              ? `Prasyarat belum lengkap: ${
                  e.pendingDaily.length === 1
                    ? `harian ${e.pendingDaily[0]} belum disetujui`
                    : `${e.pendingDaily.length} laporan harian belum disetujui (${e.pendingDaily.join(", ")})`
                }`
              : null);
          return (
            <li key={e.id} className="flex gap-3 px-4 py-2.5">
              <Icon
                aria-hidden
                className="mt-0.5 size-[18px] shrink-0 text-muted-foreground"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                  <p className="text-sm leading-5 font-semibold">
                    {href ? (
                      <Link
                        href={href}
                        className="underline-offset-4 hover:text-primary hover:underline pointer-coarse:py-3.5"
                      >
                        {title}
                      </Link>
                    ) : (
                      title
                    )}
                    <span className="font-normal text-muted-foreground">
                      {" "}
                      • {period}
                    </span>
                  </p>
                  <StatusBadge tone={s.tone} icon={s.icon}>
                    {technical && e.status === "menunggu-persetujuan"
                      ? "Menunggu pemeriksaan"
                      : s.label}
                  </StatusBadge>
                </div>
                {warning ? (
                  <p className="mt-0.5 flex items-start gap-1 text-[13px] leading-5 text-warning">
                    <TriangleAlert
                      aria-hidden
                      className="mt-0.5 size-3.5 shrink-0"
                    />
                    <span>{warning}</span>
                  </p>
                ) : null}
                {e.submittedAt ? (
                  <p className="mt-0.5 truncate text-[13px] leading-5 text-muted-foreground">
                    {e.author} • dikirim{" "}
                    {e.submittedLabel ??
                      `${formatDateShort(e.submittedAt.slice(0, 10))}, ${timeFmt.format(new Date(e.submittedAt))}`}
                  </p>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
      {hiddenCount > 0 ? (
        <div className="border-t px-2 py-1.5">
          <Button
            variant="ghost"
            className="w-full justify-center text-primary"
            aria-expanded={expanded}
            aria-controls={listId}
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded
              ? "Tampilkan lebih sedikit"
              : `Lihat semua (${entries.length})`}
            <ChevronDown
              aria-hidden
              className={
                expanded
                  ? "rotate-180 transition-transform"
                  : "transition-transform"
              }
            />
          </Button>
        </div>
      ) : null}
    </div>
  );
}
