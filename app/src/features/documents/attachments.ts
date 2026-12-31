import "server-only";
import {
  loadOfficialBasis,
  loadOfficialProject,
  type OfficialState,
  type Supabase,
} from "@/features/owner/official-data";
import { parseContent } from "@/features/owner/report";
import { itemPaths } from "@/features/rab/paths";
import { toDailyReport } from "@/features/reports/content";
import { PHOTO_BUCKET } from "@/features/reports/daily";
import { formatDateRange, formatDateShortYear } from "@/lib/format";
import { field, number, text } from "@/shared/json";
import { readPicture } from "./picture";
import type { OfficeDocument } from "./sheet";
import {
  type AttachmentPhoto,
  attachmentSheets,
} from "./templates/attachments";

export const MAX_ATTACHMENT_DAYS = 31;
/** Batas agar satu berkas tetap dapat dibuka di HP; tidak ada foto yang dibuang diam-diam. */
export const MAX_ATTACHMENT_PHOTOS = 100;
const PARALLEL = 6;

export type AttachmentState =
  | Exclude<OfficialState, { kind: "ok" }>
  | { kind: "too-many"; message: string }
  | { kind: "ok"; fileName: string; document: OfficeDocument };

async function loadPictures(
  supabase: Supabase,
  paths: readonly string[],
): Promise<Map<string, Uint8Array>> {
  const out = new Map<string, Uint8Array>();
  for (let i = 0; i < paths.length; i += PARALLEL)
    await Promise.all(
      paths.slice(i, i + PARALLEL).map(async (path) => {
        const { data, error } = await supabase.storage
          .from(PHOTO_BUCKET)
          .download(path);
        if (error) console.error("document.photo", error.name);
        else out.set(path, new Uint8Array(await data.arrayBuffer()));
      }),
    );
  return out;
}

/** Rekap tenaga kerja, material, kendala dan foto dari laporan yang disetujui. */
export async function buildAttachments(
  code: string,
  from: string,
  to: string,
): Promise<AttachmentState> {
  const state = await loadOfficialProject(code);
  if (state.kind !== "ok") return state;
  const { supabase, data: d } = state;
  const { project, versions } = d;
  const { data, error } = await supabase.rpc("get_approved_reports", {
    p_project: project.id,
    p_from: from,
    p_to: to,
  });
  if (error) {
    console.error("document.attachments", error.code);
    return { kind: "unavailable" };
  }
  const found = (Array.isArray(data) ? data : []).map((r) => ({
    raw: r,
    content: parseContent(r),
    date: text(field(r, "report_date")) ?? "",
    versionId: text(field(r, "contract_version_id")) ?? "",
  }));
  const photoPaths = found.flatMap((r) =>
    r.content.daily_contributions.flatMap((c) =>
      c.daily_photos.map((p) => p.path),
    ),
  );
  if (photoPaths.length > MAX_ATTACHMENT_PHOTOS)
    return {
      kind: "too-many",
      message: `Periode ini memuat ${photoPaths.length} foto. Pilih rentang lebih pendek, paling banyak ${MAX_ATTACHMENT_PHOTOS} foto per berkas.`,
    };
  const used = versions.filter((v) => found.some((r) => r.versionId === v.id));
  const [bases, pictures] = await Promise.all([
    Promise.all(used.map((v) => loadOfficialBasis(supabase, project.id, v))),
    loadPictures(supabase, photoPaths),
  ]);
  if (bases.includes(null)) return { kind: "unavailable" };
  const items = new Map(
    bases.flatMap((b) => {
      if (!b) return [];
      const paths = itemPaths(b.rows);
      const names = new Map(b.rows.map((r) => [r.id, r.description]));
      return [[b.version.id, { paths, names }] as const];
    }),
  );
  const photos: AttachmentPhoto[] = [];
  const reports = found.map((r) => {
    const own = items.get(r.versionId);
    const paths = own?.paths ?? new Map<string, string>();
    for (const c of r.content.daily_contributions)
      for (const p of c.daily_photos) {
        const bytes = pictures.get(p.path);
        photos.push({
          picture: bytes ? readPicture(bytes) : null,
          date: formatDateShortYear(r.date),
          item: [
            paths.get(c.work_item_id) ?? "",
            own?.names.get(c.work_item_id) ?? "",
          ]
            .join(" ")
            .trim(),
          location: c.location,
          caption: p.caption,
        });
      }
    return {
      date: formatDateShortYear(r.date),
      report: toDailyReport(
        project.code,
        {
          id: text(field(r.raw, "id")) ?? "",
          date: r.date,
          no: number(field(r.raw, "report_no")) ?? 0,
          status: "disetujui",
          pic: "",
          revisionReason: null,
          revisionNo: 0,
          submittedAt: null,
          updatedAt: "",
        },
        r.content,
        paths,
        new Map(),
      ),
    };
  });
  const fileName = `${project.code.replace(/[^A-Za-z0-9-]+/g, "-")}_Lampiran_${from}_sd_${to}`;
  const sheets = attachmentSheets({
    head: {
      projectName: project.name,
      footer: fileName.replaceAll("_", " • "),
    },
    range: formatDateRange(from, to),
    source: `Sumber: ${reports.length} laporan harian yang disetujui, dibuat ${formatDateShortYear(d.today)}`,
    reports,
    photos,
  });
  return {
    kind: "ok",
    fileName,
    document: { title: fileName, sheets, printed: sheets.map((s) => s.name) },
  };
}
