"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { loadContract } from "@/features/rab/contract";
import {
  type DbError,
  isStaleWrite,
  messageForDbError,
} from "@/features/team/db-errors";
import { type FormState, isIsoDate, isUuid } from "@/shared/form-state";
import type { Json } from "@/shared/supabase/database.types";
import { createSupabaseServerClient } from "@/shared/supabase/server";
import { itemPaths } from "@/features/rab/paths";
import { loadSnapshot, PHOTO_BUCKET } from "./daily";
import type { ReportSnapshot } from "./sync";

/*
 * Tindakan laporan harian (T06, T07). Hak, status, versi dan kelengkapan diperiksa
 * oleh fungsi database; di sini bentuk isian diperiksa dan pesan diterjemahkan.
 * Log hanya memuat nama tindakan dan kode kesalahan.
 */

const UNCONFIGURED = "Layanan belum dikonfigurasi.";
const RELOAD = "Muat ulang halaman.";
const MAX_PHOTO_BYTES = 4 * 1024 * 1024;

export type PieceResult =
  | { ok: true; version: number }
  | { ok: false; stale: boolean; message: string };

export type SaveResult =
  | { status: "error"; message: string }
  | {
      status: "ok";
      recap: PieceResult | null;
      contributions: Record<string, PieceResult>;
      photos: Record<string, PieceResult>;
    };

export type SimpleResult = {
  status: "ok" | "error";
  message: string;
  stale?: boolean;
};

const SWITCHED =
  "Akun di perangkat ini sudah berganti. Masuk kembali dengan akun semula untuk menyimpan isian ini.";

/**
 * Isian milik akun yang membuka halaman. Bila akun diganti lewat tab lain, isian
 * itu tidak boleh tercatat atas nama akun baru. null = akun sesuai.
 */
async function accountProblem(
  supabase: NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>,
  owner: unknown,
): Promise<string | null> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) return "Sesi berakhir. Masuk kembali.";
  return data.user.id === owner ? null : SWITCHED;
}

const get = (v: unknown, k: string): unknown =>
  typeof v === "object" && v !== null ? Reflect.get(v, k) : undefined;
const list = (v: unknown): unknown[] =>
  Array.isArray(v) ? v.slice(0, 200) : [];
const str = (v: unknown) => (typeof v === "string" ? v : "");
const int = (v: unknown) =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : -1;

function failed(action: string, error: DbError): PieceResult {
  console.error(action, error.code);
  const generic = ["23514", "22P02", "22001", "22003", "22007", "22008"];
  return {
    ok: false,
    stale: isStaleWrite(error),
    message: generic.includes(error.code ?? "")
      ? "Isian tidak sah atau terlalu panjang. Periksa kembali."
      : messageForDbError(error, "Belum tersimpan. Coba lagi."),
  };
}

/** LH-01: buka laporan tanggal ini, dibuat sekali bila belum ada. */
export async function openDailyReport(
  _prev: FormState,
  data: FormData,
): Promise<FormState> {
  const projectId = data.get("projectId");
  const code = str(data.get("code"));
  const date = data.get("date");
  if (!isUuid(projectId) || !isIsoDate(date) || !code)
    return { status: "error", message: RELOAD };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { status: "error", message: UNCONFIGURED };
  const { error } = await supabase.rpc("open_daily_report", {
    p_project: projectId,
    p_date: date,
  });
  if (error) {
    console.error("report.open", error.code);
    return {
      status: "error",
      message: messageForDbError(
        error,
        "Laporan belum dapat dibuka. Coba lagi.",
      ),
    };
  }
  refresh();
  redirect(`/akun/proyek/${encodeURIComponent(code)}/laporan/${date}`);
}

/** Hapus berkas yang tidak lagi tercatat; kegagalan tidak membatalkan isian. */
async function removeFiles(
  supabase: NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>,
  paths: string[],
) {
  if (!paths.length) return;
  const { error } = await supabase.storage.from(PHOTO_BUCKET).remove(paths);
  if (error) console.error("report.photo.cleanup", error.name);
}

