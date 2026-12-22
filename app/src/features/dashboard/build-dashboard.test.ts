import { describe, expect, it } from "vitest";
import { itemWeights } from "@/features/progress/calc";
import { SIM_PROJECTS, SIM_REFERENCE_DATE } from "@/features/projects/sim-data";
import { buildDashboard, simulatedVolume } from "./build-dashboard";

describe.each(SIM_PROJECTS.map((p) => [p.slug, p] as const))(
  "data simulasi %s konsisten",
  (_slug, project) => {
    const model = buildDashboard(project, SIM_REFERENCE_DATE);

    it("kode item unik dan bobot berjumlah 100", () => {
      const codes = project.items.map((i) => i.code);
      expect(new Set(codes).size).toBe(codes.length);
      const total = itemWeights(project.items).reduce((a, b) => a + b, 0);
      expect(total).toBeCloseTo(100, 10);
    });

    it("rencana kumulatif naik dan berakhir 100%", () => {
      const plans = model.curve.map((p) => p.plan);
      for (let i = 1; i < plans.length; i++) {
        expect(plans[i]!).toBeGreaterThanOrEqual(plans[i - 1]! - 1e-9);
      }
      expect(plans.at(-1)).toBeCloseTo(100, 10);
    });

    it("volume ukur tidak melebihi kontrak dan memakai desimal sah", () => {
      for (const item of project.items) {
        const v = simulatedVolume(item, model.temporary.weekPos);
        expect(v).toBeLessThanOrEqual(item.volume);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(Number(v.toFixed(item.decimals))).toBe(v);
      }
    });

    it("sementara tidak lebih kecil dari resmi dan deviasi = realisasi − target", () => {
      const off = model.official;
      if (off) {
        expect(model.temporary.progress).toBeGreaterThanOrEqual(off.progress);
        expect(off.deviation).toBeCloseTo(off.progress - off.target, 10);
        expect(off.date < model.temporary.date).toBe(true);
      }
      const t = model.temporary;
      expect(t.deviation).toBeCloseTo(t.progress - t.target, 10);
    });

    it("titik resmi terakhir kurva sama dengan progres resmi", () => {
      if (!model.official) return;
      const last = model.curve.filter((p) => p.official != null).at(-1);
      expect(last?.official).toBeCloseTo(model.official.progress, 10);
      const weeklySum = model.curve.reduce(
        (s, p) => s + (p.officialWeekly ?? 0),
        0,
      );
      expect(weeklySum).toBeCloseTo(model.official.progress, 10);
    });

    it("antrean berisi laporan unik", () => {
      const ids = model.queue.map((q) => q.id);
      expect(new Set(ids).size).toBe(ids.length);
    });
  },
);

describe("proyek tanpa pengesahan", () => {
  it("tidak memiliki progres resmi", () => {
    const p = SIM_PROJECTS.find((x) => x.closedWeek === 0)!;
    const model = buildDashboard(p, SIM_REFERENCE_DATE);
    expect(model.official).toBeNull();
    expect(model.delayedBasis).toBe("sementara");
  });
});

describe("ambang dan keterangan pengesahan", () => {
  const main = SIM_PROJECTS[0]!;

  it("ambang keterlambatan item dapat dikonfigurasi", () => {
    const strict = buildDashboard(main, SIM_REFERENCE_DATE, {
      deviationWarning: 0,
      deviationCritical: -5,
      itemDelayPoints: 1,
    });
    const loose = buildDashboard(main, SIM_REFERENCE_DATE, {
      deviationWarning: 0,
      deviationCritical: -5,
      itemDelayPoints: 50,
    });
    expect(strict.delayed.length).toBeGreaterThan(loose.delayed.length);
    expect(loose.delayed).toHaveLength(0);
    expect(strict.thresholds.itemDelayPoints).toBe(1);
  });

  it("menandai progres resmi yang tertinggal karena validasi belum disahkan", () => {
    const model = buildDashboard(main, SIM_REFERENCE_DATE);
    expect(model.officialLag).toEqual({ weeksBehind: 1, pending: ["M-24"] });
    const road = buildDashboard(SIM_PROJECTS[2]!, SIM_REFERENCE_DATE);
    expect(road.officialLag?.pending).toEqual(["M-01", "M-02"]);
    const lab = buildDashboard(SIM_PROJECTS[1]!, SIM_REFERENCE_DATE);
    expect(lab.officialLag).toBeNull();
  });
});
