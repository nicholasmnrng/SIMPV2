"use server";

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
import { isRoundingMethod } from "./rounding";
import { analyzeWorkbook } from "./import/office-format";
import type { ImportAnalysis } from "./import/types";
import { canImport, importAccessMessage, readUpload } from "./upload";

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

/** K5.9 • Catat, ganti atau cabut ketentuan pembulatan satu versi kontrak. */
export async function saveContractRounding(
  _prev: FormState,
  data: FormData,
): Promise<FormState> {
  const values = formValues(data, [
    "versionId",
    "expectedRevision",
    "operationId",
    "method",
    "unit",
    "basis",
    "reason",
  ]);
  const revision = revisionOf(values.expectedRevision);
  if (
    !isUuid(values.versionId) ||
    !isUuid(values.operationId) ||
    revision == null
  )
    return { status: "error", message: "Muat ulang halaman.", values };
  const revoke = values.method === "cabut";
  const basis = (values.basis ?? "").trim();
  const reason = (values.reason ?? "").trim();
  const errors: Record<string, string> = {};
  if (!revoke) {
    if (!isRoundingMethod(values.method))
      errors.method = "Pilih cara pembulatan sesuai kontrak.";
    if (!/^10{0,6}$/.test(values.unit ?? ""))
      errors.unit = "Pilih kelipatan sesuai kontrak.";
    if (basis.length < 3 || basis.length > 300)
      errors.basis = "Tulis pasal atau dokumen dasarnya, 3 sampai 300 huruf.";
  }
  if (revision > 0 && (reason.length < 3 || reason.length > 500))
    errors.reason = "Tulis alasan perubahan, 3 sampai 500 huruf.";
  if (Object.keys(errors).length) return { status: "error", errors, values };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { status: "error", message: UNCONFIGURED, values };
  const { error } = await supabase.rpc("save_contract_rounding", {
    p_id: values.operationId,
    p_version: values.versionId,
    p_expected_revision: revision,
    p_method: revoke ? "" : (values.method ?? ""),
    p_unit: revoke ? 1 : Number(values.unit),
    p_basis: revoke ? "" : basis,
    p_reason: reason,
  });
  if (error) {
    const r = failure(
      "rab.saveRounding",
      error,
      "Ketentuan pembulatan belum tersimpan. Coba lagi.",
    );
    return { status: "error", message: r.message, values };
  }
  refresh();
  return { status: "ok", message: "Ketentuan pembulatan tersimpan." };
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

/**
 * Pratinjau impor: membaca berkas tanpa menulis apa pun. Hak sama dengan hak
 * simpan (Administrator atau Team Leader aktif proyek), diperiksa sebelum
 * berkas dibaca.
 */
export async function previewRabImport(data: FormData): Promise<PreviewResult> {
  const projectId = data.get("projectId");
  if (!isUuid(projectId))
    return { status: "error", message: "Muat ulang halaman." };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { status: "error", message: UNCONFIGURED };
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user)
    return { status: "error", message: "Sesi berakhir. Masuk kembali." };
  const denied = importAccessMessage(
    await canImport(supabase, projectId),
    "RAB",
  );
  if (denied) return { status: "error", message: denied };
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
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { status: "error", message: UNCONFIGURED };
  const denied = importAccessMessage(
    await canImport(supabase, values.projectId),
    "RAB",
  );
  if (denied) return { status: "error", message: denied };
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
