/**
 * Sinkronisasi laporan harian dengan database (T06), tanpa React dan jaringan.
 * `base` = keadaan server terakhir yang dikenal, `local` = isian di layar.
 * Perubahan dikirim per bagian (rekap, tiap pekerjaan, foto) dengan versi, dan
 * perubahan pengguna lain tidak pernah menimpa isian lokal secara diam-diam.
 */
import { parseDecimal, VOLUME_DP } from "@/features/rab/decimal";
import type { Activity, DailyReport, ReportPhoto } from "./types";
import type { ValidationResult } from "./validation";

export interface ReportSnapshot {
  report: DailyReport;
  revisionId: string;
  recapVersion: number;
  contributions: Record<string, { version: number; authorId: string | null }>;
}

export interface RecapInput {
  condition: string;
  condition_reason: string;
  work_start: string;
  work_end: string;
  has_material: boolean | null;
  has_issue: boolean | null;
  notes: string;
  workforce: Record<string, number>;
  weather: Record<string, { condition: string; start: string; end: string }>;
  materials: {
    name: string;
    quantity: string;
    unit: string;
    status: string;
    reason: string;
  }[];
  issues: {
    problem: string;
    location: string;
    impact: string;
    solution: string;
    status: string;
  }[];
}

export interface ContributionInput {
  itemCode: string;
  location: string;
  description: string;
  volume: string;
}

export interface ReportChanges {
  recap: { expectedVersion: number; data: RecapInput } | null;
  upserts: ({ id: string; expectedVersion: number } & ContributionInput)[];
  deletes: { id: string; expectedVersion: number }[];
  captions: { id: string; caption: string }[];
  photoDeletes: string[];
  /** Isian yang belum dapat disimpan karena angkanya tidak sah. */
  invalid: string[];
}

export const RECAP = "recap";

export interface Conflict {
  /** RECAP atau ID pekerjaan. */
  key: string;
  title: string;
  rows: { label: string; mine: string; latest: string }[];
}

/** Angka isian ke teks database ("1250.5"); "" bila kosong, null bila tidak sah. */
export function toDbNumber(raw: string): string | null {
  const p = parseDecimal(raw, VOLUME_DP);
  if (!p.ok) return p.reason === "kosong" ? "" : null;
  const s = p.scaled.toString().padStart(VOLUME_DP + 1, "0");
  const frac = s.slice(-VOLUME_DP).replace(/0+$/, "");
  return `${s.slice(0, -VOLUME_DP)}${frac ? `.${frac}` : ""}`;
}

/** Rekap siap simpan; jumlah material yang tidak sah tetap berupa teks aslinya. */
export function recapInput(r: DailyReport): RecapInput {
  return {
    condition: r.condition,
    condition_reason: r.conditionReason,
    work_start: r.workStart,
    work_end: r.workEnd,
    has_material: r.hasMaterial,
    has_issue: r.hasIssue,
    notes: r.notes,
    workforce: Object.fromEntries(
      Object.entries(r.workforce)
        .filter(([, n]) => n > 0)
        .sort(([a], [b]) => a.localeCompare(b)),
    ),
    weather: Object.fromEntries(
      (["pagi", "siang", "sore", "malam"] as const)
        .filter((p) => r.weather[p].condition)
        .map((p) => {
          const w = r.weather[p];
          // Jam hanya berlaku untuk gerimis/hujan (isiannya tersembunyi saat cerah).
          const wet = w.condition !== "baik";
          return [
            p,
            {
              condition: w.condition,
              start: wet ? w.start : "",
              end: wet ? w.end : "",
            },
          ];
        }),
    ),
    materials: r.materials.map((m) => ({
      name: m.name,
      quantity: toDbNumber(m.quantity) ?? m.quantity,
      unit: m.unit,
      status: m.status,
      reason: m.reason,
    })),
    issues: r.issues.map((i) => ({
      problem: i.problem,
      location: i.location,
      impact: i.impact,
      solution: i.solution,
      status: i.status,
    })),
  };
}

export function contributionInput(a: Activity): ContributionInput {
  return {
    itemCode: a.itemCode,
    location: a.location,
    description: a.description,
    volume: toDbNumber(a.volume) ?? a.volume,
  };
}

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
const sameRecap = (a: DailyReport, b: DailyReport) =>
  same(recapInput(a), recapInput(b));
