import { describe, expect, it } from "vitest";
import {
  projectProgress,
  type VersionBasis,
} from "@/features/measurement/official";
import type { Volumes } from "@/features/measurement/progress";
import type { RabRow } from "@/features/rab/types";
import { buildCalendar } from "@/features/schedule/calendar";
import { targetsToEntries } from "@/features/schedule/targets";
import {
  buildProjectDashboard,
  openIssues,
  type ProjectDashboardInput,
  weekPosition,
} from "./project-dashboard";
import { dashboardRole, isTechnicalReviewer } from "./role-view";

const v = (n: number) => BigInt(Math.round(n * 1e6));
const rab = (id: string, volume: string, unitPrice: string): RabRow => ({
  id,
  parentId: null,
  kind: "item",
  code: id === "pipa" ? "1" : "2",
  description: id,
  unit: "m",
  volume,
  unitPrice,
});
const rows = (pipe: string) => [
  rab("pipa", pipe, "50.000"),
  rab("uji", "500", "100.000"),
];
/** Pipa 60% + 40% pada minggu 1–2; uji 50% + 50% pada minggu 3–4. */
const entries = targetsToEntries([
  { work_item_id: "pipa", week: 1, proportion: "60" },
  { work_item_id: "pipa", week: 2, proportion: "40" },
  { work_item_id: "uji", week: 3, proportion: "50" },
  { work_item_id: "uji", week: 4, proportion: "50" },
]);
const version = (versionNo: number): VersionBasis["version"] => ({
  id: `v${versionNo}`,
  label: versionNo === 1 ? "Kontrak awal" : "Addendum 1",
  versionNo,
});
const awal: VersionBasis = { version: version(1), rows: rows("1000"), entries };
const addendum: VersionBasis = {
  version: version(2),
  rows: rows("1200"),
  entries,
};
const built = buildCalendar({ start: "2026-07-16", end: "2026-08-09" });
if (!built.ok) throw new Error("kalender");
const { calendar } = built;

function dashboard(
  approved: Map<number, Volumes>,
  patch: Partial<ProjectDashboardInput> & { dailyAfter?: Volumes | null } = {},
) {
  const { dailyAfter = new Map(), ...rest } = patch;
  const current = rest.current ?? awal;
  const official = rest.official ?? awal;
  const { progress } = projectProgress({
    official,
    current,
    weekEnds: calendar.weeks.map((w) => w.end),
    approved,
    dailyAfter,
  });
  return buildProjectDashboard({
    project: { code: "UJI", name: "Uji" },
    identity: {
      location: "",
      contractor: "",
      documentNumber: "K/1",
      officialValue: null,
    },
    calendar,
    today: "2026-07-29",
    current,
    official,
    initial: null,
    versions: [],
    progress,
    approved,
    weekContracts: new Map([...approved.keys()].map((w) => [w, "v1"])),
    lastApprovedDay: null,
    queue: [],
    docs: [],
    ...rest,
  });
}

