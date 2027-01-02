"use server";

import { createHash, randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { messageForDbError } from "@/features/team/db-errors";
import { documentType } from "@/shared/file-type";
import { isUuid } from "@/shared/form-state";
import type { Json } from "@/shared/supabase/database.types";
import { createSupabaseAdminClient } from "@/shared/supabase/admin";
import { createSupabaseServerClient } from "@/shared/supabase/server";
import { buildDocument, ISSUED_BUCKET, LOGO_BUCKET } from "./build";
import { latestPublication, loadDocumentContext } from "./context";
import { toPdf } from "./pdf";
import { isInterlacedPng, readPicture } from "./picture";
import { MIME } from "./response";
import {
  DOCUMENT_KINDS,
  type DocumentSettings,
  isDocumentKind,
  KIND_LABEL,
  parseSettings,
  settingsErrors,
} from "./settings";
import { TEMPLATE_VERSION } from "./templates/parts";
import { toXlsx } from "./xlsx";

const RELOAD = "Muat ulang halaman.";
const UNCONFIGURED = "Layanan belum dikonfigurasi.";
const MAX_LOGO_BYTES = 1024 * 1024;

export interface DocumentResult {
  status: "ok" | "error";
  message: string;
  errors?: Record<string, string>;
  /** Pengaturan seperti yang tersimpan, termasuk letak logo baru. */
  saved?: DocumentSettings;
}
const failed = (
  message: string,
  errors?: Record<string, string>,
): DocumentResult => ({ status: "error", message, errors });

const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

/**
 * EX-01–EX-04 • Terbitkan Excel dan PDF dari sumber yang sama. Berkas dibuat
 * server; hak, sumber, kop dan nilai kontrak diperiksa ulang oleh database.
 */
export async function publishDocument(input: {
  id: string;
  code: string;
  kind: string;
  period: string;
  sourceId: string;
  expectedRevision: number;
  settingsRevision: number;
  reason: string;
}): Promise<DocumentResult> {
  if (
    !isUuid(input?.id) ||
    !isUuid(input.sourceId) ||
    !isDocumentKind(input.kind) ||
    typeof input.code !== "string" ||
    typeof input.period !== "string" ||
    !Number.isInteger(input.expectedRevision)
  )
    return failed(RELOAD);
  const id = input.id.toLowerCase();
  const { kind } = input;
  const built = await buildDocument(input.code, kind, input.period);
  if (built.kind !== "ok") return failed(RELOAD);
  const d = built.data;
  if (d.context.publications.some((p) => p.id === id))
    return { status: "ok", message: "" };
  if (!d.context.canIssue)
    return failed("Hanya Team Leader pada proyek aktif yang menerbitkan.");
  const last = latestPublication(d.context, kind, d.period)?.revisionNo ?? 0;
  if (
    d.sourceId !== input.sourceId ||
    d.settingsRevision !== input.settingsRevision ||
    last !== input.expectedRevision
  )
    return failed(`Data dokumen baru saja berubah. ${RELOAD}`);
  if (d.holds.length) return failed(d.holds.join(" "));
  const reason = String(input.reason ?? "").trim();
  if (last > 0 && (reason.length < 3 || reason.length > 500))
    return failed("Tulis alasan 3 sampai 500 karakter.");
  const admin = createSupabaseAdminClient();
  if (!admin) return failed(UNCONFIGURED);

  const { fileName, document } = d.render(last + 1);
  const xlsx = toXlsx(document);
  const pdf = await toPdf(document);
  const bucket = admin.storage.from(ISSUED_BUCKET);
  const path = `${d.project.id}/${id}`;
  // Tanpa upsert: berkas terbitan tidak pernah tertimpa.
  const uploads = await Promise.all([
    bucket.upload(`${path}.xlsx`, xlsx, { contentType: MIME.xlsx }),
    bucket.upload(`${path}.pdf`, pdf, { contentType: MIME.pdf }),
  ]);
  const mine = uploads.flatMap((u) => (u.data ? [u.data.path] : []));
  const discard = async () => {
    if (!mine.length) return;
    const { error } = await bucket.remove(mine);
    if (error) console.error("document.issue.cleanup", id, error.name);
  };
  const broken = uploads.find((u) => u.error);
  if (broken?.error) {
    console.error("document.issue.upload", id, broken.error.name);
    await discard();
    return failed("Berkas belum tersimpan. Coba lagi.");
  }
  const { error } = await d.supabase.rpc("publish_document", {
    p_id: id,
    p_project: d.project.id,
    p_kind: kind,
    p_period: d.period,
    p_source: input.sourceId,
    p_expected_revision: last,
    p_settings_revision: d.settingsRevision,
    p_template: TEMPLATE_VERSION,
    p_file_name: fileName,
    p_xlsx_sha256: sha256(xlsx),
    p_pdf_sha256: sha256(pdf),
    p_reason: reason,
    p_rounding: d.roundingId ?? undefined,
  });
  if (error) {
    console.error("document.issue", id, error.code);
    // Tanpa kode, jawaban hilang di jaringan dan terbitan mungkin sudah tercatat.
    if (error.code) await discard();
    return failed(messageForDbError(error, "Dokumen belum terbit. Coba lagi."));
  }
  refresh();
  return { status: "ok", message: "" };
}

/** PR-05 • Simpan kop, logo, pejabat dan urutan tanda tangan. */
export async function saveDocumentSettings(
  data: FormData,
): Promise<DocumentResult> {
  const project = data.get("projectId");
  const kind = data.get("kind");
  const expected = Number(data.get("revision"));
  const raw = data.get("content");
  if (
    !isUuid(project) ||
    !isDocumentKind(kind) ||
    !Number.isInteger(expected) ||
    typeof raw !== "string"
  )
    return failed(RELOAD);
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return failed(RELOAD);
  }
  const content = parseSettings(parsed);
  const errors = settingsErrors(content);
  const logos: { key: "agencyLogo" | "contractorLogo"; bytes: Uint8Array }[] =
    [];
  for (const key of ["agencyLogo", "contractorLogo"] as const) {
    const file = data.get(`${key}File`);
    if (!(file instanceof File) || !file.size) continue;
    if (file.size > MAX_LOGO_BYTES) {
      errors[key] = "Ukuran logo paling besar 1 MB.";
      continue;
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const picture = readPicture(bytes);
    if (!picture?.width || !picture.height)
      errors[key] = "Gunakan logo PNG atau JPEG.";
    else if (isInterlacedPng(bytes))
      errors[key] =
        "PNG jenis interlaced belum didukung. Simpan ulang sebagai PNG biasa atau JPEG.";
    else logos.push({ key, bytes });
  }
  if (Object.keys(errors).length)
    return failed("Periksa isian yang ditandai.", errors);

  const supabase = await createSupabaseServerClient();
  if (!supabase) return failed(UNCONFIGURED);
  const context = await loadDocumentContext(supabase, project);
  if (!context?.canEdit)
    return failed(
      "Hanya Administrator atau Team Leader yang mengatur dokumen.",
    );

  const admin = logos.length ? createSupabaseAdminClient() : null;
  if (logos.length && !admin) return failed(UNCONFIGURED);
  const uploaded: string[] = [];
  const discard = async () => {
    if (!admin || !uploaded.length) return;
    const { error } = await admin.storage.from(LOGO_BUCKET).remove(uploaded);
    if (error) console.error("document.logo.cleanup", error.name);
  };
  for (const { key, bytes } of logos) {
    const type = documentType(bytes);
    if (!admin || !type) return failed(RELOAD);
    const path = `${project}/${randomUUID()}.${type.ext}`.toLowerCase();
    const { error } = await admin.storage
      .from(LOGO_BUCKET)
      .upload(path, bytes, { contentType: type.mime });
    if (error) {
      console.error("document.logo.upload", error.name);
      await discard();
      return failed("Logo belum tersimpan. Coba lagi.");
    }
    uploaded.push(path);
    content[key] = path;
  }

  const others =
    data.get("all") === "1" ? DOCUMENT_KINDS.filter((k) => k !== kind) : [];
  let saved = 0;
  for (const k of [kind, ...others]) {
    const { error } = await supabase.rpc("save_document_settings", {
      p_operation_id: randomUUID(),
      p_project: project,
      p_kind: k,
      p_expected_revision:
        k === kind ? expected : (context.settings[k]?.revision ?? 0),
      p_content: { ...content } as unknown as Json,
    });
    if (error) {
      console.error("document.settings", error.code);
      const message = messageForDbError(error, "Belum tersimpan. Coba lagi.");
      if (!saved) {
        if (error.code) await discard();
        return failed(message);
      }
      refresh();
      return failed(
        `${KIND_LABEL[kind]} tersimpan, tetapi ${KIND_LABEL[k].toLowerCase()} belum. ${message}`,
      );
    }
    saved++;
  }
  refresh();
  return {
    status: "ok",
    saved: content,
    message: others.length
      ? "Kop dan pejabat tersimpan untuk semua jenis laporan."
      : `Kop dan pejabat ${KIND_LABEL[kind].toLowerCase()} tersimpan.`,
  };
}
