import { describe, expect, it } from "vitest";
import { SIM_PROJECTS, SIM_REFERENCE_DATE } from "@/features/projects/sim-data";
import { simulatedVolume } from "@/features/dashboard/build-dashboard";
import { weekPositionAtEndOf } from "@/features/progress/calc";
import {
  SEED_REPORTS,
  buildReportContext,
  createDraftReport,
  isReportableDate,
  reportDates,
  simulatedDailyVolume,
} from "./context";
import { validateReport, volumeError } from "./validation";
import {
  approveReport,
  copyFromPrevious,
  requestRevision,
  submitReport,
  WorkflowError,
} from "./workflow";
import type { DailyReport } from "./types";

const main = SIM_PROJECTS[0]!;
const ctx = buildReportContext(main, SIM_REFERENCE_DATE);
const NOW = "2026-12-22T16:00:00+07:00";
let n = 0;
const newId = () => `t${n++}`;

function completeDraft(): DailyReport {
  const d = createDraftReport(main, SIM_REFERENCE_DATE, NOW);
  return {
    ...d,
    condition: "ada-kegiatan",
    activities: [
      {
        id: "a1",
        itemCode: "C.2",
        location: "STA 3+950",
        description: "Penyambungan pipa",
        volume: "12,5",
        author: main.team.pic,
        photos: [
          {
            id: "p1",
            name: "a.jpg",
            caption: "",
            status: "terunggah",
            attempts: 1,
          },
        ],
      },
    ],
    workforce: { ...d.workforce, mandor: 1, pekerja: 6 },
    workStart: "07:30",
    workEnd: "16:30",
    weather: {
      pagi: { condition: "baik", start: "", end: "" },
      siang: { condition: "baik", start: "", end: "" },
      sore: { condition: "gerimis", start: "15:00", end: "15:30" },
      malam: { condition: "", start: "", end: "" },
    },
    hasMaterial: false,
    hasIssue: false,
  };
}

describe("data laporan simulasi", () => {
  it("nomor laporan dan identitas mengikuti hari pelaksanaan", () => {
    expect(ctx.identity.number).toBe("LH-170");
    expect(ctx.identity.weekNumber).toBe(25);
    expect(ctx.identity.remainingDays).toBe(40);
  });

  it("satu laporan per proyek per tanggal", () => {
    const ids = [...SEED_REPORTS.keys()];
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of SIM_PROJECTS) {
      const dates = reportDates(p);
      expect(new Set(dates).size).toBe(dates.length);
    }
  });

  it("volume harian seed = kenaikan volume simulasi", () => {
    const seed = SEED_REPORTS.get(`${main.slug}:2026-12-21`)!;
    for (const a of seed.activities) {
      const item = main.items.find((i) => i.code === a.itemCode)!;
      const expected =
        simulatedVolume(
          item,
          weekPositionAtEndOf(main.startDate, "2026-12-21"),
        ) -
        simulatedVolume(
          item,
          weekPositionAtEndOf(main.startDate, "2026-12-20"),
        );
      expect(Number(a.volume.replace(",", "."))).toBeCloseTo(expected, 6);
      expect(
        simulatedDailyVolume(main, a.itemCode, "2026-12-21"),
      ).toBeGreaterThan(0);
    }
    expect(seed.status).toBe("perlu-revisi");
    expect(seed.revisionNote).toBeTruthy();
  });

  it("sisa volume = kontrak − realisasi s.d. kemarin", () => {
    const c2 = ctx.items.find((i) => i.code === "C.2")!;
    expect(c2.previousVolume).toBeLessThanOrEqual(c2.contractVolume);
    expect(c2.previousVolume).toBeGreaterThan(0);
  });

  it("menolak tanggal masa depan dan di luar jadwal", () => {
    expect(isReportableDate(main, "2026-12-23")).toBe(false);
    expect(isReportableDate(main, "2026-07-05")).toBe(false);
    expect(isReportableDate(main, "2026-12-22")).toBe(true);
  });
});

