import { describe, expect, it } from "vitest";
import { emptyWeather, emptyWorkforce } from "./context";
import {
  diffReport,
  hasChanges,
  mergeReport,
  RECAP,
  type ReportSnapshot,
  resolveConflict,
  toDbNumber,
  withNilCheck,
} from "./sync";
import type { Activity, DailyReport, ReportPhoto } from "./types";
import { validateReport } from "./validation";

const photo = (id: string, p: Partial<ReportPhoto> = {}): ReportPhoto => ({
  id,
  name: `${id}.jpg`,
  caption: "",
  status: "terunggah",
  attempts: 1,
  ...p,
});
const act = (id: string, p: Partial<Activity> = {}): Activity => ({
  id,
  itemCode: "I.1",
  location: "STA 0+100",
  description: "",
  volume: "50",
  author: "Ani",
  photos: [],
  ...p,
});
const report = (p: Partial<DailyReport> = {}): DailyReport => ({
  id: "r",
  projectSlug: "UJI",
  date: "2026-12-30",
  number: "LH-001",
  status: "draf",
  pic: "Ani",
  condition: "ada-kegiatan",
  conditionReason: "",
  activities: [act("a")],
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
  updatedAt: "2026-12-30T01:00:00Z",
  history: [],
  ...p,
});
const snap = (
  r: DailyReport,
  versions: Record<string, number> = { a: 1 },
  recapVersion = 0,
): ReportSnapshot => ({
  report: r,
  revisionId: "rev",
  recapVersion,
  contributions: Object.fromEntries(
    Object.entries(versions).map(([id, version]) => [
      id,
      { version, authorId: "ani" },
    ]),
  ),
});

describe("angka isian ke database", () => {
  it("mempertahankan presisi, membedakan kosong, nol dan tidak sah", () => {
    expect(toDbNumber("1.250,50")).toBe("1250.5");
    expect(toDbNumber("0,000001")).toBe("0.000001");
    expect(toDbNumber("0")).toBe("0");
    expect(toDbNumber("  ")).toBe("");
    expect(toDbNumber("abc")).toBeNull();
    expect(toDbNumber("-5")).toBeNull();
    expect(toDbNumber("1,0000001")).toBeNull();
  });
});

describe("diffReport: hanya bagian yang berubah dikirim", () => {
  it("penulisan angka berbeda dengan nilai sama bukan perubahan", () => {
    const base = snap(report());
    const local = report({ activities: [act("a", { volume: "50,0" })] });
    expect(hasChanges(diffReport(base, local))).toBe(false);
  });

  it("ubah, tambah, hapus, keterangan dan hapus foto", () => {
    const base = snap(
      report({
        activities: [act("a", { photos: [photo("p"), photo("q")] }), act("b")],
      }),
      { a: 3, b: 2 },
    );
    const local = report({
      notes: "Hujan sebentar",
      activities: [
        act("a", { volume: "35", photos: [photo("p", { caption: "Galian" })] }),
        act("c"),
      ],
    });
    const c = diffReport(base, local);
    expect(c.recap?.expectedVersion).toBe(0);
    expect(c.upserts.map((u) => [u.id, u.expectedVersion, u.volume])).toEqual([
      ["a", 3, "35"],
      ["c", 0, "50"],
    ]);
    expect(c.deletes).toEqual([{ id: "b", expectedVersion: 2 }]);
    expect(c.captions).toEqual([{ id: "p", caption: "Galian" }]);
    expect(c.photoDeletes).toEqual(["q"]);
  });

  it("angka tidak sah ditahan dan disebutkan, bagian lain tetap dikirim", () => {
    const base = snap(report());
    const c = diffReport(
      base,
      report({ notes: "x", activities: [act("a", { volume: "abc" })] }),
    );
    expect(c.invalid).toEqual(["I.1: volume"]);
    expect(c.upserts).toEqual([]);
    expect(c.recap).not.toBeNull();
  });
});

