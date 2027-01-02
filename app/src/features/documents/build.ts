import "server-only";
import { basisOfRows } from "@/features/measurement/official";
import { contractMonthOf } from "@/features/measurement/periods";
import { officialByWeek } from "@/features/measurement/progress";
import {
  loadOfficialBasis,
  loadOfficialProject,
  type OfficialState,
  type OfficialVersion,
  type Supabase,
} from "@/features/owner/official-data";
import { addDays, daysBetween } from "@/features/progress/calc";
import {
  loadMonthRecap,
  loadParts,
  loadRecapIndex,
  weeksOf,
} from "@/features/recap/load";
import {
  sumParts,
  targetAt,
  volumesByWeek,
  weekSources,
} from "@/features/recap/recap";
import { loadReportPage } from "@/features/reports/daily";
import { PROP_DP } from "@/features/schedule/engine";
import { formatDateLong } from "@/lib/format";
import { createSupabaseServerClient } from "@/shared/supabase/server";
import {
  type DocumentContext,
  loadDocumentContext,
  type Publication,
} from "./context";
import { readPicture } from "./picture";
import { defaultSettings, type DocumentKind, KIND_CODE } from "./settings";
import type { OfficeDocument, Picture, Sheet } from "./sheet";
import { scheduleSource } from "./source";
import { dailySheet } from "./templates/daily";
import { type DocumentHead, supportHead } from "./templates/parts";
import { progressSheet } from "./templates/progress";
import { scheduleSheets } from "./templates/schedule";

/*
 * EX-01 • Mengumpulkan data satu dokumen dengan hak pengguna yang sedang masuk,
 * lalu menyusun lembarnya. Semua angka berasal dari pemuat laporan yang sama
 * dengan layar; di sini tidak ada perhitungan progres baru.
 */

export const LOGO_BUCKET = "dokumen-logo";
export const ISSUED_BUCKET = "dokumen-terbit";

/** Isi yang siap dicetak; `sheets` dipanggil setelah kop dan tandanya pasti. */
interface Content {
  version: { id: string; label: string; documentNumber: string };
  /** Versi resmi yang dapat diterbitkan; null = draf atau pratinjau. */
  sourceId: string | null;
  period: string;
  /** Tanda bila belum resmi. */
  draft: string;
  holds: string[];
  sheets: (
    head: DocumentHead,
    publications: readonly Publication[],
  ) => { all: Sheet[]; printed: string[] };
}

export interface BuiltDocument {
  supabase: Supabase;
  project: { id: string; code: string; name: string };
  context: DocumentContext;
  period: string;
  sourceId: string | null;
  /** Yang menahan penerbitan resmi. */
  holds: string[];
  settingsRevision: number;
  /** Ketentuan pembulatan yang tercetak; diperiksa ulang saat terbit. */
  roundingId: string | null;
  /** revision null = pratinjau bertanda. */
  render: (revision: number | null) => {
    fileName: string;
    document: OfficeDocument;
  };
}

export type BuildState =
  | Exclude<OfficialState, { kind: "ok" }>
  | { kind: "none" }
  | { kind: "ok"; data: BuiltDocument };

const toScaled = (percent: number | null) =>
  percent === null ? null : BigInt(Math.round(percent * 10 ** PROP_DP));

const slashDate = (iso: string) => iso.split("-").reverse().join("/");

type Loaded =
  | Exclude<BuildState, { kind: "ok" }>
  | {
      kind: "ok";
      supabase: Supabase;
      project: BuiltDocument["project"];
      content: Content;
    };

