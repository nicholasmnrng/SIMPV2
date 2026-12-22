import { describe, expect, it } from "vitest";
import { WORKFORCE_GROUP_LABEL, WORKFORCE_ROLES } from "@/config/workforce";
import { findProject } from "@/features/projects/sim-data";
import { buildReportContext, SEED_REPORTS } from "./context";
import { withPrerequisite } from "./queue";
import {
  remainingAfterToday,
  todayTotals,
  validateReport,
  volumeError,
} from "./validation";

const project = findProject("spam-zona-timur")!;

describe("jabatan tenaga kerja sesuai template Excel", () => {
  it("urutan dan kelompok", () => {
    const by = (g: "manajemen" | "lapangan") =>
      WORKFORCE_ROLES.filter((r) => r.group === g).map((r) => r.label);
    expect(by("manajemen")).toEqual([
      "Manajemen Proyek",
      "Manager Lapangan",
      "Staff Administrasi",
      "Drafter",
    ]);
    expect(by("lapangan")).toEqual([
      "Surveyor",
      "Operator",
      "Pelaksana",
      "Mandor",
      "Tukang",
      "Pekerja",
      "Flagman",
    ]);
    expect(new Set(WORKFORCE_ROLES.map((r) => r.id)).size).toBe(
      WORKFORCE_ROLES.length,
    );
    expect(Object.keys(WORKFORCE_GROUP_LABEL)).toEqual([
      "manajemen",
      "lapangan",
    ]);
  });

  it("seed hanya memakai jabatan yang terdaftar", () => {
    const ids = new Set(WORKFORCE_ROLES.map((r) => r.id));
    for (const r of SEED_REPORTS.values())
      for (const k of Object.keys(r.workforce)) expect(ids.has(k)).toBe(true);
  });
});

describe("sisa setelah hari ini", () => {
  const item = {
    code: "X.1",
    description: "Uji",
    location: "",
    unit: "m",
    decimals: 2,
    contractVolume: 10,
    previousVolume: 9.7,
  };

  it("kontrak − realisasi sebelumnya − seluruh input hari ini, presisi penuh", () => {
    const totals = todayTotals([
      { itemCode: "X.1", volume: "0,1" },
      { itemCode: "X.1", volume: "0,2" },
      { itemCode: "Y.1", volume: "5" },
    ]);
    expect(totals.get("X.1")).toBe(0.3);
    expect(remainingAfterToday(item, 0.3)).toBe(0);
    expect(remainingAfterToday(item, 0.35)).toBe(-0.05);
  });

  it("validasi memakai total yang sama untuk semua input item", () => {
    const ctx = buildReportContext(project, "2026-12-22");
    const it0 = ctx.items.find((i) => i.contractVolume - i.previousVolume > 2)!;
    const rem = it0.contractVolume - it0.previousVolume;
    const half = String(Math.floor(rem / 2) + 1).replace(".", ",");
    const base = [...SEED_REPORTS.values()].find(
      (r) => r.projectSlug === project.slug,
    )!;
    const report = {
      ...base,
      activities: [
        { ...base.activities[0]!, id: "a", itemCode: it0.code, volume: half },
        { ...base.activities[0]!, id: "b", itemCode: it0.code, volume: half },
      ],
    };
    const errs = validateReport(report, ctx.items).errors.filter((e) =>
      e.fieldId.endsWith("-volume"),
    );
    // Kedua input ditandai, tidak bergantung urutan.
    expect(errs.map((e) => e.fieldId).sort()).toEqual([
      "act-a-volume",
      "act-b-volume",
    ]);
    expect(volumeError(half, it0, 0)).toBeNull();
  });
});

describe("prasyarat mingguan", () => {
  it("M-24 menyebut harian dalam periode yang belum disetujui", () => {
    const weekly = project.queue.find((q) => q.number === "M-24")!;
    const reports = [...SEED_REPORTS.values()].filter(
      (r) => r.projectSlug === project.slug,
    );
    expect(withPrerequisite(weekly, reports).pendingDaily).toEqual(["LH-168"]);
    const approved = reports.map((r) => ({
      ...r,
      status: "disetujui" as const,
    }));
    expect(withPrerequisite(weekly, approved).pendingDaily).toBeUndefined();
  });
});
