"use server";

import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { loadDraftRows } from "@/features/rab/contract";
import {
  analyzeChangeWorkbook,
  type ChangeImport,
} from "@/features/rab/import/change-format";
import { readUpload } from "@/features/rab/upload";
import { type DbError, messageForDbError } from "@/features/team/db-errors";
import {
  documentType,
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_MB,
} from "@/shared/file-type";
import { isUuid } from "@/shared/form-state";
import type { Json } from "@/shared/supabase/database.types";
import { createSupabaseServerClient } from "@/shared/supabase/server";
import { readXlsx, XlsxError } from "@/shared/xlsx/read-xlsx";
import { CONTRACT_BUCKET } from "./changes";
import type { ChangeData } from "./payload";

/*
 * Dokumen perubahan kontrak (CC-01–CC-08). Hak, versi draf, kelengkapan dan
 * syarat aktivasi diperiksa fungsi database dalam satu transaksi.
 */

const UNCONFIGURED = "Layanan belum dikonfigurasi.";
const RELOAD = "Muat ulang halaman.";

type Failure = { status: "error"; message: string };
export type ChangeResult = { status: "ok" } | Failure;

const plain = (message: string): Failure => ({ status: "error", message });

function failed(action: string, error: DbError, fallback: string): Failure {
  console.error(action, error.code);
  return plain(messageForDbError(error, fallback));
}

export async function saveChange(input: {
  projectId: string;
  changeId: string;
  /** 0 = draf baru. */
  expectedVersion: number;
  data: ChangeData;
}): Promise<{ status: "ok"; draftVersion: number } | Failure> {
  if (
    !isUuid(input?.projectId) ||
    !isUuid(input.changeId) ||
    !Number.isInteger(input.expectedVersion)
  )
    return plain(RELOAD);
  const supabase = await createSupabaseServerClient();
  if (!supabase) return plain(UNCONFIGURED);
  const { data, error } = await supabase.rpc("save_contract_change", {
    p_project: input.projectId,
    p_id: input.changeId,
    p_expected_version: input.expectedVersion,
    p_data: input.data as Json,
  });
  if (error)
    return failed("contract.change.save", error, "Belum tersimpan. Coba lagi.");
  refresh();
  return { status: "ok", draftVersion: data };
}

interface Decision {
  changeId: string;
  draftVersion: number;
  operationId: string;
}
const validDecision = (d: Decision) =>
  isUuid(d?.changeId) &&
  isUuid(d.operationId) &&
  Number.isInteger(d.draftVersion);

export async function recordChange(input: Decision): Promise<ChangeResult> {
  if (!validDecision(input)) return plain(RELOAD);
  const supabase = await createSupabaseServerClient();
  if (!supabase) return plain(UNCONFIGURED);
  const { error } = await supabase.rpc("record_contract_change", {
    p_change: input.changeId,
    p_expected_version: input.draftVersion,
    p_operation_id: input.operationId,
  });
  if (error)
    return failed(
      "contract.change.record",
      error,
      "Belum tercatat. Coba lagi.",
    );
  refresh();
  return { status: "ok" };
}

export async function activateChange(input: Decision): Promise<ChangeResult> {
  if (!validDecision(input)) return plain(RELOAD);
  const supabase = await createSupabaseServerClient();
  if (!supabase) return plain(UNCONFIGURED);
  const { error } = await supabase.rpc("activate_contract_change", {
    p_change: input.changeId,
    p_expected_version: input.draftVersion,
    p_operation_id: input.operationId,
  });
  if (error)
    return failed("contract.activate", error, "Belum diaktifkan. Coba lagi.");
  refresh();
  return { status: "ok" };
}

export async function discardChange(input: {
  changeId: string;
  draftVersion: number;
}): Promise<ChangeResult> {
  if (!isUuid(input?.changeId) || !Number.isInteger(input.draftVersion))
    return plain(RELOAD);
  const supabase = await createSupabaseServerClient();
  if (!supabase) return plain(UNCONFIGURED);
  const { data, error } = await supabase.rpc("discard_contract_change", {
    p_change: input.changeId,
    p_expected_version: input.draftVersion,
  });
  if (error)
    return failed(
      "contract.change.discard",
      error,
      "Belum dibatalkan. Coba lagi.",
    );
  if (data.length) {
    const file = await supabase.storage.from(CONTRACT_BUCKET).remove(data);
    if (file.error) console.error("contract.change.cleanup", file.error.name);
  }
  refresh();
  return { status: "ok" };
}

