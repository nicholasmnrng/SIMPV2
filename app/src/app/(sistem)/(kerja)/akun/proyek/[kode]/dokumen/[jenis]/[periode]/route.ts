import type { NextRequest } from "next/server";
import { buildDocument } from "@/features/documents/build";
import {
  fileResponse,
  readFormat,
  refuse,
  renderFile,
} from "@/features/documents/response";
import { isDocumentKind } from "@/features/documents/settings";

/** Pratinjau bertanda dari data saat ini; hanya tim internal. */
export async function GET(
  request: NextRequest,
  { params }: RouteContext<"/akun/proyek/[kode]/dokumen/[jenis]/[periode]">,
) {
  const { kode, jenis, periode } = await params;
  if (!isDocumentKind(jenis)) return refuse("none");
  const search = request.nextUrl.searchParams;
  const no = search.get("versi");
  const state = await buildDocument(
    decodeURIComponent(kode),
    jenis,
    periode,
    no !== null && /^\d{1,4}$/.test(no) ? Number(no) : undefined,
  );
  if (state.kind !== "ok") return refuse(state.kind);
  const { fileName, document } = state.data.render(null);
  const wanted = readFormat(search);
  return fileResponse(
    await renderFile(document, wanted.format),
    fileName,
    wanted,
  );
}
