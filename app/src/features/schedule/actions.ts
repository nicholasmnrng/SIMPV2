"use server";

import { refresh } from "next/cache";
import { loadDraftRows, loadVersion } from "@/features/rab/contract";
import type { RabContract } from "@/features/rab/types";
import {
  canImport,
  importAccessMessage,
  readUpload,
  type Upload,
} from "@/features/rab/upload";
import {
  type DbError,
  isStaleWrite,
  messageForDbError,
} from "@/features/team/db-errors";
import { isUuid } from "@/shared/form-state";
import type { Json } from "@/shared/supabase/database.types";
import { createSupabaseServerClient } from "@/shared/supabase/server";
import { readXlsx, XlsxError } from "@/shared/xlsx/read-xlsx";
import { buildCalendar } from "./calendar";
import {
  basisSnapshot,
  deserializeSchedule,
  readSnapshot,
  scheduleBasis,
} from "./engine";
import {
  contractCalendarInput,
  PROPORTION_TEXT,
  scheduleToTargets,
} from "./targets";
import {
  analyzeScheduleWorkbook,
  type ScheduleImportAnalysis,
} from "./ts-import";

/*
 * Tindakan Time Schedule (PR-03). Isian diperiksa di sini, lalu hak, status
 * proyek, revisi, periode dan batas 100% diperiksa ulang dalam satu transaksi
 * database (save_schedule). Log hanya memuat nama tindakan dan kode kesalahan.
 */

export interface ScheduleActionResult {
  status: "ok" | "error";
  message: string;
  stale?: boolean;
}

export type SchedulePreviewResult =
  | { status: "ok"; analysis: ScheduleImportAnalysis }
  | { status: "error"; message: string };

const UNCONFIGURED = "Layanan belum dikonfigurasi.";
const RELOAD = "Muat ulang halaman.";
const UUID_KEY =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Kontrak untuk dasar jadwal: pajak/nilai resmi tidak memengaruhi bobot. */
const BASIS_CONTRACT: RabContract = {
  status: "draf",
  version: "",
  number: "",
  taxLabel: "PPN",
  taxRatePct: "",
  officialValue: null,
};

/** Snapshot RAB (properti opsional) → JSON murni untuk jsonb. */
function asJson(v: unknown): Json {
  return JSON.parse(JSON.stringify(v)) as Json;
}

function revisionOf(v: unknown): number | null {
  const s = typeof v === "number" ? String(v) : v;
  return typeof s === "string" && /^\d{1,9}$/.test(s) ? Number(s) : null;
}

function failure(
  action: string,
  error: DbError,
  fallback: string,
): ScheduleActionResult {
  console.error(action, error.code);
  const generic = ["23505", "23514", "22P02", "22003"].includes(
    error.code ?? "",
  );
  return {
    status: "error",
    message: generic
      ? "Isian jadwal tidak memenuhi aturan. Periksa kembali."
      : messageForDbError(error, fallback),
    stale: isStaleWrite(error),
  };
}

/** Isian save_schedule dari klien (input luar: unknown). */
function parseTargets(
  v: unknown,
): Record<string, Record<string, string>> | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const out: Record<string, Record<string, string>> = {};
  let cells = 0;
  for (const [id, row] of Object.entries(v)) {
    if (!UUID_KEY.test(id) || !row || typeof row !== "object") return null;
    const r: Record<string, string> = {};
    for (const [w, p] of Object.entries(row)) {
      if (!/^\d{1,3}$/.test(w) || typeof p !== "string") return null;
      if (!PROPORTION_TEXT.test(p)) return null;
      r[w] = p;
      if (++cells > 200_000) return null;
    }
    out[id] = r;
  }
  return out;
}

/** Simpan seluruh jadwal draf dari editor (satu transaksi). */
export async function saveScheduleDraft(
  input: unknown,
): Promise<ScheduleActionResult> {
  const get = (k: string): unknown =>
    typeof input === "object" && input !== null
      ? Reflect.get(input, k)
      : undefined;
  const projectId = get("projectId");
  const operationId = get("operationId");
  const revision = revisionOf(get("expectedRevision"));
  const targets = parseTargets(get("targets"));
  const basis = readSnapshot(get("basis"));
  if (!isUuid(projectId) || !isUuid(operationId) || revision == null)
    return { status: "error", message: RELOAD };
  if (!targets || !basis)
    return {
      status: "error",
      message: "Isian jadwal tidak sah. Periksa sel yang ditandai.",
    };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { status: "error", message: UNCONFIGURED };
  const { error } = await supabase.rpc("save_schedule", {
    p_project: projectId,
    p_expected_revision: revision,
    p_operation_id: operationId,
    p_targets: targets,
    p_basis: asJson(basis),
  });
  if (error)
    return failure(
      "schedule.save",
      error,
      "Jadwal belum tersimpan. Coba lagi.",
    );
  refresh();
  return { status: "ok", message: "Draf jadwal tersimpan." };
}