/** CC-02: berkas pendukung atau pengesahan. Unggah ulang ID sama = satu berkas. */
export async function uploadChangeFile(data: FormData): Promise<ChangeResult> {
  const [project, change, id, kind, file] = [
    data.get("projectId"),
    data.get("changeId"),
    data.get("fileId"),
    data.get("kind"),
    data.get("file"),
  ];
  if (
    !isUuid(project) ||
    !isUuid(change) ||
    !isUuid(id) ||
    (kind !== "pendukung" && kind !== "pengesahan")
  )
    return plain(RELOAD);
  if (
    !(file instanceof File) ||
    file.size === 0 ||
    file.size > MAX_UPLOAD_BYTES
  )
    return plain(`Berkas kosong atau lebih dari ${MAX_UPLOAD_MB} MB.`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = documentType(bytes);
  if (!type) return plain("Gunakan berkas PDF, JPEG atau PNG.");
  const supabase = await createSupabaseServerClient();
  if (!supabase) return plain(UNCONFIGURED);
  const path = `${project}/${change}/${id}.${type.ext}`.toLowerCase();
  const up = await supabase.storage
    .from(CONTRACT_BUCKET)
    .upload(path, bytes, { contentType: type.mime, upsert: false });
  if (up.error) console.error("contract.file.upload", up.error.name);
  const { error } = await supabase.rpc("set_contract_change_file", {
    p_id: id,
    p_change: change,
    p_path: path,
    p_kind: kind,
    p_name: file.name,
  });
  if (error)
    return failed(
      "contract.file.add",
      error,
      "Berkas belum terunggah. Coba lagi.",
    );
  refresh();
  return { status: "ok" };
}

export async function removeChangeFile(input: {
  changeId: string;
  fileId: string;
}): Promise<ChangeResult> {
  if (!isUuid(input?.changeId) || !isUuid(input.fileId)) return plain(RELOAD);
  const supabase = await createSupabaseServerClient();
  if (!supabase) return plain(UNCONFIGURED);
  const found = await supabase
    .from("contract_change_files")
    .select("path")
    .eq("id", input.fileId)
    .eq("change_id", input.changeId)
    .maybeSingle();
  if (!found.data) return plain(RELOAD);
  const { error } = await supabase.rpc("set_contract_change_file", {
    p_id: input.fileId,
    p_change: input.changeId,
    p_path: found.data.path,
  });
  if (error)
    return failed(
      "contract.file.remove",
      error,
      "Berkas belum dihapus. Coba lagi.",
    );
  const file = await supabase.storage
    .from(CONTRACT_BUCKET)
    .remove([found.data.path]);
  if (file.error) console.error("contract.file.cleanup", file.error.name);
  refresh();
  return { status: "ok" };
}

/** CC-03: periksa tabel CCO dari Excel terhadap kontrak dasar. Tidak menulis data. */
export async function previewChangeImport(
  data: FormData,
): Promise<{ status: "ok"; result: ChangeImport } | Failure> {
  const changeId = data.get("changeId");
  if (!isUuid(changeId)) return plain(RELOAD);
  const supabase = await createSupabaseServerClient();
  if (!supabase) return plain(UNCONFIGURED);
  const change = await supabase
    .from("contract_changes")
    .select("project_id, base_version_id, status")
    .eq("id", changeId)
    .maybeSingle();
  if (!change.data || change.data.status !== "draf") return plain(RELOAD);
  const leader = await supabase.rpc("has_project_role", {
    p_project: change.data.project_id,
    p_roles: ["team_leader"],
  });
  if (leader.error || !leader.data)
    return plain("Hanya Team Leader proyek ini yang mengimpor perubahan.");
  const upload = await readUpload(data);
  if (!upload.ok) return plain(upload.message);
  const base = await loadDraftRows(supabase, change.data.base_version_id);
  if (!base) return plain("Kontrak dasar belum dapat dimuat. Coba lagi.");
  try {
    const result = analyzeChangeWorkbook(
      readXlsx(upload.bytes),
      upload.name,
      base,
      randomUUID,
    );
    return result
      ? { status: "ok", result }
      : plain(
          "Tabel perubahan tidak ditemukan. Sheet harus memuat kolom NO, URAIAN PEKERJAAN, SAT, VOLUME, TAMBAH dan KURANG.",
        );
  } catch (e) {
    if (e instanceof XlsxError) return plain(e.message);
    console.error("contract.import", e instanceof Error ? e.name : "unknown");
    return plain(
      "Berkas belum dapat dibaca. Pastikan berkas Excel tidak rusak.",
    );
  }
}
