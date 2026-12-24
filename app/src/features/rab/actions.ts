"use server";

import { createHash } from "node:crypto";
import { refresh } from "next/cache";
import {
  type DbError,
  isStaleWrite,
  messageForDbError,
} from "@/features/team/db-errors";
import { type FormState, formValues, isUuid } from "@/shared/form-state";
import { createSupabaseServerClient } from "@/shared/supabase/server";
import { readXlsx, XlsxError } from "@/shared/xlsx/read-xlsx";
import { loadDraftRows, loadVersion } from "./contract";
import {
  assignStableIds,
  IDENTITY_FIELDS,
  parseIdentity,
  parseRabRows,
} from "./contract-input";
import { analyzeWorkbook } from "./import/office-format";
import type { ImportAnalysis } from "./import/types";

/*
 * Tindakan kontrak dan RAB. Isian divalidasi di sini; hak, status proyek,
 * revisi dan aturan RAB diperiksa ulang dalam satu transaksi database.
 * Log hanya memuat nama tindakan dan kode kesalahan (CODE_QUALITY 4).
 */

export interface RabActionResult {
  status: "ok" | "error";
  message: string;
  /** Penulisan usang: muat ulang tanpa menghilangkan isian. */
  stale?: boolean;
}

export type PreviewResult =
  | { status: "ok"; analysis: ImportAnalysis }
  | { status: "error"; message: string };

/** Batas berkas impor (sesuai experimental.serverActions.bodySizeLimit). */
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const UNCONFIGURED = "Layanan belum dikonfigurasi.";

function dbMessage(error: DbError, fallback: string): string {
  // Constraint bawaan PostgreSQL berbahasa Inggris: ganti dengan pesan umum.
  if (
    ["23505", "23514", "22P02", "22007", "22008", "22003"].includes(
      error.code ?? "",
    )
  )
    return "Isian tidak memenuhi aturan kontrak atau RAB. Periksa kembali.";
  return messageForDbError(error, fallback);
}

function failure(
  action: string,
  error: DbError,
  fallback: string,
): RabActionResult {
  console.error(action, error.code);
  return {
    status: "error",
    message: dbMessage(error, fallback),
    stale: isStaleWrite(error),
  };
}

function revisionOf(v: unknown): number | null {
  const n = typeof v === "string" && /^\d{1,9}$/.test(v) ? Number(v) : NaN;
  return Number.isInteger(n) ? n : null;
}

export async function saveContractIdentity(
  _prev: FormState,
  data: FormData,
): Promise<FormState> {
  const values = formValues(data, [
    "projectId",
    "expectedRevision",
    "operationId",
    ...IDENTITY_FIELDS,
  ]);
  const revision = revisionOf(values.expectedRevision);
  if (
    !isUuid(values.projectId) ||
    !isUuid(values.operationId) ||
    revision == null
  )
    return { status: "error", message: "Muat ulang halaman.", values };
  const parsed = parseIdentity(values);
  if (!parsed.ok) return { status: "error", errors: parsed.errors, values };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { status: "error", message: UNCONFIGURED, values };

  const { error } = await supabase.rpc("save_contract_identity", {
    p_project: values.projectId,
    p_expected_revision: revision,
    p_operation_id: values.operationId,
    p_identity: { ...parsed.value },
  });
  if (error) {
    const r = failure(
      "rab.saveIdentity",
      error,
      "Identitas kontrak belum tersimpan. Coba lagi.",
    );
    return {
      status: "error",
      message: r.message,
      values,
      ...(r.stale ? { errors: { stale: "1" } } : {}),
    };
  }
  refresh();
  return { status: "ok", message: "Identitas kontrak tersimpan." };
}

/** Simpan seluruh RAB draf dari editor (satu transaksi). */
export async function saveRabRows(input: unknown): Promise<RabActionResult> {
  const get = (k: string): unknown =>
    typeof input === "object" && input !== null
      ? Reflect.get(input, k)
      : undefined;
  const projectId = get("projectId");
  const operationId = get("operationId");
  const revision = revisionOf(String(get("expectedRevision") ?? ""));
  if (!isUuid(projectId) || !isUuid(operationId) || revision == null)
    return { status: "error", message: "Muat ulang halaman." };
  const parsed = parseRabRows(get("rows"));
  if (!parsed.ok) return { status: "error", message: parsed.message };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { status: "error", message: UNCONFIGURED };

  const { error } = await supabase.rpc("save_rab", {
    p_project: projectId,
    p_expected_revision: revision,
    p_operation_id: operationId,
    p_rows: parsed.rows.map((r) => ({ ...r })),
  });
  if (error) return failure("rab.save", error, "Belum tersimpan. Coba lagi.");
  refresh();
  return { status: "ok", message: "Draf RAB tersimpan." };
}

async function readUpload(
  data: FormData,
): Promise<
  | { ok: true; bytes: Uint8Array; name: string; sha256: string }
  | { ok: false; message: string }
> {
  const file = data.get("file");
  if (!(file instanceof File) || file.size === 0)
    return { ok: false, message: "Pilih berkas Excel (.xlsx)." };
  if (file.size > MAX_FILE_BYTES)
    return {
      ok: false,
      message:
        "Berkas lebih dari 10 MB. Hapus gambar atau sheet yang tidak diperlukan lalu coba lagi.",
    };
  if (/\.xls$/i.test(file.name))
    return {
      ok: false,
      message: "Format .xls lama belum didukung. Simpan ulang sebagai .xlsx.",
    };
  if (!/\.xlsx$/i.test(file.name))
    return { ok: false, message: "Gunakan berkas Excel berakhiran .xlsx." };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  return { ok: true, bytes, name: file.name.slice(0, 200), sha256 };
}