/** Simpan perubahan per bagian; satu bagian gagal tidak menahan bagian lain. */
export async function saveDailyReport(input: unknown): Promise<SaveResult> {
  const revision = get(input, "revisionId");
  if (!isUuid(revision)) return { status: "error", message: RELOAD };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { status: "error", message: UNCONFIGURED };
  const problem = await accountProblem(supabase, get(input, "userId"));
  if (problem) return { status: "error", message: problem };

  const contributions: Record<string, PieceResult> = {};
  const photos: Record<string, PieceResult> = {};
  let recap: PieceResult | null = null;

  const r = get(input, "recap");
  if (r) {
    const { data, error } = await supabase.rpc("save_daily_recap", {
      p_revision: revision,
      p_expected_version: int(get(r, "expectedVersion")),
      p_recap: (get(r, "data") ?? null) as Json,
    });
    recap = error ? failed("report.recap", error) : { ok: true, version: data };
  }
  for (const c of list(get(input, "upserts"))) {
    const id = get(c, "id");
    const item = get(c, "workItemId");
    if (!isUuid(id)) continue;
    if (!isUuid(item)) {
      contributions[id] = { ok: false, stale: false, message: RELOAD };
      continue;
    }
    const { data, error } = await supabase.rpc("save_contribution", {
      p_revision: revision,
      p_id: id,
      p_expected_version: int(get(c, "expectedVersion")),
      p_work_item: item,
      p_location: str(get(c, "location")),
      p_description: str(get(c, "description")),
      p_volume: str(get(c, "volume")),
    });
    contributions[id] = error
      ? failed("report.contribution", error)
      : { ok: true, version: data };
  }
  const orphans: string[] = [];
  for (const c of list(get(input, "deletes"))) {
    const id = get(c, "id");
    if (!isUuid(id)) continue;
    const { data, error } = await supabase.rpc("delete_contribution", {
      p_revision: revision,
      p_id: id,
      p_expected_version: int(get(c, "expectedVersion")),
    });
    if (!error) orphans.push(...(data ?? []));
    contributions[id] = error
      ? failed("report.contribution.delete", error)
      : { ok: true, version: 0 };
  }
  for (const p of list(get(input, "captions"))) {
    const id = get(p, "id");
    if (!isUuid(id)) continue;
    const { error } = await supabase.rpc("edit_report_photo", {
      p_id: id,
      p_caption: str(get(p, "caption")),
    });
    photos[id] = error
      ? failed("report.photo.caption", error)
      : { ok: true, version: 0 };
  }
  for (const id of list(get(input, "photoDeletes"))) {
    if (!isUuid(id)) continue;
    const { data, error } = await supabase.rpc("edit_report_photo", {
      p_id: id,
    });
    if (!error && data) orphans.push(data);
    photos[id] = error
      ? failed("report.photo.delete", error)
      : { ok: true, version: 0 };
  }
  await removeFiles(supabase, orphans);
  return { status: "ok", recap, contributions, photos };
}

/** Keadaan server terbaru, untuk melihat entri rekan dan membandingkan konflik. */
export async function fetchDailyReport(input: {
  code: string;
  date: string;
  pic: string;
}): Promise<ReportSnapshot | null> {
  const code = str(get(input, "code"));
  const date = get(input, "date");
  if (!code || !isIsoDate(date)) return null;
  const state = await loadContract(code, { reportDate: date });
  if (state.kind !== "ok") return null;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;
  const s = await loadSnapshot(
    supabase,
    state.data.project,
    date,
    itemPaths(state.data.rows),
    str(get(input, "pic")),
  );
  return s ?? null;
}

/** Lokasi foto dari formulir; rentang nilainya diperiksa database. */
function locationParams(raw: FormDataEntryValue | null) {
  if (typeof raw !== "string") return {};
  let l: unknown;
  try {
    l = JSON.parse(raw);
  } catch {
    return {};
  }
  const [latitude, longitude, accuracy, source] = [
    get(l, "latitude"),
    get(l, "longitude"),
    get(l, "accuracy"),
    get(l, "source"),
  ];
  if (typeof latitude !== "number" || typeof longitude !== "number") return {};
  return {
    p_latitude: latitude,
    p_longitude: longitude,
    p_location_source: str(source),
    ...(typeof accuracy === "number" ? { p_accuracy: accuracy } : {}),
  };
}

/**
 * LH-04: unggah satu foto. ID foto dibuat klien, sehingga Coba Lagi memakai
 * path yang sama dan tidak menghasilkan foto ganda.
 */
export async function uploadReportPhoto(data: FormData): Promise<SimpleResult> {
  const [project, contribution, id] = [
    data.get("projectId"),
    data.get("contributionId"),
    data.get("photoId"),
  ];
  const file = data.get("file");
  if (!isUuid(project) || !isUuid(contribution) || !isUuid(id))
    return { status: "error", message: RELOAD };
  if (!(file instanceof File) || file.size === 0 || file.size > MAX_PHOTO_BYTES)
    return { status: "error", message: "Foto kosong atau lebih dari 4 MB." };
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff)
    return { status: "error", message: "Berkas ini bukan foto JPEG." };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { status: "error", message: UNCONFIGURED };
  const problem = await accountProblem(supabase, data.get("userId"));
  if (problem) return { status: "error", message: problem };

  const path = `${project}/${contribution}/${id}.jpg`.toLowerCase();
  const up = await supabase.storage
    .from(PHOTO_BUCKET)
    .upload(path, bytes, { contentType: "image/jpeg", upsert: false });
  // Kegagalan "sudah ada" pada percobaan ulang bukan masalah: fungsi berikut
  // yang memastikan berkas benar-benar tersimpan sebelum foto dicatat.
  if (up.error) console.error("report.photo.upload", up.error.name);
  const { error } = await supabase.rpc("add_report_photo", {
    p_id: id,
    p_contribution: contribution,
    p_name: str(data.get("name")) || "foto.jpg",
    ...locationParams(data.get("location")),
  });
  if (error) {
    console.error("report.photo.add", error.code);
    return {
      status: "error",
      message: messageForDbError(error, "Foto belum terunggah. Coba lagi."),
    };
  }
  return { status: "ok", message: "" };
}

