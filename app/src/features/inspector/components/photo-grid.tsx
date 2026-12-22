"use client";

import Link from "next/link";
import { formatDateShort } from "@/lib/format";
import { type PhotoView, reportHref } from "../report-helpers";
import { Thumb } from "./photo-strip";

export function PhotoGrid({
  photos,
  slug,
  compact,
}: {
  photos: readonly PhotoView[];
  slug: string;
  compact?: boolean;
}) {
  if (photos.length === 0) {
    return (
      <p className="px-4 py-5 text-sm text-muted-foreground">Belum ada foto.</p>
    );
  }
  return (
    <ul
      className={
        compact
          ? "grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 lg:grid-cols-2"
          : "grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 lg:grid-cols-5"
      }
    >
      {photos.map((p) => (
        <li key={`${p.reportId}-${p.photo.id}`}>
          <Link
            href={reportHref(slug, p.date)}
            className="block rounded-md hover:bg-accent"
          >
            <span className="block aspect-[4/3] overflow-hidden rounded-md border">
              <Thumb photo={p.photo} />
            </span>
            <span className="mt-1 block truncate text-sm font-medium">
              {p.itemCode} {p.itemName}
            </span>
            <span className="block truncate text-[13px] text-muted-foreground">
              {formatDateShort(p.date)} • {p.location}
              {p.photo.status === "gagal" ? " • gagal diunggah" : ""}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
