import "server-only";
import type { OfficeDocument } from "./sheet";
import { toPdf } from "./pdf";
import { toXlsx } from "./xlsx";

/** Jawaban unduhan dan pratinjau berkas. Tidak pernah disimpan di cache bersama. */
export type FileFormat = "pdf" | "xlsx";

export const MIME: Record<FileFormat, string> = {
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

export function readFormat(params: URLSearchParams): {
  format: FileFormat;
  download: boolean;
} {
  const format = params.get("format") === "xlsx" ? "xlsx" : "pdf";
  return { format, download: format === "xlsx" || params.has("unduh") };
}

export const renderFile = async (
  document: OfficeDocument,
  format: FileFormat,
): Promise<Buffer> =>
  format === "pdf" ? await toPdf(document) : toXlsx(document);

export function fileResponse(
  body: Uint8Array,
  name: string,
  { format, download }: { format: FileFormat; download: boolean },
): Response {
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": MIME[format],
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${name}.${format}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export const textResponse = (message: string, status: number): Response =>
  new Response(message, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "private, no-store",
    },
  });

const REFUSAL: Record<string, readonly [string, number]> = {
  "signed-out": ["Sesi berakhir. Masuk kembali untuk membuka dokumen.", 401],
  forbidden: ["Anda tidak dapat membuka dokumen ini.", 403],
  "not-found": ["Proyek tidak ditemukan.", 404],
  none: ["Data untuk dokumen ini belum tersedia.", 404],
  "not-started": ["Proyek belum berjalan.", 404],
};

export function refuse(kind: string): Response {
  const [message, status] = REFUSAL[kind] ?? [
    "Dokumen belum dapat dimuat. Coba lagi.",
    503,
  ];
  return textResponse(message, status);
}
