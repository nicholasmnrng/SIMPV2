"use client";

import { FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { DashboardModel } from "@/features/dashboard/build-dashboard";
import {
  formatDateLong,
  formatDateShortYear,
  formatRupiahCompact,
} from "@/lib/format";
import { officialValue, TOTAL_DP } from "@/features/rab/calc";
import { findRabProject } from "@/features/rab/data";
import { ProjectSwitcher, type ProjectOption } from "./project-switcher";

/**
 * Nilai kontrak resmi (sesuai dokumen, termasuk pajak) dari data kontrak RAB
 * bersama, dalam rupiah. Undefined bila proyek tidak punya RAB; null bila
 * belum ditetapkan.
 */
function officialContractRupiah(slug: string): number | null | undefined {
  const p = findRabProject(slug);
  if (!p) return undefined;
  const v = officialValue(p.contract);
  return v == null ? null : Number(v / 10n ** BigInt(TOTAL_DP - 2)) / 100;
}

interface ProjectHeaderProps {
  model: DashboardModel;
  projects: readonly ProjectOption[];
  /** Sub-path peran yang dipertahankan saat berganti proyek, mis. "/owner". */
  pathSuffix?: string;
}

/** Kode, tanggal data, minggu berjalan dan metadata kontrak di Detail proyek. */
export function ProjectMeta({
  model,
  showCode = true,
}: {
  model: DashboardModel;
  /** false bila kode sudah tampil di kepala halaman. */
  showCode?: boolean;
}) {
  const details: [string, string][] = [
    ["Kode", model.code],
    ["Lokasi", model.location],
    ["Penyedia jasa", model.contractor],
    [
      "Masa pelaksanaan",
      `${formatDateLong(model.startDate)} – ${formatDateLong(model.endDate)}`,
    ],
    [
      "Durasi",
      `${model.durationWeeks} minggu (${model.remaining.totalDays} hari)`,
    ],
    ["Nilai pekerjaan", formatRupiahCompact(model.contractValue)],
  ];
  if (model.contractNumber)
    details.splice(1, 0, ["Nomor kontrak", model.contractNumber]);
  const official =
    model.officialValue !== undefined
      ? model.officialValue
      : officialContractRupiah(model.slug);
  if (official !== undefined)
    details.push([
      "Nilai kontrak",
      official == null ? "Belum ditetapkan" : formatRupiahCompact(official),
    ]);

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] leading-5 text-muted-foreground">
      {showCode ? (
        <>
          <span>{model.code}</span>
          <span aria-hidden className="hidden sm:inline">
            •
          </span>
        </>
      ) : null}
      <span>
        Data per{" "}
        <span className="font-medium text-foreground">
          {formatDateShortYear(model.referenceDate)}
        </span>
      </span>
      <span aria-hidden className="hidden sm:inline">
        •
      </span>
      <span className="hidden sm:inline">
        Minggu ke-{model.remaining.currentWeek}
      </span>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="-my-1 h-7 pointer-coarse:h-11 gap-1.5 px-2 text-[13px] text-primary"
          >
            <FileText aria-hidden />
            Detail proyek
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-[22rem] max-w-[calc(100vw-2rem)]"
        >
          <p className="mb-2 text-sm font-semibold">Detail proyek</p>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
            {details.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="font-medium">{v}</dd>
              </div>
            ))}
          </dl>
        </PopoverContent>
      </Popover>
    </div>
  );
}

/** Baris proyek dan periode, hanya sekali di halaman. */
export function ProjectHeader({
  model,
  projects,
  pathSuffix,
}: ProjectHeaderProps) {
  return (
    <div className="flex flex-col gap-1">
      <ProjectSwitcher
        projects={projects}
        current={model.slug}
        pathSuffix={pathSuffix}
      />
      <ProjectMeta model={model} />
    </div>
  );
}
