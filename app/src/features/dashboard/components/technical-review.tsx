import { CircleCheck } from "lucide-react";
import Link from "next/link";
import { Panel } from "@/components/ui/panel";
import type { QueueEntry } from "@/features/projects/types";
import { versionName } from "@/features/reports/versions";
import { formatDateShortYear } from "@/lib/format";
import type { ReviewNote } from "../load";
import { ReviewQueue } from "./review-queue";

/** UX-03 • Laporan yang menunggu pemeriksaan teknis dan catatan terakhir. */
export function TechnicalReview({
  queue,
  notes,
  slug,
  base,
}: {
  queue: readonly QueueEntry[];
  notes: readonly ReviewNote[];
  slug: string;
  base: string;
}) {
  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      <Panel
        id="antrean"
        title="Pemeriksaan teknis"
        titleId="judul-antrean"
        className="scroll-mt-20"
      >
        {queue.length ? (
          <ReviewQueue entries={queue} slug={slug} technical />
        ) : (
          <p className="flex items-center gap-2 px-4 py-5 text-sm text-muted-foreground">
            <CircleCheck aria-hidden className="size-5 shrink-0 text-success" />
            Tidak ada laporan yang menunggu pemeriksaan.
          </p>
        )}
      </Panel>
      <Panel title="Riwayat catatan" titleId="judul-catatan">
        {notes.length ? (
          <ul className="divide-y">
            {notes.map((n) => (
              <li key={n.id}>
                <Link
                  href={`${base}/${n.date}?versi=${n.revision}`}
                  className="block min-h-11 px-4 py-2.5 text-sm hover:bg-accent"
                >
                  <span className="block font-medium">
                    {n.number} • {formatDateShortYear(n.date)}
                    <span className="font-normal text-muted-foreground">
                      {" "}
                      • {versionName(n.revision)}
                    </span>
                  </span>
                  <span className="line-clamp-3">{n.body}</span>
                  <span className="block text-[13px] text-muted-foreground">
                    {n.author} • {n.at}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-5 text-sm text-muted-foreground">
            Belum ada catatan.
          </p>
        )}
      </Panel>
    </div>
  );
}