type ImportContext =
  | { ok: false; message: string }
  | {
      ok: true;
      analysis: ScheduleImportAnalysis;
      targets: Record<string, Record<string, string>> | null;
      basis: ReturnType<typeof basisSnapshot>;
    };

async function analyzeUpload(
  projectId: string,
  data: FormData,
  upload: Upload,
): Promise<ImportContext> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, message: UNCONFIGURED };
  const version = await loadVersion(supabase, projectId);
  if (!version)
    return {
      ok: false,
      message: "Kontrak proyek tidak dapat dimuat. Muat ulang halaman.",
    };
  const input = contractCalendarInput(version.start_date, version.end_date);
  const cal = input ? buildCalendar(input) : null;
  if (!cal?.ok)
    return {
      ok: false,
      message:
        "Lengkapi tanggal mulai dan selesai kontrak sebelum mengimpor jadwal.",
    };
  const rows = await loadDraftRows(supabase, version.id);
  if (!rows)
    return {
      ok: false,
      message: "RAB tersimpan tidak dapat dimuat. Coba lagi.",
    };
  const basis = scheduleBasis(rows, BASIS_CONTRACT);
  const sheet = data.get("sheet");
  try {
    const r = analyzeScheduleWorkbook(
      readXlsx(upload.bytes),
      {
        fileName: upload.name,
        sha256: upload.sha256,
        sheet: typeof sheet === "string" && sheet ? sheet : null,
      },
      rows,
      basis,
      cal.calendar,
    );
    return {
      ok: true,
      analysis: r.analysis,
      targets: r.entries
        ? scheduleToTargets(deserializeSchedule(r.entries))
        : null,
      basis: basisSnapshot(basis),
    };
  } catch (e) {
    if (e instanceof XlsxError) return { ok: false, message: e.message };
    console.error(
      "schedule.import.read",
      e instanceof Error ? e.name : "unknown",
    );
    return {
      ok: false,
      message: "Berkas belum dapat dibaca. Pastikan berkas Excel tidak rusak.",
    };
  }
}

/** Hak impor diperiksa sebelum berkas dibaca (sama dengan impor RAB). */
async function gate(projectId: unknown): Promise<string | null> {
  if (!isUuid(projectId)) return RELOAD;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return UNCONFIGURED;
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return "Sesi berakhir. Masuk kembali.";
  return importAccessMessage(await canImport(supabase, projectId), "jadwal");
}

/** Pratinjau impor TS: membaca berkas tanpa menulis apa pun. */
export async function previewScheduleImport(
  data: FormData,
): Promise<SchedulePreviewResult> {
  const projectId = data.get("projectId");
  const denied = await gate(projectId);
  if (denied) return { status: "error", message: denied };
  const upload = await readUpload(data);
  if (!upload.ok) return { status: "error", message: upload.message };
  const r = await analyzeUpload(String(projectId), data, upload);
  return r.ok
    ? { status: "ok", analysis: r.analysis }
    : { status: "error", message: r.message };
}

/**
 * Simpan impor TS: berkas dibaca ulang di server (harus sama dengan yang
 * diperiksa), lalu seluruh jadwal draf diganti dalam satu transaksi.
 */
export async function commitScheduleImport(
  data: FormData,
): Promise<ScheduleActionResult> {
  const projectId = data.get("projectId");
  const operationId = data.get("operationId");
  const revision = revisionOf(data.get("expectedRevision"));
  if (!isUuid(operationId) || revision == null)
    return { status: "error", message: RELOAD };
  const denied = await gate(projectId);
  if (denied) return { status: "error", message: denied };
  const upload = await readUpload(data);
  if (!upload.ok) return { status: "error", message: upload.message };
  if (upload.sha256 !== data.get("sha256"))
    return {
      status: "error",
      message:
        "Berkas berbeda dengan yang diperiksa. Periksa ulang sebelum menyimpan.",
    };
  const r = await analyzeUpload(String(projectId), data, upload);
  if (!r.ok) return { status: "error", message: r.message };
  if (r.analysis.errorCount > 0 || !r.targets)
    return {
      status: "error",
      message: `Impor dibatalkan seluruhnya: ${r.analysis.errorCount} kesalahan. Jadwal tidak berubah.`,
    };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { status: "error", message: UNCONFIGURED };
  const { error } = await supabase.rpc("save_schedule", {
    p_project: String(projectId),
    p_expected_revision: revision,
    p_operation_id: operationId,
    p_targets: r.targets,
    p_basis: asJson(r.basis),
    p_source: {
      file_name: upload.name,
      file_sha256: upload.sha256,
      sheet: r.analysis.sheet,
    },
  });
  if (error)
    return failure(
      "schedule.import",
      error,
      "Impor jadwal belum tersimpan. Jadwal tidak berubah.",
    );
  refresh();
  return {
    status: "ok",
    message: `Jadwal ${r.analysis.items} pekerjaan × ${r.analysis.calendarWeeks} minggu diimpor dari ${upload.name} (sheet ${r.analysis.sheet}).`,
  };
}
