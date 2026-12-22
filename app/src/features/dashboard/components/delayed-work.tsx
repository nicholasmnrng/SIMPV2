"use client";

import { ChevronDown, CircleCheck } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import type { DelayedItem } from "@/features/dashboard/build-dashboard";
import {
  formatPercent,
  formatPoints,
  formatQuantity,
  formatSignedQuantity,
} from "@/lib/format";
import { formatVolume } from "@/lib/format-volume";

const PREVIEW = 3;

export function DelayedWork({
  items,
  thresholdPoints,
}: {
  items: readonly DelayedItem[];
  thresholdPoints: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const regionId = useId();

  if (items.length === 0) {
    return (
      <p className="flex items-center gap-2 px-4 py-5 text-sm text-muted-foreground">
        <CircleCheck aria-hidden className="size-5 text-success" />
        Tidak ada pekerjaan dengan fisik lebih dari {thresholdPoints} poin di
        bawah target.
      </p>
    );
  }

  const visible = expanded ? items : items.slice(0, PREVIEW);
  const more = items.length - PREVIEW;

  return (
    <div id={regionId}>
      {/* Tablet dan laptop: tabel */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-sm">
          <caption className="sr-only">Pekerjaan terlambat</caption>
          <thead className="bg-surface-subtle text-left text-[13px] text-muted-foreground">
            <tr className="border-b">
              <th scope="col" className="px-4 py-2 font-medium">
                Pekerjaan
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                Realisasi / target
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                Selisih
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                Fisik
              </th>
              <th scope="col" className="px-4 py-2 text-right font-medium">
                Dampak ke progres
              </th>
            </tr>
          </thead>
          <tbody>
            {visible.map((d) => (
              <tr
                key={d.code}
                className="border-b last:border-b-0 hover:bg-surface-subtle"
              >
                <th
                  scope="row"
                  className="px-4 py-2.5 text-left align-top font-normal"
                >
                  <span className="font-medium">
                    <span>{d.code}</span> {d.description}
                  </span>
                  <span className="block text-[13px] text-muted-foreground">
                    {d.location}
                  </span>
                </th>
                <td className="tabular px-3 py-2.5 text-right align-top whitespace-nowrap">
                  {formatVolume(d.actualVolume)}
                  <span className="text-muted-foreground">
                    {" "}
                    / {formatQuantity(d.targetVolume, d.unit)}
                  </span>
                </td>
                <td className="tabular px-3 py-2.5 text-right align-top font-medium whitespace-nowrap text-danger">
                  {formatSignedQuantity(d.gapVolume, d.unit)}
                </td>
                <td className="tabular px-3 py-2.5 text-right align-top whitespace-nowrap">
                  {formatPercent(d.actualPct)}
                  <span className="block text-[13px] text-muted-foreground">
                    target {formatPercent(d.targetPct)}
                  </span>
                </td>
                <td className="tabular px-4 py-2.5 text-right align-top font-medium whitespace-nowrap">
                  {formatPoints(d.projectImpact)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* HP: daftar ringkas */}
      <ul className="divide-y md:hidden">
        {visible.map((d) => (
          <li key={d.code} className="px-4 py-2.5">
            <p className="text-sm leading-5 font-medium">
              <span>{d.code}</span> {d.description}
            </p>
            <div className="mt-1 flex items-baseline justify-between gap-3 text-[13px] leading-5">
              <span className="tabular text-muted-foreground">
                {formatVolume(d.actualVolume)} /{" "}
                {formatQuantity(d.targetVolume, d.unit)}
              </span>
              <span className="tabular font-medium whitespace-nowrap text-danger">
                {formatSignedQuantity(d.gapVolume, d.unit)}
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-3 text-[13px] leading-5 text-muted-foreground">
              <span className="tabular">
                Fisik {formatPercent(d.actualPct)} /{" "}
                {formatPercent(d.targetPct)}
              </span>
              <span className="tabular whitespace-nowrap">
                Dampak ke progres{" "}
                <span className="font-medium text-foreground">
                  {formatPoints(d.projectImpact)}
                </span>
              </span>
            </div>
          </li>
        ))}
      </ul>

      {more > 0 ? (
        <div className="border-t px-2 py-1.5">
          <Button
            variant="ghost"
            className="w-full justify-center text-primary"
            aria-expanded={expanded}
            aria-controls={regionId}
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded
              ? "Tampilkan lebih sedikit"
              : `Tampilkan semua (${items.length})`}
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