async function daily(code: string, date: string, no?: number): Promise<Loaded> {
  const first = await loadReportPage(code, date, no);
  if (first.kind !== "ok") return first;
  const inUse = first.data.snapshot?.versions.find((v) => v.inUse);
  // Tanpa pilihan versi, yang dicetak adalah versi yang disetujui bila ada.
  const state =
    no === undefined && inUse && inUse.id !== first.data.snapshot?.revisionId
      ? await loadReportPage(code, date, inUse.no)
      : first;
  if (state.kind !== "ok") return state;
  const { contract, snapshot, context } = state.data;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { kind: "unconfigured" };
  if (!snapshot) return { kind: "none" };
  const { startDate, endDate, documentNumber } = contract.identity;
  const official = snapshot.revisionId === inUse?.id;
  return {
    kind: "ok",
    supabase,
    project: contract.project,
    content: {
      version: {
        id: contract.version.id,
        label: contract.version.label,
        documentNumber,
      },
      sourceId: official ? snapshot.revisionId : null,
      period: date,
      draft: "DRAF • BELUM DISETUJUI",
      holds: [],
      sheets: (head) => {
        const sheet = dailySheet({
          head,
          report: snapshot.report,
          date: slashDate(date),
          weekNo: context.identity.weekNumber,
          dayNo: context.identity.dayNumber,
          totalDays: daysBetween(startDate, endDate) + 1,
          items: new Map(context.items.map((i) => [i.code, i])),
          mark: head.mark,
        });
        return { all: [sheet], printed: [sheet.name] };
      },
    },
  };
}

const versionOf = (v: OfficialVersion) => ({
  id: v.id,
  label: v.label,
  documentNumber: v.documentNumber,
});

/** Revisi terbitan minggu yang dibuat dari pengesahan ini; null = belum terbit. */
export function issuedRevision(
  publications: readonly Publication[],
  week: number,
  sourceId: string,
): number | null {
  const own = publications.filter(
    (p) =>
      p.kind === "mingguan" &&
      p.period === String(week) &&
      p.sourceId === sourceId,
  );
  return own.length ? Math.max(...own.map((p) => p.revisionNo)) : null;
}

async function weekly(code: string, weekNo: number): Promise<Loaded> {
  const state = await loadRecapIndex(code);
  if (state.kind !== "ok") return state;
  const { supabase, data: index } = state;
  const { project, versions } = index.official;
  const shown = index.approvals.find((a) => a.week === weekNo && a.active);
  const contract = versions.find((v) => v.id === shown?.contractVersionId);
  if (!shown || !contract) return { kind: "none" };
  const sources = weekSources(index.approvals, shown);
  const [parts, basis] = await Promise.all([
    loadParts(
      supabase,
      project.id,
      sources.map((s) => s.id),
    ),
    loadOfficialBasis(supabase, project.id, contract),
  ]);
  if (!parts || !basis) return { kind: "unavailable" };
  const weeks = weeksOf(contract);
  const byWeek = volumesByWeek(sources, parts);
  return {
    kind: "ok",
    supabase,
    project,
    content: {
      version: versionOf(contract),
      sourceId: shown.id,
      period: String(weekNo),
      draft: "PRATINJAU • BELUM DITERBITKAN",
      holds: index.flagged.includes(weekNo)
        ? ["Minggu ini perlu ditinjau dan disahkan ulang."]
        : [],
      sheets: (main, publications) => {
        // M1…Mn seperti master: "minggu lalu" menunjuk sheet sebelumnya.
        const all = sources.flatMap((s, i) => {
          const week = weeks[s.week - 1];
          if (!week) return [];
          const earlier = new Set(sources.slice(0, i).map((x) => x.id));
          const target = targetAt(basis, weeks, byWeek, week.end);
          const head =
            s.week === weekNo
              ? main
              : supportHead(main, {
                  document: footerOf(
                    documentStem(project.code, "mingguan", String(s.week)),
                  ),
                  revision: issuedRevision(publications, s.week, s.id),
                  owner: `M${String(weekNo).padStart(2, "0")}`,
                });
          return progressSheet({
            kind: "mingguan",
            head,
            rows: basis.rows,
            period: {
              sheet: `M${s.week}`,
              no: s.week,
              week: s.week,
              month: contractMonthOf(contract.startDate, week.end),
              start: formatDateLong(week.start),
              end: formatDateLong(week.end),
              dayNo: daysBetween(contract.startDate, week.end) + 1,
              totalDays: daysBetween(contract.startDate, contract.endDate) + 1,
              before: sumParts(parts.filter((p) => earlier.has(p.approval))),
              during: byWeek.get(s.week) ?? new Map(),
              previous: i ? `M${sources[i - 1]?.week}` : null,
              target: toScaled(target?.target ?? null),
              mark: head.mark,
            },
          });
        });
        return { all, printed: [`M${weekNo}`] };
      },
    },
  };
}

