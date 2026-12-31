import Link from "next/link";
import { Panel } from "@/components/ui/panel";
import { RecentDocs } from "@/features/dashboard/components/recent-docs";
import { loadPhotos } from "@/features/dashboard/load";
import type { ContractData } from "@/features/rab/contract";
import { loadReportSummary } from "@/features/reports/daily";
import { formatDateWeekday } from "@/lib/format";
import { createSupabaseServerClient } from "@/shared/supabase/server";
import {
  REPORT_STATUS,
  ReportStatusBadge,
  type ReportState,
} from "./report-status";

const ORDER: readonly ReportState[] = [
  "disetujui",
  "menunggu-persetujuan",
  "perlu-revisi",
  "draf",
  "belum-dibuat",
];

const Failed = () => (
  <p className="px-4 py-5 text-sm text-muted-foreground">
    Belum dapat dimuat. Muat ulang halaman.
  </p>
);

/** Ringkasan Inspector di luar masa pelaksanaan, saat tidak ada laporan hari ini. */
export async function ProjectClosing({
  contract,
  today,
  base,
}: {
  contract: ContractData;
  today: string;
  base: string;
}) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;
  const [summary, docs] = await Promise.all([
    loadReportSummary(supabase, contract, today),
    loadPhotos(supabase, contract),
  ]);
  return (
    <>
      <Panel title="Status laporan harian" titleId="judul-status-laporan">
        {summary ? (
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 px-4 py-3 sm:grid-cols-5">
            {ORDER.map((s) => (
              <div key={s} className="flex flex-col-reverse justify-end">
                <dt className="text-[13px] leading-5 text-muted-foreground">
                  {REPORT_STATUS[s].label}
                </dt>
                <dd className="tabular text-xl font-semibold">
                  {summary.counts[s]}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <Failed />
        )}
      </Panel>
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <Panel title="Laporan terakhir" titleId="judul-laporan-terakhir">
          {!summary ? (
            <Failed />
          ) : summary.recent.length ? (
            <ul className="divide-y">
              {summary.recent.map((r) => (
                <li key={r.date}>
                  <Link
                    href={`${base}/${r.date}`}
                    className="flex min-h-11 items-center justify-between gap-3 px-4 py-2 text-sm hover:bg-accent"
                  >
                    <span className="min-w-0">
                      <span className="block font-medium">
                        {formatDateWeekday(r.date)}
                      </span>
                      <span className="block text-[13px] text-muted-foreground">
                        {[r.summary, r.revisionLabel]
                          .filter(Boolean)
                          .join(" • ")}
                      </span>
                    </span>
                    <span className="shrink-0">
                      <ReportStatusBadge status={r.status} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-5 text-sm text-muted-foreground">
              Belum ada laporan.
            </p>
          )}
        </Panel>
        <Panel title="Dokumentasi terbaru" titleId="judul-dokumentasi">
          {docs ? <RecentDocs docs={docs} /> : <Failed />}
        </Panel>
      </div>
    </>
  );
}
