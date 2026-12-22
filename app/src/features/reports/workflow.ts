import type { DailyReport, ItemContext } from "./types";
import { validateReport, type FieldError } from "./validation";

export class WorkflowError extends Error {}

/** Isian hanya dapat diubah saat draf atau perlu revisi (PRD bagian 06). */
export function isEditable(report: DailyReport): boolean {
  return report.status === "draf" || report.status === "perlu-revisi";
}

export type SubmitResult =
  { ok: true; report: DailyReport } | { ok: false; errors: FieldError[] };

/** Kirim atau kirim ulang. Validasi lengkap dijalankan di sini. */
export function submitReport(
  report: DailyReport,
  items: readonly ItemContext[],
  now: string,
): SubmitResult {
  if (!isEditable(report)) {
    throw new WorkflowError("Laporan ini sudah dikirim.");
  }
  const { errors } = validateReport(report, items);
  if (errors.length > 0) return { ok: false, errors };
  const resubmit = report.status === "perlu-revisi";
  return {
    ok: true,
    report: {
      ...report,
      status: "menunggu-persetujuan",
      resubmitted: resubmit || report.resubmitted,
      submittedAt: now,
      updatedAt: now,
      history: [
        ...report.history,
        {
          at: now,
          actor: report.pic,
          action: resubmit ? "dikirim-ulang" : "dikirim",
        },
      ],
    },
  };
}

export function requestRevision(
  report: DailyReport,
  note: string,
  actor: string,
  now: string,
): DailyReport {
  if (report.status !== "menunggu-persetujuan") {
    throw new WorkflowError(
      "Hanya laporan yang menunggu persetujuan dapat dikembalikan.",
    );
  }
  if (!note.trim()) throw new WorkflowError("Alasan revisi wajib diisi.");
  return {
    ...report,
    status: "perlu-revisi",
    revisionNote: note.trim(),
    updatedAt: now,
    history: [
      ...report.history,
      { at: now, actor, action: "revisi-diminta", note: note.trim() },
    ],
  };
}

export function approveReport(
  report: DailyReport,
  actor: string,
  now: string,
): DailyReport {
  if (report.status !== "menunggu-persetujuan") {
    throw new WorkflowError(
      "Hanya laporan yang menunggu persetujuan dapat disetujui.",
    );
  }
  return {
    ...report,
    status: "disetujui",
    updatedAt: now,
    history: [...report.history, { at: now, actor, action: "disetujui" }],
  };
}

export interface CopyOptions {
  pekerjaan: boolean;
  tenaga: boolean;
  jamKerja: boolean;
  cuaca: boolean;
}

/**
 * Salin Data Kemarin secara selektif (LH-05). Volume aktual, foto, status,
 * persetujuan dan catatan revisi tidak pernah disalin.
 */
export function copyFromPrevious(
  target: DailyReport,
  source: DailyReport,
  options: CopyOptions,
  newId: () => string,
): DailyReport {
  const next: DailyReport = { ...target };
  if (options.pekerjaan) {
    const existing = new Set(
      target.activities.map((a) => `${a.itemCode}|${a.location}`),
    );
    next.activities = [
      ...target.activities,
      ...source.activities
        .filter((a) => !existing.has(`${a.itemCode}|${a.location}`))
        .map((a) => ({
          id: newId(),
          itemCode: a.itemCode,
          location: a.location,
          description: a.description,
          volume: "",
          author: a.author,
          photos: [],
        })),
    ];
    if (!next.condition) next.condition = "ada-kegiatan";
  }
  if (options.tenaga) next.workforce = { ...source.workforce };
  if (options.jamKerja) {
    next.workStart = source.workStart;
    next.workEnd = source.workEnd;
  }
  if (options.cuaca) {
    next.weather = {
      pagi: { ...source.weather.pagi },
      siang: { ...source.weather.siang },
      sore: { ...source.weather.sore },
      malam: { ...source.weather.malam },
    };
  }
  return next;
}