export async function submitDailyReport(input: unknown): Promise<SimpleResult> {
  const revision = get(input, "revisionId");
  const operation = get(input, "operationId");
  const seen = get(input, "seen");
  if (!isUuid(revision) || !isUuid(operation) || typeof seen !== "object")
    return { status: "error", message: RELOAD };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { status: "error", message: UNCONFIGURED };
  const problem = await accountProblem(supabase, get(input, "userId"));
  if (problem) return { status: "error", message: problem };
  const { error } = await supabase.rpc("submit_daily_report", {
    p_revision: revision,
    p_expected_recap: int(get(input, "recapVersion")),
    p_seen: seen as Json,
    p_operation_id: operation,
  });
  if (error) {
    console.error("report.submit", error.code);
    return {
      status: "error",
      stale: isStaleWrite(error),
      message: messageForDbError(error, "Laporan belum terkirim. Coba lagi."),
    };
  }
  refresh();
  return { status: "ok", message: "Laporan terkirim." };
}

export type ReportDecision =
  | { kind: "approve"; revisionId: string; reason: string }
  | { kind: "request-revision"; revisionId: string; reason: string }
  | { kind: "open-revision"; reportId: string; reason: string }
  | { kind: "cancel-revision"; revisionId: string; reason: string };

const DECIDED: Record<ReportDecision["kind"], string> = {
  approve: "Laporan disetujui.",
  "request-revision": "Permintaan revisi dikirim ke PIC.",
  "open-revision": "Revisi dibuka.",
  "cancel-revision": "Revisi dibatalkan.",
};

/** Keputusan Team Leader (LH-11). Hak, status dan alasan diperiksa database. */
export async function decideDailyReport(
  decision: ReportDecision,
  operationId: string,
): Promise<SimpleResult> {
  const kind = get(decision, "kind");
  const target =
    get(decision, "revisionId") ?? get(decision, "reportId") ?? null;
  if (!isUuid(target) || !isUuid(operationId))
    return { status: "error", message: RELOAD };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { status: "error", message: UNCONFIGURED };
  const reason = str(get(decision, "reason"));
  const p_operation_id = operationId;
  const run = () => {
    switch (kind) {
      case "approve":
        return supabase.rpc("approve_daily_report", {
          p_revision: target,
          p_self_reason: reason,
          p_operation_id,
        });
      case "request-revision":
        return supabase.rpc("request_daily_revision", {
          p_revision: target,
          p_reason: reason,
          p_operation_id,
        });
      case "open-revision":
        return supabase.rpc("open_daily_revision", {
          p_report: target,
          p_reason: reason,
          p_operation_id,
        });
      case "cancel-revision":
        return supabase.rpc("cancel_daily_revision", {
          p_revision: target,
          p_reason: reason,
          p_operation_id,
        });
      default:
        return null;
    }
  };
  const result = await run();
  if (!result) return { status: "error", message: RELOAD };
  if (result.error) {
    console.error("report.decide", kind, result.error.code);
    return {
      status: "error",
      stale: isStaleWrite(result.error),
      message: messageForDbError(
        result.error,
        "Keputusan belum tersimpan. Coba lagi.",
      ),
    };
  }
  refresh();
  return { status: "ok", message: DECIDED[decision.kind] };
}

/** Catatan Engineer: opsional dan tidak menahan keputusan Team Leader. */
export async function addDailyNote(
  _prev: FormState,
  data: FormData,
): Promise<FormState> {
  const revision = data.get("revisionId");
  const id = data.get("noteId");
  const body = str(data.get("body"));
  if (!isUuid(revision) || !isUuid(id))
    return { status: "error", message: RELOAD };
  if (!body.trim())
    return { status: "error", errors: { body: "Tulis isi catatan." } };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { status: "error", message: UNCONFIGURED };
  const { error } = await supabase.rpc("add_daily_note", {
    p_id: id,
    p_revision: revision,
    p_body: body,
  });
  if (error) {
    console.error("report.note", error.code);
    return {
      status: "error",
      message: messageForDbError(error, "Catatan belum tersimpan. Coba lagi."),
      values: { body },
    };
  }
  refresh();
  return { status: "ok", message: "Catatan tersimpan." };
}