const sameActivity = (a: Activity, b: Activity) =>
  same(contributionInput(a), contributionInput(b));

const byId = <T extends { id: string }>(list: readonly T[]) =>
  new Map(list.map((x) => [x.id, x]));

/** Perubahan lokal yang belum ada di server; `held` = bagian berkonflik. */
export function diffReport(
  base: ReportSnapshot,
  local: DailyReport,
  held: ReadonlySet<string> = new Set(),
): ReportChanges {
  const out: ReportChanges = {
    recap: null,
    upserts: [],
    deletes: [],
    captions: [],
    photoDeletes: [],
    invalid: [],
  };
  if (!held.has(RECAP) && !sameRecap(base.report, local)) {
    const bad = local.materials.findIndex(
      (m) => toDbNumber(m.quantity) == null,
    );
    if (bad >= 0) out.invalid.push(`Material ${bad + 1}: jumlah`);
    else
      out.recap = {
        expectedVersion: base.recapVersion,
        data: recapInput(local),
      };
  }
  const baseActs = byId(base.report.activities);
  const localActs = byId(local.activities);
  for (const a of local.activities) {
    const b = baseActs.get(a.id);
    if (!held.has(a.id) && !(b && sameActivity(a, b))) {
      if (toDbNumber(a.volume) == null)
        out.invalid.push(`${a.itemCode}: volume`);
      else
        out.upserts.push({
          id: a.id,
          expectedVersion: b ? (base.contributions[a.id]?.version ?? 0) : 0,
          ...contributionInput(a),
        });
    }
    if (!b) continue;
    const photos = byId(a.photos);
    for (const p of b.photos) {
      const mine = photos.get(p.id);
      if (!mine) out.photoDeletes.push(p.id);
      else if (mine.caption !== p.caption)
        out.captions.push({ id: p.id, caption: mine.caption });
    }
  }
  for (const b of base.report.activities)
    if (!localActs.has(b.id) && !held.has(b.id))
      out.deletes.push({
        id: b.id,
        expectedVersion: base.contributions[b.id]?.version ?? 0,
      });
  return out;
}

export function hasChanges(c: ReportChanges): boolean {
  return (
    c.recap != null ||
    c.upserts.length +
      c.deletes.length +
      c.captions.length +
      c.photoDeletes.length >
      0
  );
}

function mergePhotos(
  base: readonly ReportPhoto[],
  local: readonly ReportPhoto[],
  server: readonly ReportPhoto[],
): ReportPhoto[] {
  const b = byId(base);
  const l = byId(local);
  const s = byId(server);
  const kept = server
    // Ada di base tetapi tidak di layar: penghapusan lokal yang belum terkirim.
    .filter((p) => l.has(p.id) || !b.has(p.id))
    .map((p) => {
      const mine = l.get(p.id);
      if (!mine) return p;
      const edited = mine.caption !== (b.get(p.id)?.caption ?? "");
      return {
        ...p,
        // Pratinjau yang sudah tampil dipertahankan agar gambar tidak dimuat ulang.
        dataUrl: mine.dataUrl ?? p.dataUrl,
        caption: edited ? mine.caption : p.caption,
      };
    });
  const waiting = local.filter((p) => p.status !== "terunggah" && !s.has(p.id));
  return [...kept, ...waiting];
}

const RECAP_FIELDS: { label: string; keys: (keyof DailyReport)[] }[] = [
  { label: "Kondisi kegiatan", keys: ["condition", "conditionReason"] },
  { label: "Tenaga kerja", keys: ["workforce", "workStart", "workEnd"] },
  { label: "Cuaca", keys: ["weather"] },
  { label: "Material dan alat", keys: ["hasMaterial", "materials"] },
  { label: "Masalah lapangan", keys: ["hasIssue", "issues"] },
  { label: "Catatan", keys: ["notes"] },
];