function analyze(
  upload: { bytes: Uint8Array; name: string; sha256: string },
  sheet: string | null,
): ImportAnalysis | string {
  try {
    return analyzeWorkbook(readXlsx(upload.bytes), {
      fileName: upload.name,
      sha256: upload.sha256,
      sheet,
    });
  } catch (e) {
    if (e instanceof XlsxError) return e.message;
    console.error("rab.import.read", e instanceof Error ? e.name : "unknown");
    return "Berkas belum dapat dibaca. Pastikan berkas Excel tidak rusak.";
  }
}

const FORBIDDEN_IMPORT =
  "Hanya Administrator atau Team Leader proyek ini yang dapat mengimpor RAB.";

/**
 * Hak pratinjau sama dengan hak simpan: Administrator atau Team Leader aktif
 * pada proyek ini. Diperiksa sebelum berkas dibaca.
 */
async function canImport(
  supabase: NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>,
  projectId: string,
): Promise<boolean | null> {
  const admin = await supabase.rpc("is_admin");
  if (admin.error) {
    console.error("rab.import.access", admin.error.code);
    return null;
  }
  if (admin.data) return true;
  const tl = await supabase.rpc("has_project_role", {
    p_project: projectId,
    p_roles: ["team_leader"],
  });
  if (tl.error) {
    console.error("rab.import.access", tl.error.code);
    return null;
  }
  return tl.data === true;
}

/** Pratinjau impor: membaca berkas tanpa menulis apa pun. */
export async function previewRabImport(data: FormData): Promise<PreviewResult> {
  const projectId = data.get("projectId");
  if (!isUuid(projectId))
    return { status: "error", message: "Muat ulang halaman." };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { status: "error", message: UNCONFIGURED };
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user)
    return { status: "error", message: "Sesi berakhir. Masuk kembali." };
  const allowed = await canImport(supabase, projectId);
  if (allowed == null)
    return {
      status: "error",
      message: "Hak akses belum dapat diperiksa. Coba lagi.",
    };
  if (!allowed) return { status: "error", message: FORBIDDEN_IMPORT };
  const upload = await readUpload(data);
  if (!upload.ok) return { status: "error", message: upload.message };
  const sheet = data.get("sheet");
  const result = analyze(
    upload,
    typeof sheet === "string" && sheet ? sheet : null,
  );
  return typeof result === "string"
    ? { status: "error", message: result }
    : { status: "ok", analysis: result };
}

/**
 * Simpan impor: berkas dibaca ulang di server (sumber kebenaran), harus sama
 * dengan yang diperiksa, lalu RAB diganti dalam satu transaksi. Satu kesalahan
 * = tidak ada yang tersimpan (IM-02).
 */
export async function commitRabImport(
  data: FormData,
): Promise<RabActionResult> {
  const values = formValues(data, [
    "projectId",
    "expectedRevision",
    "operationId",
    "sheet",
    "sha256",
  ]);
  const revision = revisionOf(values.expectedRevision);
  if (
    !isUuid(values.projectId) ||
    !isUuid(values.operationId) ||
    revision == null
  )
    return { status: "error", message: "Muat ulang halaman." };
  const upload = await readUpload(data);
  if (!upload.ok) return { status: "error", message: upload.message };
  if (upload.sha256 !== values.sha256)
    return {
      status: "error",
      message:
        "Berkas berbeda dengan yang diperiksa. Periksa ulang sebelum menyimpan.",
    };
  const analysis = analyze(upload, values.sheet || null);
  if (typeof analysis === "string")
    return { status: "error", message: analysis };
  if (analysis.errorCount > 0 || !analysis.rab)
    return {
      status: "error",
      message: `Impor dibatalkan seluruhnya: ${analysis.errorCount} kesalahan. Data RAB tidak berubah.`,
    };

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { status: "error", message: UNCONFIGURED };
  const version = await loadVersion(supabase, values.projectId);
  if (!version)
    return {
      status: "error",
      message: "Kontrak proyek tidak dapat dimuat. Muat ulang halaman.",
    };
  const current = await loadDraftRows(supabase, version.id);
  if (!current)
    return {
      status: "error",
      message: "RAB tersimpan tidak dapat dimuat. Coba lagi.",
    };

  const parsed = parseRabRows(assignStableIds(analysis.rab.rows, current));
  if (!parsed.ok) return { status: "error", message: parsed.message };
  const { error } = await supabase.rpc("save_rab", {
    p_project: values.projectId,
    p_expected_revision: revision,
    p_operation_id: values.operationId,
    p_rows: parsed.rows.map((r) => ({ ...r })),
    p_source: {
      file_name: upload.name,
      file_sha256: upload.sha256,
      sheet: analysis.rab.sheet,
    },
  });
  if (error)
    return failure(
      "rab.import",
      error,
      "Impor belum tersimpan. Data RAB tidak berubah.",
    );
  refresh();
  return {
    status: "ok",
    message: `${parsed.rows.length} baris diimpor dari ${upload.name} (sheet ${analysis.rab.sheet}).`,
  };
}