describe("dashboard proyek dari database", () => {
  it("proyek kosong: tanpa progres, rencana tetap tampil, bukan 0%", () => {
    const m = dashboard(new Map());
    expect(m.official).toBeNull();
    expect(m.temporary).toBeNull();
    expect(m.delayed).toEqual([]);
    expect(m.curve.every((p) => p.official === null)).toBe(true);
    expect(m.curve.every((p) => p.temporary === null)).toBe(true);
    expect(m.curve.map((p) => p.plan)).toEqual([0, 30, 50, 75, 100]);
    expect(m.officialLag?.pending).toEqual(["M-01", "M-02"]);
  });

  it("KPI, Kurva S dan deviasi berasal dari angka yang sama", () => {
    const m = dashboard(new Map([[1, new Map([["pipa", v(390)]])]]), {
      dailyAfter: new Map([["pipa", v(30)]]),
      lastApprovedDay: "2026-07-22",
    });
    // 390/1000 × bobot 50% = 19,5%; target 60% × 50% = 30%.
    expect(m.official).toMatchObject({
      week: 1,
      date: "2026-07-19",
      progress: 19.5,
      target: 30,
      deviation: -10.5,
    });
    const point = m.curve.findLast((p) => p.official !== null);
    expect(point).toMatchObject({ x: 1, official: 19.5, plan: 30 });
    // PG-05: 420 m sementara; target tengah minggu tidak diperkirakan.
    expect(m.temporary).toMatchObject({
      date: "2026-07-22",
      progress: 21,
      target: null,
      deviation: null,
    });
    expect(m.curve.find((p) => p.week === null && p.x > 0)).toMatchObject({
      x: 1 + 3 / 7,
      temporary: 21,
      plan: null,
    });
    expect(m.delayed).toHaveLength(1);
    expect(m.delayed[0]).toMatchObject({
      code: "1",
      actualPct: 39,
      targetPct: 60,
      gapVolume: -210,
      projectImpact: -10.5,
    });
  });

  it("U08: resmi pada kontrak lama, rencana dan sementara pada kontrak baru", () => {
    const m = dashboard(new Map([[1, new Map([["pipa", v(500)]])]]), {
      current: addendum,
      initial: awal,
      versions: [
        { ...version(1), effectiveDate: "2026-07-16", changeId: null },
        { ...version(2), effectiveDate: "2026-07-23", changeId: "x" },
      ],
      lastApprovedDay: "2026-07-22",
    });
    expect(m.official).toMatchObject({ progress: 25, target: 30 });
    // 500 × 50.000 ÷ 110 juta.
    expect(m.temporary?.progress).toBeCloseTo(22.7273, 4);
    const point = m.curve.find((p) => p.week === 1);
    expect(point?.initial).toBe(30);
    // Deviasi grafik memakai target kontrak resmi, bukan jadwal baru.
    expect(point?.officialTarget).toBe(30);
    expect(point?.plan).toBeCloseTo(32.7273, 4);
    expect(m.contractChanges).toEqual([{ x: 1 + 3 / 7, label: "Kontrak v2" }]);
    expect(m.basisNotes?.[0]).toContain("Kontrak awal (versi 1)");
  });

  it("Owner tidak menerima angka sementara", () => {
    const m = dashboard(new Map([[1, new Map([["pipa", v(390)]])]]), {
      dailyAfter: null,
    });
    expect(m.temporary).toBeNull();
    expect(m.curve.every((p) => p.temporary === null)).toBe(true);
    expect(m.official?.progress).toBe(19.5);
  });

  it("posisi minggu parsial, sebelum mulai dan sesudah selesai", () => {
    expect(weekPosition(calendar, "2026-07-15")).toBe(0);
    expect(weekPosition(calendar, "2026-07-16")).toBe(0.25);
    expect(weekPosition(calendar, "2026-07-19")).toBe(1);
    expect(weekPosition(calendar, "2026-09-01")).toBe(4);
  });

  it("penanda Hari ini hanya di dalam periode kontrak", () => {
    const at = (today: string) => dashboard(new Map(), { today }).todayX;
    expect(at("2026-07-15")).toBeNull();
    expect(at("2026-07-16")).toBe(0.25);
    expect(at(calendar.end)).toBe(4);
    expect(at("2026-09-01")).toBeNull();
  });
});

describe("masalah terbuka", () => {
  const issue = (date: string, status: string, problem = "Pipa bocor") => ({
    date,
    problem,
    location: "STA 1",
    impact: "",
    status,
  });
  it("mengikuti status terakhir dan tidak menggandakan masalah berlanjut", () => {
    const open = openIssues([
      issue("2026-07-18", "terbuka"),
      issue("2026-07-17", "terbuka"),
      issue("2026-07-16", "terbuka", "Akses tertutup"),
      issue("2026-07-19", "selesai", "akses  tertutup"),
    ]);
    expect(open.map((i) => i.date)).toEqual(["2026-07-18"]);
  });
});

describe("tampilan sesuai peran", () => {
  const role = (r: "team_leader" | "inspector" | "engineer" | "owner") => ({
    role: r,
    isPic: false,
  });
  it("memilih dashboard menurut peran aktif", () => {
    expect(dashboardRole(false, [role("team_leader")])).toBe("tim");
    expect(dashboardRole(false, [role("engineer")])).toBe("tim");
    expect(dashboardRole(true, [])).toBe("tim");
    expect(dashboardRole(false, [role("inspector")])).toBe("inspector");
    expect(dashboardRole(false, [role("owner")])).toBe("owner");
    expect(dashboardRole(false, [role("owner"), role("inspector")])).toBe(
      "inspector",
    );
  });
  it("pemeriksaan teknis hanya untuk Engineer tanpa peran pemutus", () => {
    expect(isTechnicalReviewer(false, [role("engineer")])).toBe(true);
    expect(isTechnicalReviewer(true, [role("engineer")])).toBe(false);
    expect(
      isTechnicalReviewer(false, [role("engineer"), role("team_leader")]),
    ).toBe(false);
    expect(isTechnicalReviewer(false, [role("inspector")])).toBe(false);
  });
});
