"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { type RabTotals, TOTAL_DP } from "../calc";
import { formatScaled, VALUE_DP } from "../decimal";
import type { RabContract } from "../types";
import { DASH, formatMoney, formatSigned } from "./rab-grid";

export interface ContractLine {
  key: "work" | "tax" | "total" | "official" | "difference";
  label: string;
  value: bigint | null;
  dp: number;
  /** Teks pengganti bila nilai null. */
  empty?: string;
  signed?: boolean;
  strong?: boolean;
  note?: string;
}

export const taxRateText = (c: RabContract) =>
  `${c.taxRatePct.replace(".", ",")}%`;

/**
 * Rincian nilai kontrak: nilai pekerjaan, pajak, hasil hitung, nilai resmi
 * dokumen dan selisih rekonsiliasi. Dipakai sama oleh footer tabel dan rincian.
 */
export function contractLines(
  t: RabTotals,
  contract: RabContract,
): ContractLine[] {
  const provisional = t.complete ? undefined : "Sementara";
  return [
    {
      key: "work",
      label: "Nilai pekerjaan",
      value: t.work,
      dp: VALUE_DP,
      note: provisional,
    },
    {
      key: "tax",
      label: `${contract.taxLabel} ${taxRateText(contract)}`,
      value: t.tax,
      dp: TOTAL_DP,
      empty: "Tarif tidak sah",
      note: provisional,
    },
    {
      key: "total",
      label: "Total hasil perhitungan",
      value: t.total,
      dp: TOTAL_DP,
      note: provisional,
    },
    {
      key: "official",
      label: "Nilai kontrak resmi",
      value: t.official,
      dp: TOTAL_DP,
      empty: "Belum ditetapkan",
      strong: true,
      note: t.official == null ? undefined : "Sesuai dokumen kontrak",
    },
    {
      key: "difference",
      label: "Selisih rekonsiliasi",
      value: t.difference,
      dp: TOTAL_DP,
      signed: true,
      note:
        t.official == null
          ? "Nilai resmi belum ditetapkan"
          : !t.complete
            ? "Menunggu perhitungan valid"
            : t.difference === 0n
              ? "Sama dengan hasil hitung"
              : t.difference! > 0n
                ? "Nilai resmi lebih besar • informasi saja"
                : "Nilai resmi lebih kecil • informasi saja",
    },
  ];
}

/** Teks tampilan baris rincian (pembulatan 2 desimal hanya untuk tampilan). */
export function lineText(l: ContractLine, rp = true): string {
  if (l.value == null) return l.empty ?? DASH;
  const s = l.signed ? formatSigned(l.value, l.dp) : formatMoney(l.value, l.dp);
  if (!rp) return s;
  return s.startsWith("+") || s.startsWith("\u2212")
    ? `${s[0]}Rp${s.slice(1)}`
    : `Rp${s}`;
}

/** Nilai presisi penuh untuk tooltip (tanpa pembulatan). */
export const lineExact = (l: ContractLine) =>
  l.value == null ? undefined : formatScaled(l.value, l.dp);

function Breakdown({
  totals,
  contract,
}: {
  totals: RabTotals;
  contract: RabContract;
}) {
  return (
    <>
      <dl className="flex flex-col text-sm" data-testid="rincian-nilai-kontrak">
        {contractLines(totals, contract).map((l) => (
          <div
            key={l.key}
            data-line={l.key}
            className={cn(
              "flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 border-b py-2 last:border-b-0",
              l.key === "official" && "border-t-2",
            )}
          >
            <dt
              className={cn(
                l.strong ? "font-semibold" : "text-muted-foreground",
              )}
            >
              {l.label}
              {l.note ? (
                <span className="block text-[12px] font-normal text-muted-foreground">
                  {l.note}
                </span>
              ) : null}
            </dt>
            <dd
              className={cn(
                "tabular text-right",
                l.strong && "font-semibold",
                l.value == null && "text-muted-foreground",
                l.key === "difference" &&
                  l.value != null &&
                  l.value !== 0n &&
                  "text-warning",
              )}
              title={lineExact(l)}
            >
              {lineText(l)}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-[12px] leading-5 text-muted-foreground">
        Bobot dihitung dari nilai pekerjaan sebelum pajak. Nilai resmi dan pajak
        tidak mengubah volume, bobot maupun progres fisik. Pembulatan hanya
        untuk tampilan.
      </p>
    </>
  );
}

/** Kartu "Nilai kontrak" yang dapat dibuka: popover di desktop, sheet di HP. */
export function ContractValueStat({
  totals,
  contract,
  desktop,
}: {
  totals: RabTotals;
  contract: RabContract;
  desktop: boolean;
}) {
  const [open, setOpen] = useState(false);
  const official = totals.official;
  const trigger = (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-expanded={open}
      className="group flex h-full w-full min-w-0 flex-col items-start bg-card px-3 py-2.5 text-left hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-4"
      onClick={desktop ? undefined : () => setOpen(true)}
    >
      <span className="flex w-full items-center justify-between gap-1 text-[13px] text-muted-foreground">
        <span aria-hidden>Nilai kontrak</span>
        <span className="sr-only">Nilai kontrak, lihat rincian</span>
        <ChevronDown
          aria-hidden
          className={cn("size-4 transition-transform", open && "rotate-180")}
        />
      </span>
      <span
        data-stat-value
        className={cn(
          "tabular text-base font-semibold break-all sm:text-lg",
          official == null && "text-muted-foreground",
        )}
      >
        {official == null
          ? "Belum ditetapkan"
          : `Rp${formatMoney(official, TOTAL_DP)}`}
      </span>
      {/* Keterangan pajak tidak dipotong: boleh membungkus baris. */}
      <span className="text-[12px] leading-4 text-muted-foreground">
        Termasuk {contract.taxLabel} {taxRateText(contract)} •{" "}
        {official == null ? "menunggu nilai resmi" : "sesuai dokumen"}
      </span>
    </button>
  );

  if (desktop)
    return (
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>{trigger}</PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-[24rem] max-w-[calc(100vw-2rem)]"
          aria-label="Rincian nilai kontrak"
        >
          <p className="mb-1 text-sm font-semibold">Rincian nilai kontrak</p>
          <Breakdown totals={totals} contract={contract} />
        </PopoverContent>
      </Popover>
    );

  return (
    <>
      {trigger}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="bottom"
          className="max-h-[88dvh] overflow-y-auto rounded-t-xl"
        >
          <SheetHeader className="pb-0">
            <SheetTitle>Rincian nilai kontrak</SheetTitle>
            <SheetDescription>{contract.version}</SheetDescription>
          </SheetHeader>
          <div className="px-4 pb-4">
            <Breakdown totals={totals} contract={contract} />
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
