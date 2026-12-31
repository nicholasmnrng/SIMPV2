import type { NextRequest } from "next/server";
import {
  buildAttachments,
  MAX_ATTACHMENT_DAYS,
} from "@/features/documents/attachments";
import {
  fileResponse,
  readFormat,
  refuse,
  renderFile,
  textResponse,
} from "@/features/documents/response";
import { daysBetween } from "@/features/progress/calc";
import { isIsoDate } from "@/shared/form-state";

/** Rekap tenaga kerja, material, kendala dan foto dari laporan disetujui. */
export async function GET(
  request: NextRequest,
  { params }: RouteContext<"/akun/proyek/[kode]/dokumen/lampiran">,
) {
  const { kode } = await params;
  const search = request.nextUrl.searchParams;
  const from = search.get("dari") ?? "";
  const to = search.get("sampai") ?? "";
  if (!isIsoDate(from) || !isIsoDate(to) || from > to)
    return textResponse("Tanggal awal harus sebelum tanggal akhir.", 400);
  if (daysBetween(from, to) >= MAX_ATTACHMENT_DAYS)
    return textResponse(
      `Pilih paling banyak ${MAX_ATTACHMENT_DAYS} hari per berkas.`,
      400,
    );
  const state = await buildAttachments(decodeURIComponent(kode), from, to);
  if (state.kind === "too-many") return textResponse(state.message, 400);
  if (state.kind !== "ok") return refuse(state.kind);
  const wanted = readFormat(search);
  return fileResponse(
    await renderFile(state.document, wanted.format),
    state.fileName,
    wanted,
  );
}