function recapText(label: string, r: DailyReport): string {
  const c = recapInput(r);
  const yes = (v: boolean | null, list: string[]) =>
    v == null ? "—" : v ? list.join("; ") || "Ada" : "Tidak ada";
  switch (label) {
    case "Kondisi kegiatan":
      return (
        [c.condition.replaceAll("-", " "), c.condition_reason]
          .filter(Boolean)
          .join(": ") || "—"
      );
    case "Tenaga kerja": {
      const list = Object.entries(c.workforce).map(
        ([k, n]) => `${k.replaceAll("-", " ")} ${n}`,
      );
      return `${list.join(", ") || "—"} • ${c.work_start || "—"}–${c.work_end || "—"}`;
    }
    case "Cuaca":
      return (
        Object.entries(c.weather)
          .map(([p, w]) =>
            `${p} ${w.condition} ${w.start}${w.end ? `–${w.end}` : ""}`.trim(),
          )
          .join(", ") || "—"
      );
    case "Material dan alat":
      return yes(
        c.has_material,
        c.materials.map((m) =>
          `${m.name} ${m.quantity} ${m.unit} ${m.status}`.trim(),
        ),
      );
    case "Masalah lapangan":
      return yes(
        c.has_issue,
        c.issues.map((i) =>
          [i.problem, i.location, i.status].filter(Boolean).join(", "),
        ),
      );
    default:
      return c.notes || "—";
  }
}

function recapConflict(mine: DailyReport, latest: DailyReport): Conflict {
  return {
    key: RECAP,
    title: "Rekap laporan",
    rows: RECAP_FIELDS.map(({ label }) => ({
      label,
      mine: recapText(label, mine),
      latest: recapText(label, latest),
    })).filter((r) => r.mine !== r.latest),
  };
}

function activityConflict(mine: Activity, latest: Activity | null): Conflict {
  const rows: Conflict["rows"] = [
    ["Pekerjaan", (a: Activity) => a.itemCode] as const,
    ["Lokasi", (a: Activity) => a.location] as const,
    ["Volume", (a: Activity) => a.volume] as const,
    ["Uraian", (a: Activity) => a.description] as const,
  ]
    .map(([label, get]) => ({
      label,
      mine: get(mine) || "—",
      latest: latest ? get(latest) || "—" : "Dihapus",
    }))
    .filter((r) => r.mine !== r.latest);
  return { key: mine.id, title: `Pekerjaan ${mine.itemCode}`, rows };
}

/** Gabungkan keadaan server terbaru dengan isian lokal yang belum tersimpan. */
export function mergeReport(
  base: ReportSnapshot,
  local: DailyReport,
  server: ReportSnapshot,
): { base: ReportSnapshot; local: DailyReport; conflicts: Conflict[] } {
  const conflicts: Conflict[] = [];
  let nextLocal: DailyReport = { ...server.report };
  let nextBase: ReportSnapshot = server;

  if (
    !sameRecap(local, base.report) &&
    !sameRecap(local, server.report) &&
    server.recapVersion !== base.recapVersion
  ) {
    conflicts.push(recapConflict(local, server.report));
    nextBase = withRecap(nextBase, base.report, base.recapVersion);
    nextLocal = copyRecap(nextLocal, local);
  } else if (!sameRecap(local, base.report)) {
    nextLocal = copyRecap(nextLocal, local);
  }

  const b = byId(base.report.activities);
  const l = byId(local.activities);
  const s = byId(server.report.activities);
  const localOut: Activity[] = [];
  const baseOut: Activity[] = [];
  const meta: ReportSnapshot["contributions"] = {};
  const keepBase = (id: string, a: Activity, from: ReportSnapshot) => {
    baseOut.push(a);
    const m = from.contributions[id];
    if (m) meta[id] = m;
  };

  for (const sa of server.report.activities) {
    const la = l.get(sa.id);
    const ba = b.get(sa.id);
    const changed =
      server.contributions[sa.id]?.version !==
      base.contributions[sa.id]?.version;
    if (!la) {
      // Dihapus di layar dan belum berubah di server: penghapusan masih menunggu.
      if (!ba || changed) localOut.push(sa);
      keepBase(sa.id, sa, server);
      continue;
    }
    const photos = mergePhotos(ba?.photos ?? [], la.photos, sa.photos);
    const dirty = ba ? !sameActivity(la, ba) : !sameActivity(la, sa);
    if (!dirty || sameActivity(la, sa)) {
      localOut.push({ ...sa, photos });
      keepBase(sa.id, sa, server);
    } else if (ba && changed) {
      conflicts.push(activityConflict(la, sa));
      localOut.push({ ...la, photos });
      keepBase(sa.id, { ...ba, photos: sa.photos }, base);
    } else {
      localOut.push({ ...la, photos });
      keepBase(sa.id, sa, server);
    }
  }
  for (const la of local.activities) {
    if (s.has(la.id)) continue;
    const ba = b.get(la.id);
    if (!ba) localOut.push(la);
    else if (!sameActivity(la, ba)) {
      conflicts.push(activityConflict(la, null));
      localOut.push(la);
      keepBase(la.id, ba, base);
    }
  }
  nextLocal.activities = localOut;
  return {
    local: nextLocal,
    base: {
      ...nextBase,
      report: { ...nextBase.report, activities: baseOut },
      contributions: meta,
    },
    conflicts,
  };
}