async function monthly(code: string, month: number): Promise<Loaded> {
  const state = await loadMonthRecap(code, month);
  if (state.kind === "none") return { kind: "none" };
  if (state.kind !== "ok") return state;
  const d = state.data;
  const { project } = d.index.official;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { kind: "unconfigured" };
  const basis = await loadOfficialBasis(supabase, project.id, d.contract);
  if (!basis) return { kind: "unavailable" };
  const { contract, recap, period } = d;
  const end = d.closedOn ?? period.end;
  const weeks = weeksOf(contract);
  return {
    kind: "ok",
    supabase,
    project,
    content: {
      version: versionOf(contract),
      sourceId: d.shown?.id ?? null,
      period: String(month),
      draft: d.shown
        ? "PRATINJAU • BELUM DITERBITKAN"
        : "PRATINJAU • REKAP BULAN BELUM TERBIT",
      holds:
        d.entry.status === "perlu-ditinjau"
          ? ["Rekap bulan ini perlu ditinjau dan diterbitkan ulang."]
          : [],
      sheets: (head) => {
        const sheet = progressSheet({
          kind: "bulanan",
          head,
          rows: basis.rows,
          period: {
            sheet: `B${month}`,
            no: month,
            week: weeks.find((w) => w.end >= end)?.n ?? weeks.length,
            month,
            start: formatDateLong(period.start),
            end: formatDateLong(end),
            dayNo: daysBetween(contract.startDate, end) + 1,
            totalDays: daysBetween(contract.startDate, contract.endDate) + 1,
            before: new Map(recap.rows.map((r) => [r.id, r.before])),
            during: new Map(recap.rows.map((r) => [r.id, r.during])),
            previous: null,
            target: toScaled(d.target?.target ?? null),
            mark: head.mark,
          },
        });
        return { all: [sheet], printed: [sheet.name] };
      },
    },
  };
}

async function schedule(code: string): Promise<Loaded> {
  const state = await loadOfficialProject(code);
  if (state.kind !== "ok") return state;
  const { supabase, data: d } = state;
  const basis = await loadOfficialBasis(supabase, d.project.id, d.current);
  if (!basis) return { kind: "unavailable" };
  const realization = officialByWeek(
    basis.rows,
    basisOfRows(basis.rows).work,
    new Map(d.weeks.map((w) => [w.week, w.volumes])),
    d.calendar.weeks.length,
  );
  const closed = realization.filter((v) => v !== null).length;
  const other = d.weeks.some((w) => w.contractVersionId !== d.current.id);
  return {
    kind: "ok",
    supabase,
    project: d.project,
    content: {
      version: versionOf(d.current),
      sourceId: scheduleSource(
        d.current.id,
        d.weeks.filter((w) => w.week <= closed),
      ),
      period: String(closed),
      draft: "PRATINJAU • BELUM DITERBITKAN",
      holds: [],
      sheets: (head) => {
        const all = scheduleSheets({
          head,
          rows: basis.rows,
          entries: basis.entries,
          calendar: d.calendar,
          start: formatDateLong(d.calendar.start),
          end: formatDateLong(d.calendar.end),
          realization,
          mark: head.mark,
          note: other
            ? `Realisasi dihitung dengan ${d.current.label}; sebagian minggu disahkan memakai versi kontrak sebelumnya.`
            : null,
        });
        return { all, printed: all.map((s) => s.name) };
      },
    },
  };
}

async function loadLogo(
  supabase: Supabase,
  path: string,
): Promise<Picture | null> {
  if (!path) return null;
  const { data, error } = await supabase.storage
    .from(LOGO_BUCKET)
    .download(path);
  if (error) {
    console.error("document.logo", error.name);
    return null;
  }
  return readPicture(new Uint8Array(await data.arrayBuffer()));
}

