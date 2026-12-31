import "server-only";
import { isRequiredDay } from "@/features/measurement/periods";
import { addDays } from "@/features/progress/calc";
import type { createSupabaseServerClient } from "@/shared/supabase/server";

type Supabase = NonNullable<
  Awaited<ReturnType<typeof createSupabaseServerClient>>
>;

/** LH-12: satu pekerjaan yang menunggu tindakan pengguna ini. */
export interface ReportTask {
  date: string;
  kind: "belum-diisi" | "draf" | "perlu-revisi" | "menunggu-persetujuan";
  reason: string | null;
}

/** Jenis pekerjaan yang menjadi urusan pengguna ini. */
export interface TaskScope {
  /** Hari wajib yang belum memiliki laporan. */
  toFill: boolean;
  /** Draf yang belum dikirim dan permintaan revisi. */
  toRevise: boolean;
  /** Laporan terkirim yang menunggu keputusan. */
  toApprove: boolean;
}

const ORDER: Record<ReportTask["kind"], number> = {
  "perlu-revisi": 0,
  "menunggu-persetujuan": 1,
  draf: 2,
  "belum-diisi": 3,
};

/**
 * LH-12 • Yang perlu ditindaklanjuti di seluruh masa pelaksanaan. Dibaca dari
 * status laporan, sehingga hilang sendiri setelah ditangani. null = gagal.
 */
export async function loadTasks(
  supabase: Supabase,
  projectId: string,
  scope: TaskScope,
  { from, to }: { from: string; to: string },
): Promise<ReportTask[] | null> {
  if (!scope.toFill && !scope.toRevise && !scope.toApprove) return [];
  const [open, filled] = await Promise.all([
    supabase
      .from("daily_revisions")
      .select(
        "status, revision_reason, report:daily_reports!daily_revisions_report_id_project_id_fkey(report_date)",
      )
      .eq("project_id", projectId)
      .neq("status", "disetujui")
      .is("closed_as", null),
    supabase
      .from("daily_reports")
      .select("report_date")
      .eq("project_id", projectId),
  ]);
  if (open.error || filled.error) {
    console.error("report.tasks", open.error?.code, filled.error?.code);
    return null;
  }
  const tasks: ReportTask[] = [];
  for (const r of open.data) {
    if (r.status === "disetujui") continue;
    const waiting = r.status === "menunggu-persetujuan";
    if (waiting ? scope.toApprove : scope.toRevise)
      tasks.push({
        date: r.report.report_date,
        kind: r.status,
        reason: waiting ? null : r.revision_reason,
      });
  }
  if (scope.toFill) {
    const have = new Set(filled.data.map((r) => r.report_date));
    for (let d = from; d <= to; d = addDays(d, 1))
      if (isRequiredDay(d) && !have.has(d))
        tasks.push({ date: d, kind: "belum-diisi", reason: null });
  }
  return tasks.sort(
    (a, b) => ORDER[a.kind] - ORDER[b.kind] || a.date.localeCompare(b.date),
  );
}
