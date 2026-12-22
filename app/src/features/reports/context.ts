import { simulatedVolume } from "@/features/dashboard/build-dashboard";
import {
  addDays,
  daysBetween,
  roundTo,
  weekPositionAtEndOf,
} from "@/features/progress/calc";
import { SIM_PROJECTS, SIM_REFERENCE_DATE } from "@/features/projects/sim-data";
import type { SimProject } from "@/features/projects/types";
import { WORKFORCE_ROLES } from "@/config/workforce";
import type { Activity, DailyReport, ReportContext } from "./types";

export function reportId(slug: string, date: string): string {
  return `${slug}:${date}`;
}

export function dayNumberOf(project: SimProject, date: string): number {
  return daysBetween(project.startDate, date) + 1;
}

export function reportNumber(project: SimProject, date: string): string {
  return `LH-${String(dayNumberOf(project, date)).padStart(3, "0")}`;
}

export function projectEndDate(project: SimProject): string {
  return addDays(project.startDate, project.durationWeeks * 7 - 1);
}

/** LH-02: hanya tanggal dalam masa pelaksanaan dan tidak di masa depan. */
export function isReportableDate(
  project: SimProject,
  date: string,
  today = SIM_REFERENCE_DATE,
): boolean {
  return (
    date >= project.startDate &&
    date <= today &&
    date <= projectEndDate(project)
  );
}

/** Volume harian simulasi = kenaikan volume kumulatif simulasi pada tanggal itu. */
export function simulatedDailyVolume(
  project: SimProject,
  code: string,
  date: string,
): number {
  const item = project.items.find((i) => i.code === code);
  if (!item) return 0;
  const pos = weekPositionAtEndOf(project.startDate, date);
  const prev = weekPositionAtEndOf(project.startDate, addDays(date, -1));
  return roundTo(
    simulatedVolume(item, pos) - simulatedVolume(item, prev),
    item.decimals,
  );
}

export function buildReportContext(
  project: SimProject,
  date: string,
): ReportContext {
  const yesterdayPos = weekPositionAtEndOf(
    project.startDate,
    addDays(date, -1),
  );
  return {
    identity: {
      projectSlug: project.slug,
      projectName: project.name,
      projectCode: project.code,
      date,
      number: reportNumber(project, date),
      dayNumber: dayNumberOf(project, date),
      weekNumber: Math.ceil(dayNumberOf(project, date) / 7),
      remainingDays: Math.max(0, daysBetween(date, projectEndDate(project))),
      pic: project.team.pic,
      members: project.team.members,
    },
    items: project.items.map((it) => ({
      code: it.code,
      description: it.description,
      location: it.location,
      unit: it.unit,
      decimals: it.decimals,
      contractVolume: it.volume,
      previousVolume: Math.max(0, simulatedVolume(it, yesterdayPos)),
    })),
  };
}

const WEATHER_EMPTY = { condition: "", start: "", end: "" } as const;

export function emptyWeather(): DailyReport["weather"] {
  return {
    pagi: { ...WEATHER_EMPTY },
    siang: { ...WEATHER_EMPTY },
    sore: { ...WEATHER_EMPTY },
    malam: { ...WEATHER_EMPTY },
  };
}

export function emptyWorkforce(): Record<string, number> {
  return Object.fromEntries(WORKFORCE_ROLES.map((r) => [r.id, 0]));
}

/** Draf kosong untuk tanggal yang belum memiliki laporan (LH-01). */
export function createDraftReport(
  project: SimProject,
  date: string,
  now: string,
): DailyReport {
  return {
    id: reportId(project.slug, date),
    projectSlug: project.slug,
    date,
    number: reportNumber(project, date),
    status: "draf",
    pic: project.team.pic,
    condition: "",
    conditionReason: "",
    activities: [],
    workforce: emptyWorkforce(),
    workStart: "",
    workEnd: "",
    weather: emptyWeather(),
    hasMaterial: null,
    materials: [],
    hasIssue: null,
    issues: [],
    notes: "",
    resubmitted: false,
    updatedAt: now,
    history: [{ at: now, actor: project.team.pic, action: "dibuat" }],
  };
}