function copyRecap(target: DailyReport, from: DailyReport): DailyReport {
  const patch = Object.fromEntries(
    RECAP_FIELDS.flatMap((f) => f.keys).map((k) => [k, from[k]]),
  ) as Partial<DailyReport>;
  return { ...target, ...patch };
}

/** Base dengan rekap yang diketahui tersimpan pada versi tertentu. */
export function withRecap(
  base: ReportSnapshot,
  from: DailyReport,
  version: number,
): ReportSnapshot {
  return {
    ...base,
    recapVersion: version,
    report: copyRecap(base.report, from),
  };
}

/** Base dengan satu pekerjaan tersimpan (null = terhapus); foto base dipertahankan. */
export function withActivity(
  base: ReportSnapshot,
  id: string,
  activity: Activity | null,
  meta?: { version: number; authorId: string | null },
): ReportSnapshot {
  const old = base.report.activities.find((a) => a.id === id);
  const rest = base.report.activities.filter((a) => a.id !== id);
  const contributions = { ...base.contributions };
  delete contributions[id];
  if (activity && meta) contributions[id] = meta;
  return {
    ...base,
    contributions,
    report: {
      ...base.report,
      activities: activity
        ? old
          ? base.report.activities.map((a) =>
              a.id === id ? { ...activity, photos: old.photos } : a,
            )
          : [...rest, { ...activity, photos: [] }]
        : rest,
    },
  };
}

/**
 * Selesaikan konflik: "terbaru" memakai isi server; "saya" menjadikan versi
 * server sebagai dasar sehingga isian lokal disimpan di atasnya secara sadar.
 */
export function resolveConflict(
  base: ReportSnapshot,
  local: DailyReport,
  server: ReportSnapshot,
  key: string,
  choice: "terbaru" | "saya",
): { base: ReportSnapshot; local: DailyReport } {
  if (key === RECAP)
    return {
      base: withRecap(base, server.report, server.recapVersion),
      local: choice === "terbaru" ? copyRecap(local, server.report) : local,
    };
  const latest = server.report.activities.find((a) => a.id === key) ?? null;
  const nextBase = withActivity(base, key, latest, server.contributions[key]);
  if (choice === "saya") return { base: nextBase, local };
  return {
    base: nextBase,
    local: {
      ...local,
      activities: latest
        ? local.activities.map((a) =>
            a.id === key ? { ...latest, photos: a.photos } : a,
          )
        : local.activities.filter((a) => a.id !== key),
    },
  };
}

/** LH-09: hari tanpa kegiatan tidak boleh menyimpan pekerjaan (sama dengan database). */
export function withNilCheck(
  v: ValidationResult,
  r: DailyReport,
): ValidationResult {
  if (!r.condition || r.condition === "ada-kegiatan" || !r.activities.length)
    return v;
  return {
    ...v,
    errors: [
      ...v.errors,
      {
        section: "kondisi",
        fieldId: "kondisi-ada-kegiatan",
        message:
          "Masih ada pekerjaan tercatat. Hapus pekerjaan atau pilih Ada kegiatan.",
      },
    ],
    sections: { ...v.sections, kondisi: "belum" },
    complete: v.complete - (v.sections.kondisi === "lengkap" ? 1 : 0),
  };
}