const FILE_KIND: Record<DocumentKind, string> = {
  harian: "Harian",
  mingguan: "Mingguan",
  bulanan: "Bulanan",
  jadwal: "TimeSchedule",
};

/** Kode proyek, jenis dan periode. */
function documentStem(code: string, kind: DocumentKind, period: string) {
  const safe = code.replace(/[^A-Za-z0-9-]+/g, "-");
  const at = kind === "harian" ? period : period.padStart(2, "0");
  return `${safe}_${FILE_KIND[kind]}_${kind === "harian" ? "" : KIND_CODE[kind]}${at}`;
}

/** EX-03 • Kode proyek, jenis, periode dan revisi. */
export const documentFileName = (
  code: string,
  kind: DocumentKind,
  period: string,
  revision: number | null,
): string =>
  `${documentStem(code, kind, period)}_${revision === null ? "Pratinjau" : `R${revision}`}`;

const footerOf = (name: string) => name.replaceAll("_", " • ");

/** Hanya untuk tim internal; Owner mengunduh arsip terbitan. */
export async function buildDocument(
  code: string,
  kind: DocumentKind,
  period: string,
  versionNo?: number,
): Promise<BuildState> {
  const n = /^\d{1,4}$/.test(period) ? Number(period) : 0;
  const loaded =
    kind === "harian"
      ? await daily(code, period, versionNo)
      : kind === "mingguan"
        ? await weekly(code, n)
        : kind === "bulanan"
          ? await monthly(code, n)
          : await schedule(code);
  if (loaded.kind !== "ok") return loaded;
  const { supabase, project, content } = loaded;
  const context = await loadDocumentContext(supabase, project.id);
  if (!context) return { kind: "unavailable" };
  if (!context.internal) return { kind: "forbidden" };
  const saved = context.settings[kind];
  const settings = saved?.content ?? defaultSettings(context.contract);
  const terms = context.versions.get(content.version.id);
  const [agencyLogo, contractorLogo] = await Promise.all([
    loadLogo(supabase, settings.agencyLogo),
    loadLogo(supabase, settings.contractorLogo),
  ]);
  const missingLogo =
    (settings.agencyLogo && !agencyLogo) ||
    (settings.contractorLogo && !contractorLogo);
  return {
    kind: "ok",
    data: {
      supabase,
      project,
      context,
      period: content.period,
      sourceId: content.sourceId,
      holds: [
        ...content.holds,
        ...(saved
          ? []
          : ["Kop dan pejabat untuk jenis laporan ini belum diisi."]),
        ...(missingLogo ? ["Logo belum dapat dimuat. Coba lagi."] : []),
        ...(kind !== "harian" && terms?.hold ? [terms.hold] : []),
      ],
      settingsRevision: saved?.revision ?? 0,
      roundingId: kind === "harian" ? null : (terms?.rounding?.id ?? null),
      render: (revision) => {
        const fileName = documentFileName(
          project.code,
          kind,
          content.period,
          revision,
        );
        const mark =
          revision !== null
            ? null
            : content.sourceId
              ? "PRATINJAU • BELUM DITERBITKAN"
              : content.draft;
        const { all, printed } = content.sheets(
          {
            settings,
            agencyLogo,
            contractorLogo,
            projectName: project.name,
            location: context.contract.location,
            fiscalYear: context.contract.fiscalYear,
            contractNo: content.version.documentNumber,
            contractDate: terms?.documentDate
              ? formatDateLong(terms.documentDate)
              : "",
            versionLabel: content.version.label,
            taxLabel: terms?.taxLabel || "PPN",
            taxRate: terms?.taxRate ?? null,
            officialValue: terms?.officialValue ?? null,
            rounding: terms?.rounding?.text ?? null,
            mark,
            footer: footerOf(fileName),
          },
          context.publications,
        );
        return {
          fileName,
          document: { title: fileName, sheets: all, printed },
        };
      },
    },
  };
}

/** Rentang lampiran bawaan: tujuh hari terakhir sampai `end`. */
export const defaultRange = (end: string) => ({
  from: addDays(end, -6),
  to: end,
});