describe("validasi", () => {
  it("draf kosong boleh disimpan tetapi belum lengkap", () => {
    const res = validateReport(
      createDraftReport(main, SIM_REFERENCE_DATE, NOW),
      ctx.items,
    );
    expect(res.errors.length).toBeGreaterThan(0);
    expect(res.complete).toBeLessThan(res.required);
  });

  it("laporan lengkap lulus", () => {
    const res = validateReport(completeDraft(), ctx.items);
    expect(res.errors).toEqual([]);
    expect(res.complete).toBe(res.required);
  });

  it("volume melebihi sisa ditolak dengan pesan jelas", () => {
    const c2 = ctx.items.find((i) => i.code === "C.2")!;
    const msg = volumeError("999999", c2);
    expect(msg).toMatch(/^Volume melebihi sisa [\d.,]+\u00a0m\. Periksa angka/);
    expect(
      volumeError(
        "1,5",
        ctx.items.find((i) => i.code === "C.4"),
      ),
    ).toMatch(/bilangan bulat/);
    expect(volumeError("12a", c2)).toMatch(/koma/);
  });

  it("volume positif wajib foto, volume nol boleh dengan uraian", () => {
    const d = completeDraft();
    d.activities[0]!.photos = [];
    expect(validateReport(d, ctx.items).errors.map((e) => e.fieldId)).toContain(
      "act-a1-foto",
    );
    d.activities[0]!.volume = "0";
    expect(validateReport(d, ctx.items).errors).toEqual([]);
  });

  it("hari tanpa kegiatan tidak membutuhkan volume, cukup alasan", () => {
    const d = {
      ...completeDraft(),
      condition: "libur" as const,
      activities: [],
    };
    expect(validateReport(d, ctx.items).errors.map((e) => e.fieldId)).toEqual([
      "kondisi-alasan",
    ]);
    d.conditionReason = "Libur nasional";
    const res = validateReport(d, ctx.items);
    expect(res.errors).toEqual([]);
    expect(res.sections.kegiatan).toBe("tidak-perlu");
  });

  it("jam selesai harus sesudah jam mulai", () => {
    const d = completeDraft();
    d.weather.sore = { condition: "hujan", start: "16:00", end: "15:00" };
    expect(validateReport(d, ctx.items).errors.map((e) => e.fieldId)).toContain(
      "cuaca-sore-selesai",
    );
  });

  it("material ditolak wajib alasan", () => {
    const d = completeDraft();
    d.hasMaterial = true;
    d.materials = [
      {
        id: "m1",
        name: "Pipa",
        quantity: "10",
        unit: "batang",
        status: "ditolak",
        reason: "",
      },
    ];
    expect(validateReport(d, ctx.items).errors.map((e) => e.fieldId)).toEqual([
      "mat-m1-alasan",
    ]);
  });
});

describe("alur kerja", () => {
  it("kirim → minta revisi → kirim ulang → setujui", () => {
    const sent = submitReport(completeDraft(), ctx.items, NOW);
    expect(sent.ok).toBe(true);
    if (!sent.ok) return;
    expect(sent.report.status).toBe("menunggu-persetujuan");
    expect(() => submitReport(sent.report, ctx.items, NOW)).toThrow(
      WorkflowError,
    );
    expect(() => requestRevision(sent.report, " ", "TL", NOW)).toThrow(
      WorkflowError,
    );
    const rev = requestRevision(sent.report, "Lengkapi foto", "TL", NOW);
    expect(rev.status).toBe("perlu-revisi");
    const again = submitReport(rev, ctx.items, NOW);
    expect(again.ok && again.report.resubmitted).toBe(true);
    if (!again.ok) return;
    const ok = approveReport(again.report, "TL", NOW);
    expect(ok.status).toBe("disetujui");
    expect(ok.number).toBe("LH-170");
    expect(ok.history.map((h) => h.action)).toEqual([
      "dibuat",
      "dikirim",
      "revisi-diminta",
      "dikirim-ulang",
      "disetujui",
    ]);
  });

  it("kirim ditahan bila belum lengkap", () => {
    const res = submitReport(
      createDraftReport(main, SIM_REFERENCE_DATE, NOW),
      ctx.items,
      NOW,
    );
    expect(res.ok).toBe(false);
  });

  it("salin data kemarin hanya bagian terpilih, tanpa volume, foto dan status", () => {
    const source = SEED_REPORTS.get(`${main.slug}:2026-12-21`)!;
    const target = createDraftReport(main, SIM_REFERENCE_DATE, NOW);
    const copied = copyFromPrevious(
      target,
      source,
      { pekerjaan: true, tenaga: true, jamKerja: false, cuaca: false },
      newId,
    );
    expect(copied.activities).toHaveLength(source.activities.length);
    expect(
      copied.activities.every((a) => a.volume === "" && a.photos.length === 0),
    ).toBe(true);
    expect(copied.workforce).toEqual(source.workforce);
    expect(copied.workStart).toBe("");
    expect(copied.weather.pagi.condition).toBe("");
    expect(copied.status).toBe("draf");
    expect(copied.revisionNote).toBeUndefined();
    expect(copied.history).toEqual(target.history);
  });
});