describe("mergeReport: perubahan rekan tidak menimpa isian lokal", () => {
  it("entri rekan muncul; isian lokal yang belum tersimpan bertahan (U03)", () => {
    const base = snap(report());
    const local = report({
      notes: "catatan saya",
      activities: [act("a", { volume: "60" }), act("baru")],
    });
    const server = snap(
      report({ activities: [act("a"), act("b", { author: "Budi" })] }),
      { a: 1, b: 1 },
    );
    const m = mergeReport(base, local, server);
    expect(m.conflicts).toEqual([]);
    expect(m.local.notes).toBe("catatan saya");
    expect(m.local.activities.map((a) => [a.id, a.volume])).toEqual([
      ["a", "60"],
      ["b", "50"],
      ["baru", "50"],
    ]);
    const next = diffReport(m.base, m.local);
    expect(next.upserts.map((u) => u.id)).toEqual(["a", "baru"]);
  });

  it("baris sama diubah berdua: konflik, tidak ada yang dikirim sampai dipilih", () => {
    const base = snap(report());
    const local = report({ activities: [act("a", { volume: "60" })] });
    const server = snap(report({ activities: [act("a", { volume: "70" })] }), {
      a: 2,
    });
    const m = mergeReport(base, local, server);
    expect(m.conflicts).toEqual([
      {
        key: "a",
        title: "Pekerjaan I.1",
        rows: [{ label: "Volume", mine: "60", latest: "70" }],
      },
    ]);
    expect(m.local.activities[0]?.volume).toBe("60");
    expect(hasChanges(diffReport(m.base, m.local, new Set(["a"])))).toBe(false);
    // Konflik yang belum dipilih tetap ada setelah pemuatan berikutnya.
    expect(mergeReport(m.base, m.local, server).conflicts).toHaveLength(1);

    const mine = resolveConflict(m.base, m.local, server, "a", "saya");
    expect(diffReport(mine.base, mine.local).upserts[0]).toMatchObject({
      expectedVersion: 2,
      volume: "60",
    });
    const theirs = resolveConflict(m.base, m.local, server, "a", "terbaru");
    expect(theirs.local.activities[0]?.volume).toBe("70");
    expect(hasChanges(diffReport(theirs.base, theirs.local))).toBe(false);
  });

  it("respons simpan hilang: isi server sama dengan isian = bukan konflik", () => {
    const base = snap(report());
    const local = report({
      notes: "x",
      activities: [act("a", { volume: "60" })],
    });
    const m = mergeReport(base, local, snap(local, { a: 2 }, 1));
    expect(m.conflicts).toEqual([]);
    expect(hasChanges(diffReport(m.base, m.local))).toBe(false);
  });

  it("rekap diubah berdua: konflik menampilkan bagian yang berbeda", () => {
    const base = snap(report());
    const local = report({ notes: "versi saya" });
    const server = snap(report({ notes: "versi TL" }), { a: 1 }, 1);
    const m = mergeReport(base, local, server);
    expect(m.conflicts).toEqual([
      {
        key: RECAP,
        title: "Rekap laporan",
        rows: [{ label: "Catatan", mine: "versi saya", latest: "versi TL" }],
      },
    ]);
    expect(m.local.notes).toBe("versi saya");
    const mine = resolveConflict(m.base, m.local, server, RECAP, "saya");
    expect(diffReport(mine.base, mine.local).recap).toMatchObject({
      expectedVersion: 1,
      data: { notes: "versi saya" },
    });
  });

  it("baris dihapus rekan: hilang bila tidak diubah, konflik bila sedang diubah", () => {
    const base = snap(report());
    const server = snap(report({ activities: [] }), {});
    expect(mergeReport(base, report(), server).local.activities).toEqual([]);
    const local = report({ activities: [act("a", { volume: "60" })] });
    const m = mergeReport(base, local, server);
    expect(m.conflicts[0]?.rows).toContainEqual({
      label: "Volume",
      mine: "60",
      latest: "Dihapus",
    });
    const mine = resolveConflict(m.base, m.local, server, "a", "saya");
    expect(diffReport(mine.base, mine.local).upserts[0]?.expectedVersion).toBe(
      0,
    );
  });

  it("foto: unggahan gagal dan penghapusan lokal bertahan, foto rekan muncul", () => {
    const base = snap(
      report({ activities: [act("a", { photos: [photo("p"), photo("q")] })] }),
    );
    const local = report({
      activities: [
        act("a", {
          photos: [
            photo("p", { dataUrl: "blob:p" }),
            photo("x", { status: "gagal" }),
          ],
        }),
      ],
    });
    const server = snap(
      report({
        activities: [
          act("a", {
            photos: [
              photo("p", { dataUrl: "https://baru" }),
              photo("q"),
              photo("r"),
            ],
          }),
        ],
      }),
    );
    const photos = mergeReport(base, local, server).local.activities[0]?.photos;
    expect(photos?.map((p) => [p.id, p.status])).toEqual([
      ["p", "terunggah"],
      ["r", "terunggah"],
      ["x", "gagal"],
    ]);
    expect(photos?.[0]?.dataUrl).toBe("blob:p");
  });
});

describe("LH-09: hari tanpa kegiatan", () => {
  it("menahan pengiriman selama masih ada pekerjaan tercatat", () => {
    const r = report({ condition: "libur", conditionReason: "Libur nasional" });
    const v = withNilCheck(validateReport(r, []), r);
    expect(v.sections.kondisi).toBe("belum");
    expect(
      v.errors.some((e) => e.message.includes("Masih ada pekerjaan")),
    ).toBe(true);
    const empty = { ...r, activities: [] };
    expect(
      withNilCheck(validateReport(empty, []), empty).sections.kondisi,
    ).toBe("lengkap");
  });
});
