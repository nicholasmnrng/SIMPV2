"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { type FormState, formValues } from "@/shared/form-state";
import { createSupabaseServerClient } from "@/shared/supabase/server";
import { type DbError, isStaleWrite, messageForDbError } from "./db-errors";
import {
  PROJECT_STATUSES,
  parseEndMember,
  parseNewMember,
  parseNewProject,
  parsePicTransfer,
  parseStatusChange,
} from "./input";

/*
 * Tindakan tim dan proyek. Isian divalidasi di sini; hak, status proyek dan
 * aturan periode diperiksa ulang oleh RLS, trigger dan fungsi transaksi.
 * Log hanya memuat nama tindakan dan kode kesalahan (CODE_QUALITY 4).
 */

const UNCONFIGURED: FormState = {
  status: "error",
  message: "Layanan belum dikonfigurasi.",
};

function failed(
  action: string,
  error: DbError,
  fallback: string,
  values: Record<string, string>,
): FormState {
  console.error(action, error.code);
  return {
    status: "error",
    message: messageForDbError(error, fallback),
    values,
  };
}

export async function createProject(
  _prev: FormState,
  data: FormData,
): Promise<FormState> {
  const values = formValues(data, ["code", "name", "timezone"]);
  const parsed = parseNewProject(values);
  if (!parsed.ok) return { status: "error", errors: parsed.errors, values };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return UNCONFIGURED;

  const { error } = await supabase.from("projects").insert(parsed.value);
  if (error)
    return failed(
      "team.createProject",
      error,
      "Proyek belum dapat dibuat. Coba lagi.",
      values,
    );
  redirect(`/akun/proyek/${encodeURIComponent(parsed.value.code)}`);
}

export async function addMember(
  _prev: FormState,
  data: FormData,
): Promise<FormState> {
  const values = formValues(data, [
    "projectId",
    "userId",
    "role",
    "activeFrom",
    "activeUntil",
  ]);
  const parsed = parseNewMember(values);
  if (!parsed.ok) return { status: "error", errors: parsed.errors, values };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return UNCONFIGURED;

  const m = parsed.value;
  const { error } = await supabase.from("project_members").insert({
    project_id: m.projectId,
    user_id: m.userId,
    role: m.role,
    active_from: m.activeFrom,
    active_until: m.activeUntil,
  });
  if (error)
    return failed(
      "team.addMember",
      error,
      "Anggota belum dapat ditambahkan. Coba lagi.",
      values,
    );
  refresh();
  return { status: "ok", message: "Anggota ditambahkan ke tim." };
}

export async function endMember(
  _prev: FormState,
  data: FormData,
): Promise<FormState> {
  const values = formValues(data, ["memberId", "activeUntil"]);
  const parsed = parseEndMember(values);
  if (!parsed.ok) return { status: "error", errors: parsed.errors, values };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return UNCONFIGURED;

  const { data: rows, error } = await supabase
    .from("project_members")
    .update({ active_until: parsed.value.activeUntil })
    .eq("id", parsed.value.memberId)
    .select("id");
  if (error)
    return failed(
      "team.endMember",
      error,
      "Penugasan belum dapat diakhiri. Coba lagi.",
      values,
    );
  // RLS menyaring baris yang tidak boleh diubah: tidak ada baris = tidak berhak.
  if (!rows.length)
    return failed("team.endMember", { code: "42501" }, "", values);
  refresh();
  return {
    status: "ok",
    message: "Penugasan diakhiri. Riwayat tetap tersimpan.",
  };
}

export async function transferPic(
  _prev: FormState,
  data: FormData,
): Promise<FormState> {
  const values = formValues(data, [
    "projectId",
    "newUserId",
    "start",
    "reason",
    "expectedMemberId",
    "operationId",
    "keepPrevious",
  ]);
  const parsed = parsePicTransfer(values);
  if (!parsed.ok) return { status: "error", errors: parsed.errors, values };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return UNCONFIGURED;

  const t = parsed.value;
  const { error } = await supabase.rpc("transfer_pic", {
    p_project: t.projectId,
    p_new_user: t.newUserId,
    p_start: t.start,
    p_reason: t.reason,
    p_operation_id: t.operationId,
    p_keep_previous: t.keepPrevious,
    ...(t.expectedMemberId ? { p_expected_member: t.expectedMemberId } : {}),
  });
  if (error) {
    const state = failed(
      "team.transferPic",
      error,
      "PIC belum dapat diganti. Coba lagi.",
      values,
    );
    // Versi usang: isian dipertahankan, pengguna memuat ulang daftar tim.
    return isStaleWrite(error) ? { ...state, errors: { stale: "1" } } : state;
  }
  refresh();
  return { status: "ok", message: "PIC diganti. Riwayat pergantian tercatat." };
}

export async function changeProjectStatus(
  _prev: FormState,
  data: FormData,
): Promise<FormState> {
  const values = formValues(data, [
    "projectId",
    "currentStatus",
    "status",
    "reason",
    "operationId",
  ]);
  const current = PROJECT_STATUSES.find((s) => s === values.currentStatus);
  if (!current)
    return { status: "error", message: "Muat ulang halaman.", values };
  const parsed = parseStatusChange(values, current);
  if (!parsed.ok) return { status: "error", errors: parsed.errors, values };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return UNCONFIGURED;

  const s = parsed.value;
  const { error } = await supabase.rpc("set_project_status", {
    p_project: s.projectId,
    p_status: s.status,
    p_reason: s.reason,
    p_operation_id: s.operationId,
  });
  if (error)
    return failed(
      "team.changeProjectStatus",
      error,
      "Status proyek belum dapat diubah. Coba lagi.",
      values,
    );
  refresh();
  return { status: "ok", message: "Status proyek diperbarui." };
}
