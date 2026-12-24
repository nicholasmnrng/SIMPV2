import "server-only";
import { createHash } from "node:crypto";
import type { createSupabaseServerClient } from "@/shared/supabase/server";

/*
 * Bersama impor RAB (T04) dan impor jadwal TS (T05): berkas dibaca dan diberi
 * sidik sha256 di server; hak impor = Administrator atau Team Leader aktif
 * proyek, diperiksa sebelum berkas dibaca (pratinjau maupun simpan).
 */

type Supabase = NonNullable<
  Awaited<ReturnType<typeof createSupabaseServerClient>>
>;

/** Batas berkas impor (sesuai experimental.serverActions.bodySizeLimit). */
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

export interface Upload {
  bytes: Uint8Array;
  name: string;
  sha256: string;
}

export async function readUpload(
  data: FormData,
): Promise<({ ok: true } & Upload) | { ok: false; message: string }> {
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

/** true = boleh, false = ditolak, null = hak belum dapat diperiksa (gagal tertutup). */
export async function canImport(
  supabase: Supabase,
  projectId: string,
): Promise<boolean | null> {
  const admin = await supabase.rpc("is_admin");
  if (admin.error) {
    console.error("import.access", admin.error.code);
    return null;
  }
  if (admin.data) return true;
  const tl = await supabase.rpc("has_project_role", {
    p_project: projectId,
    p_roles: ["team_leader"],
  });
  if (tl.error) {
    console.error("import.access", tl.error.code);
    return null;
  }
  return tl.data === true;
}

/** Pesan baku hasil canImport; null bila boleh. */
export function importAccessMessage(
  allowed: boolean | null,
  what: "RAB" | "jadwal",
): string | null {
  if (allowed == null) return "Hak akses belum dapat diperiksa. Coba lagi.";
  if (!allowed)
    return `Hanya Administrator atau Team Leader proyek ini yang dapat mengimpor ${what}.`;
  return null;
}
