import type { NextRequest } from "next/server";
import { ISSUED_BUCKET } from "@/features/documents/build";
import {
  fileResponse,
  readFormat,
  refuse,
} from "@/features/documents/response";
import { isUuid } from "@/shared/form-state";
import { createSupabaseServerClient } from "@/shared/supabase/server";
import { loadDocumentContext } from "@/features/documents/context";

/** Berkas terbitan persis seperti saat diterbitkan; termasuk untuk Owner. */
export async function GET(
  request: NextRequest,
  { params }: RouteContext<"/akun/proyek/[kode]/dokumen/arsip/[id]">,
) {
  const { kode, id } = await params;
  if (!isUuid(id)) return refuse("none");
  const supabase = await createSupabaseServerClient();
  if (!supabase) return refuse("unconfigured");
  const project = await supabase
    .from("projects")
    .select("id")
    .eq("code", decodeURIComponent(kode))
    .maybeSingle();
  if (project.error) return refuse("unavailable");
  if (!project.data) return refuse("not-found");
  const context = await loadDocumentContext(supabase, project.data.id);
  if (!context) return refuse("unavailable");
  const found = context.publications.find((p) => p.id === id.toLowerCase());
  if (!found) return refuse("none");
  const wanted = readFormat(request.nextUrl.searchParams);
  const { data, error } = await supabase.storage
    .from(ISSUED_BUCKET)
    .download(`${project.data.id}/${found.id}.${wanted.format}`);
  if (error) {
    console.error("document.archive", found.id, error.name);
    return refuse("unavailable");
  }
  return fileResponse(
    new Uint8Array(await data.arrayBuffer()),
    found.fileName,
    wanted,
  );
}