function hash(text: string): number {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

/** Laporan awal simulasi, isinya dibangkitkan dari jadwal agar konsisten. */
export function buildSeedReports(project: SimProject): DailyReport[] {
  return project.dailyHistory.map((seed) => {
    const h = hash(`${project.slug}${seed.date}`);
    const contributors = seed.contributors ?? [];
    const active = project.items
      .map((it) => ({
        it,
        vol: simulatedDailyVolume(project, it.code, seed.date),
      }))
      .filter((a) => a.vol > 0)
      .sort((a, b) => b.vol * b.it.unitPrice - a.vol * a.it.unitPrice)
      .slice(0, 4);
    const activities: Activity[] = active.map(({ it, vol }, i) => ({
      id: `${seed.date}-a${i}`,
      itemCode: it.code,
      location: it.location,
      description: `Pelaksanaan ${it.description.toLowerCase()}`,
      volume: String(vol).replace(".", ","),
      author:
        contributors.length > 0 && i % 2 === 1
          ? contributors[0]!
          : project.team.pic,
      photos: [0, 1].map((p) => ({
        id: `${seed.date}-a${i}-p${p}`,
        name: `foto-${it.code}-${p + 1}.jpg`,
        caption: p === 0 ? "Kondisi pekerjaan" : "Pengukuran volume",
        status: "terunggah" as const,
        attempts: 1,
      })),
    }));
    const rainy = h % 3 === 0;
    const weather: DailyReport["weather"] = {
      pagi: { condition: "baik", start: "", end: "" },
      siang: { condition: "baik", start: "", end: "" },
      sore: rainy
        ? { condition: "hujan", start: "15:00", end: "16:30" }
        : { condition: "baik", start: "", end: "" },
      malam: { condition: rainy ? "gerimis" : "baik", start: "", end: "" },
    };
    const workforce = emptyWorkforce();
    Object.assign(workforce, {
      "manajemen-proyek": 1,
      "manager-lapangan": 1,
      "staff-administrasi": 1,
      drafter: h % 2,
      surveyor: 1,
      operator: 2 + (h % 2),
      pelaksana: 1,
      mandor: 2,
      tukang: 6 + (h % 4),
      pekerja: 12 + (h % 6),
      flagman: project.slug.startsWith("jalan") ? 2 : 0,
    });
    const history: DailyReport["history"] = [
      {
        at: `${seed.date}T07:30:00+07:00`,
        actor: project.team.pic,
        action: "dibuat",
      },
    ];
    if (seed.submittedAt) {
      history.push({
        at: seed.submittedAt,
        actor: project.team.pic,
        action: "dikirim",
      });
    }
    if (seed.status === "perlu-revisi") {
      history.push({
        at: addDays(seed.date, 1) + "T08:10:00+07:00",
        actor: "Team Leader",
        action: "revisi-diminta",
        note: seed.revisionNote,
      });
    }
    if (seed.status === "disetujui") {
      history.push({
        at: addDays(seed.date, 1) + "T09:00:00+07:00",
        actor: "Team Leader",
        action: "disetujui",
      });
    }
    return {
      ...createDraftReport(project, seed.date, `${seed.date}T07:30:00+07:00`),
      status: seed.status,
      condition: "ada-kegiatan" as const,
      activities,
      workforce,
      workStart: "07:30",
      workEnd: "16:30",
      weather,
      hasMaterial: false,
      hasIssue: false,
      notes: "",
      revisionNote: seed.revisionNote,
      submittedAt: seed.submittedAt,
      updatedAt: seed.submittedAt ?? `${seed.date}T16:00:00+07:00`,
      history,
    };
  });
}

/** Seluruh laporan awal, dibangun sekali dari SIM_PROJECTS. */
export const SEED_REPORTS: ReadonlyMap<string, DailyReport> = new Map(
  SIM_PROJECTS.flatMap(buildSeedReports).map((r) => [r.id, r]),
);

/** Tanggal yang dapat dibuka pada prototipe: riwayat awal + hari ini. */
export function reportDates(project: SimProject): string[] {
  const dates = new Set(project.dailyHistory.map((d) => d.date));
  if (isReportableDate(project, SIM_REFERENCE_DATE))
    dates.add(SIM_REFERENCE_DATE);
  return [...dates].sort();
}
