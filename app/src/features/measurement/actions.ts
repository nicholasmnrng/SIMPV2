"use server";

import { refresh } from "next/cache";
import {
  type DbError,
  isStaleWrite,
  messageForDbError,
} from "@/features/team/db-errors";
import { isUuid } from "@/shared/form-state";
import type { Json } from "@/shared/supabase/database.types";
import { createSupabaseServerClient } from "@/shared/supabase/server";
import type { MeasurementPayloadItem } from "./entry";
import { EVIDENCE_BUCKET } from "./measurement";

/*
 * Hasil ukur mingguan (MG-01–MG-04). Hak, versi, kelengkapan dan jumlah
 * pembagian diperiksa fungsi database dalam satu transaksi.
 */

const UNCONFIGURED = "Layanan belum dikonfigurasi.";
const RELOAD = "Muat ulang halaman.";
const MAX_EVIDENCE_BYTES = 10 * 1024 * 1024;

export type MeasurementResult =
  | { status: "ok"; approvalId: string; draftVersion: number }
  | { status: "error"; message: string; stale: boolean };

const plain = (message: string) =>
  ({ status: "error", message, stale: false }) as const;

function failed(action: string, error: DbError, fallback: string) {
  console.error(action, error.code);
  return {
    status: "error",
    stale: isStaleWrite(error),
    message: messageForDbError(error, fallback),
  } as const;
}

export async function saveMeasurement(input: {
  projectId: string;
  week: number;
  expectedVersion: number;
  revisionReason: string;
  items: MeasurementPayloadItem[];
}): Promise<MeasurementResult> {
  if (
    !isUuid(input?.projectId) ||
    !Number.isInteger(input.week) ||
    !Number.isInteger(input.expectedVersion) ||
    !Array.isArray(input.items)
  )
    return plain(RELOAD);
  const supabase = await createSupabaseServerClient();
  if (!supabase) return plain(UNCONFIGURED);
  const { data, error } = await supabase
    .rpc("save_measurement", {
      p_project: input.projectId,
      p_week: input.week,
      p_expected_version: input.expectedVersion,
      p_revision_reason: String(input.revisionReason ?? ""),
      p_items: input.items as unknown as Json,
    })
    .single();
  if (error)
    return failed("measurement.save", error, "Belum tersimpan. Coba lagi.");
  refresh();
  return {
    status: "ok",
    approvalId: data.approval_id,
    draftVersion: data.draft_version,
  };
}

export async function approveMeasurement(input: {
  approvalId: string;
  draftVersion: number;
  operationId: string;
}): Promise<MeasurementResult> {
  if (
    !isUuid(input?.approvalId) ||
    !isUuid(input.operationId) ||
    !Number.isInteger(input.draftVersion)
  )
    return plain(RELOAD);
  const supabase = await createSupabaseServerClient();
  if (!supabase) return plain(UNCONFIGURED);
  const { error } = await supabase.rpc("approve_measurement", {
    p_approval: input.approvalId,
    p_expected_version: input.draftVersion,
    p_operation_id: input.operationId,
  });
  if (error)
    return failed(
      "measurement.approve",
      error,
      "Minggu belum disahkan. Coba lagi.",
    );
  refresh();
  return { status: "ok", ...input };
}

/** Jenis berkas dari isinya, bukan dari nama. */
function evidenceType(b: Uint8Array): { ext: string; mime: string } | null {
  const starts = (...sig: number[]) => sig.every((n, i) => b[i] === n);
  if (starts(0x25, 0x50, 0x44, 0x46))
    return { ext: "pdf", mime: "application/pdf" };
  if (starts(0xff, 0xd8, 0xff)) return { ext: "jpg", mime: "image/jpeg" };
  if (starts(0x89, 0x50, 0x4e, 0x47)) return { ext: "png", mime: "image/png" };
  return null;
}

/** MG-02: bukti ukur opsional. ID berkas dari klien, unggah ulang = satu berkas. */
export async function uploadEvidence(
  data: FormData,
): Promise<{ status: "ok" | "error"; message: string }> {
  const [project, approval, id, file] = [
    data.get("projectId"),
    data.get("approvalId"),
    data.get("evidenceId"),
    data.get("file"),
  ];
  if (!isUuid(project) || !isUuid(approval) || !isUuid(id))
    return plain(RELOAD);
  if (
    !(file instanceof File) ||
    file.size === 0 ||
    file.size > MAX_EVIDENCE_BYTES
  )
    return plain("Berkas kosong atau lebih dari 10 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = evidenceType(bytes);
  if (!type) return plain("Gunakan berkas PDF, JPEG atau PNG.");
  const supabase = await createSupabaseServerClient();
  if (!supabase) return plain(UNCONFIGURED);
  const path = `${project}/${approval}/${id}.${type.ext}`.toLowerCase();
  const up = await supabase.storage
    .from(EVIDENCE_BUCKET)
    .upload(path, bytes, { contentType: type.mime, upsert: false });
  if (up.error) console.error("measurement.evidence.upload", up.error.name);
  const { error } = await supabase.rpc("set_measurement_evidence", {
    p_id: id,
    p_approval: approval,
    p_path: path,
    p_name: file.name,
  });
  if (error)
    return failed(
      "measurement.evidence.add",
      error,
      "Bukti belum terunggah. Coba lagi.",
    );
  refresh();
  return { status: "ok", message: "" };
}

export async function removeEvidence(input: {
  approvalId: string;
  evidenceId: string;
}): Promise<{ status: "ok" | "error"; message: string }> {
  if (!isUuid(input?.approvalId) || !isUuid(input.evidenceId))
    return plain(RELOAD);
  const supabase = await createSupabaseServerClient();
  if (!supabase) return plain(UNCONFIGURED);
  const found = await supabase
    .from("measurement_evidence")
    .select("path")
    .eq("id", input.evidenceId)
    .eq("approval_id", input.approvalId)
    .maybeSingle();
  if (!found.data) return plain(RELOAD);
  const { error } = await supabase.rpc("set_measurement_evidence", {
    p_id: input.evidenceId,
    p_approval: input.approvalId,
    p_path: found.data.path,
  });
  if (error)
    return failed(
      "measurement.evidence.remove",
      error,
      "Bukti belum dihapus. Coba lagi.",
    );
  const file = await supabase.storage
    .from(EVIDENCE_BUCKET)
    .remove([found.data.path]);
  if (file.error)
    console.error("measurement.evidence.cleanup", file.error.name);
  refresh();
  return { status: "ok", message: "" };
}
