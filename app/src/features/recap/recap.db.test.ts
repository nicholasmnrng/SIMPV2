/**
 * T11 • Rekap bulanan pada Supabase lokal (U07, MG-04, PG-07, PG-08).
 * Jalankan: npm run test:db.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  approveDay,
  cleanup,
  type Db,
  removeProjectFiles,
  runTag,
  sealWeek,
  seedActiveProject,
  serviceClient,
  signedInClient,
  testCalendar,
} from "@/shared/supabase/test-support";
import { field, list, text } from "@/shared/json";
import { dbNumberToInput } from "@/features/rab/contract-input";
import { plainToScaled } from "@/features/rab/import/cells";
import { VOLUME_DP } from "@/features/rab/decimal";
import type { RabRow } from "@/features/rab/types";
import { sampleHead } from "@/features/documents/fixtures";
import { columnIndex } from "@/features/documents/sheet";
import { progressSheet } from "@/features/documents/templates/progress";
import { buildRecap, monthScope, splitMonth, type VolumePart } from "./recap";

const admin = serviceClient();
const { start, requiredDays, today } = testCalendar();
const items = [
  {
    code: "1",
    description: "Pemasangan pipa",
    unit: "m",
    volume: 1000,
    unit_price: 50_000,
  },
];

describe("rekap bulanan", () => {
  const tag = runTag();
  const mail = (who: string) => `${who}.${tag.toLowerCase()}@uji.simp.local`;
  const clients: Record<string, Db> = {};
  let userIds: Record<string, string> = {};
  let project = "";
  let item = "";
  const projects: string[] = [];
  const as = (who: string): Db => {
    const c = clients[who];
    if (!c) throw new Error(`klien ${who} belum siap`);
    return c;
  };
  const index = async (who = "tl") => {
    const { data, error } = await as(who).rpc("get_recap_index", {
      p_project: project,
    });
    if (error) throw new Error(error.message);
    return data;
  };
  const sources = async () =>
    list(await index(), "approvals")
      .filter((a) => field(a, "active") === true)
      .flatMap((a) => text(field(a, "id")) ?? []);
  const issues = async (month = 1) =>
    (
      await as("tl").rpc("get_recap_issues", {
        p_project: project,
        p_month: month,
      })
    ).data;
  const issue = async (
    version: number,
    patch: {
      id?: string;
      month?: number;
      sources?: string[];
      reason?: string;
      who?: string;
    } = {},
  ) =>
    await as(patch.who ?? "tl").rpc("issue_monthly_recap", {
      p_id: patch.id ?? randomUUID(),
      p_project: project,
      p_month: patch.month ?? 1,
      p_expected_version: version,
      p_sources: patch.sources ?? (await sources()),
      p_reason: patch.reason ?? "",
    });
  const volumes = async (ids: string[], who = "tl") => {
    const { data } = await as(who).rpc("get_approval_volumes", {
      p_project: project,
      p_approvals: ids,
    });
    const total: Record<string, number> = {};
    for (const p of Array.isArray(data) ? data : []) {
      const month = String(field(p, "month"));
      total[month] = (total[month] ?? 0) + Number(field(p, "volume"));
    }
    return total;
  };
  const crossing = {
    allocations: [
      { month: 1, volume: "250" },
      { month: 2, volume: "140" },
    ],
  };

  beforeAll(async () => {
    const seeded = await seedActiveProject(admin, {
      code: `RKP-${tag}`,
      name: "Pipa Rekap Uji",
      start,
      mail,
      people: {
        tl: { name: "Rina Team Leader", role: "team_leader" },
        ani: { name: "Ani Inspector", role: "inspector", pic: true },
        oka: { name: "Oka Owner", role: "owner" },
        asing: { name: "Bukan Anggota" },
      },
      items,
    });
    ({ userIds, projectId: project } = seeded);
    projects.push(project);
    item = seeded.itemIds[0] ?? "";
    for (const who of Object.keys(userIds))
      clients[who] = await signedInClient(mail(who));
    for (let week = 1; week <= 5; week++)
      for (const [i, d] of requiredDays(week).entries())
        await approveDay(
          as("tl"),
          project,
          d,
          i === 0 && week !== 3 ? { [item]: week === 5 ? "400" : "100" } : {},
        );
    for (const week of [1, 2, 3, 4])
      await sealWeek(
        as("tl"),
        project,
        week,
        week === 3 ? [] : [{ id: item, daily: "100" }],
      );
  }, 120_000);

  afterAll(async () => {
    for (const p of projects) await removeProjectFiles(admin, p);
    await cleanup(admin, projects, Object.values(userIds));
  });

  it("PG-08: bulan ditahan sampai minggu yang melintasi akhirnya disahkan", async () => {
    expect(await issues()).toEqual(["Minggu 5 belum disahkan."]);
    const early = await issue(0);
    expect(early.error?.code).toBe("22023");
    expect(early.error?.message).toContain("Minggu 5 belum disahkan");
    await sealWeek(as("tl"), project, 5, [
      {
        id: item,
        daily: "400",
        measured: "390",
        reason: "Ukur bersama",
        ...crossing,
      },
    ]);
    expect(await issues()).toEqual([]);
    expect((await issues(2))?.[0]).toContain("belum disahkan");
    expect(await issues(99)).toEqual(["Bulan ini di luar masa pelaksanaan."]);
  });

  it("alokasi 250 + 140 masuk bulannya masing-masing, jumlah tetap 390", async () => {
    const all = await sources();
    expect(await volumes(all)).toEqual({ "1": 550, "2": 140 });
    const measured = await admin
      .from("measured_items")
      .select("measured_volume")
      .in("approval_id", all);
    expect(
      (measured.data ?? []).reduce((s, m) => s + Number(m.measured_volume), 0),
    ).toBe(690);
  });

  it("hanya Team Leader, sumber dan versi terkini; kirim ulang = satu rekap", async () => {
    for (const who of ["ani", "oka", "asing"])
      expect((await issue(0, { who })).error?.code, who).toBe("42501");
    expect((await issue(1)).error?.code).toBe("40001");
    expect(
      (await issue(0, { sources: (await sources()).slice(1) })).error?.code,
    ).toBe("40001");
    const id = randomUUID();
    const twice = await Promise.all([issue(0, { id }), issue(0, { id })]);
    expect(twice.map((r) => r.data)).toEqual([1, 1]);
    expect((await issue(0)).error?.code).toBe("40001");
    expect((await issue(1, { reason: "Ulang" })).error?.message).toContain(
      "Tidak ada perubahan",
    );
    const rows = await as("ani")
      .from("monthly_recaps")
      .select("version_no, period_start, period_end, contract_version_id");
    expect(rows.data).toHaveLength(1);
    const version = await admin
      .from("contract_versions")
      .select("id, end_date")
      .eq("project_id", project)
      .single();
    const scope = monthScope(
      [
        {
          id: version.data?.id ?? "",
          versionNo: 1,
          label: "",
          effectiveDate: start,
          changeId: null,
          startDate: start,
          endDate: version.data?.end_date ?? "",
        },
      ],
      1,
      today,
    );
    expect(rows.data?.[0]).toMatchObject({
      period_start: scope?.start,
      period_end: scope?.end,
      contract_version_id: scope?.version.id,
    });
  });

  it("tabel rekap tidak dapat ditulis langsung; Owner membaca lewat fungsi", async () => {
    const row = await as("tl")
      .from("monthly_recaps")
      .update({ issued_name: "x" })
      .eq("project_id", project);
    expect(row.error?.code).toBe("42501");
    for (const who of ["oka", "asing"])
      expect((await as(who).from("monthly_recaps").select("id")).data).toEqual(
        [],
      );
    const denied = await as("asing").rpc("get_recap_index", {
      p_project: project,
    });
    expect(denied.error?.code).toBe("42501");
    expect(
      (
        await as("oka").rpc("get_recap_issues", {
          p_project: project,
          p_month: 1,
        })
      ).error?.code,
    ).toBe("42501");
    expect(await volumes(await sources(), "oka")).toEqual({
      "1": 550,
      "2": 140,
    });
  });

  it("MG-04: koreksi setelah terbit ditinjau, lalu versi pengganti beralasan", async () => {
    const before = await sources();
    // Harian minggu 2 dikoreksi: rekap terbit tidak berubah, penerbitan ditahan.
    await approveDay(as("tl"), project, requiredDays(2)[0] ?? "", {
      [item]: "80",
    });
    expect(await issues()).toEqual([
      "Minggu 2 perlu ditinjau dan disahkan ulang.",
    ]);
    const again = (week: number, daily: string) =>
      sealWeek(
        as("tl"),
        project,
        week,
        week === 3
          ? []
          : [
              {
                id: item,
                daily,
                ...(week === 5
                  ? { measured: "390", reason: "Ukur bersama", ...crossing }
                  : {}),
              },
            ],
        "Koreksi volume",
      );
    await again(2, "80");
    expect((await issues())?.[0]).toBe(
      "Minggu 3, 4, 5 perlu ditinjau dan disahkan ulang.",
    );
    await again(3, "");
    await again(4, "100");
    await again(5, "400");
    expect(await issues()).toEqual([]);

    // Sumber yang dilihat sebelum koreksi ditolak; alasan wajib.
    expect(
      (await issue(1, { sources: before, reason: "Koreksi" })).error?.code,
    ).toBe("40001");
    expect((await issue(1)).error?.code).toBe("22023");
    expect((await issue(1, { reason: "Koreksi minggu 2" })).data).toBe(2);

    const recaps = list(await index(), "recaps");
    const used = (r: unknown) =>
      list(r, "sources").flatMap((s) => text(s) ?? []);
    expect(await volumes(used(recaps[0]))).toEqual({ "1": 550, "2": 140 });
    expect(await volumes(used(recaps[1]))).toEqual({ "1": 530, "2": 140 });
    expect(text(field(recaps[1], "reason"))).toBe("Koreksi minggu 2");
    const owner = JSON.stringify(await index("oka"));
    expect(owner).not.toContain("Koreksi minggu 2");
    expect(owner).toContain('"version_no":2');
  });

  it("PG-07: rentang bulan pendek sama antara database dan aplikasi", async () => {
    const short = await seedActiveProject(admin, {
      code: `RKB-${tag}`,
      name: "Bulan Pendek Uji",
      start: "2026-01-31",
      mail: (who) => mail(`pendek-${who}`),
      people: { pic: { name: "Budi PIC", role: "inspector", pic: true } },
      items,
    });
    projects.push(short.projectId);
    userIds = {
      ...userIds,
      pendek: short.userIds.pic ?? "",
      admin: short.userIds.aktivasi ?? "",
    };
    const first = {
      id: "",
      versionNo: 1,
      label: "",
      effectiveDate: "2026-01-31",
      changeId: null,
      startDate: "2026-01-31",
      endDate: "2026-05-30",
    };
    for (const no of [1, 2, 3, 4, 5]) {
      const { data, error } = await admin.rpc("contract_month_scope", {
        p_project: short.projectId,
        p_month: no,
      });
      expect(error).toBeNull();
      const s = monthScope([first], no, today);
      expect(data?.map((d) => [d.period_start, d.period_end])).toEqual(
        s ? [[s.start, s.end]] : [],
      );
    }
  });
});

/**
 * Addendum berlaku Rabu minggu 3, di tengah bulan kontrak 1. Volume disahkan
 * dengan dua dasar kontrak, lalu dikoreksi setelah rekap terbit.
 */
describe("rekap bulanan dengan perubahan kontrak di tengah bulan", () => {
  const tag = runTag();
  const mail = (who: string) => `${who}.${tag.toLowerCase()}@uji.simp.local`;
  let userIds: Record<string, string> = {};
  let project = "";
  let item = "";
  let tl: Db;
  let first = "";
  let second = "";
  const change = randomUUID();
  const must = <T>(r: {
    data: T;
    error: { message: string } | null;
  }): NonNullable<T> => {
    if (r.error || r.data === null || r.data === undefined)
      throw new Error(r.error?.message ?? "data kosong");
    return r.data;
  };
  const str = (v: unknown, k: string) => text(field(v, k)) ?? "";
  const index = async () =>
    must(await tl.rpc("get_recap_index", { p_project: project }));
  const issue = async (version: number, reason = "") =>
    must(
      await tl.rpc("issue_monthly_recap", {
        p_id: randomUUID(),
        p_project: project,
        p_month: 1,
        p_expected_version: version,
        p_sources: list(await index(), "approvals")
          .filter((a) => field(a, "active") === true)
          .map((a) => str(a, "id")),
        p_reason: reason,
      }),
    );
  /** Rekap terbit dihitung ulang dari sumbernya, seperti halaman rekap. */
  const recapOf = async (versionNo: number) => {
    const recap = list(await index(), "recaps").find(
      (r) => field(r, "version_no") === versionNo,
    );
    const sources = list(recap, "sources").flatMap((s) => text(s) ?? []);
    const contract = str(recap, "contract_version_id");
    const raw = must(
      await tl.rpc("get_approval_volumes", {
        p_project: project,
        p_approvals: sources,
      }),
    );
    const parts = (Array.isArray(raw) ? raw : []).map((p): VolumePart => ({
      approval: str(p, "approval"),
      item: str(p, "item"),
      month: Number(field(p, "month")),
      volume: plainToScaled(str(p, "volume"), VOLUME_DP) ?? 0n,
    }));
    const basis = must(
      await tl.rpc("get_contract_basis", {
        p_project: project,
        p_version: contract,
      }),
    );
    const rows = list(basis, "rows").map((r): RabRow => ({
      id: str(r, "work_item_id"),
      parentId: null,
      kind: "item",
      code: str(r, "code"),
      description: str(r, "description"),
      unit: str(r, "unit"),
      volume: dbNumberToInput(str(r, "volume")),
      unitPrice: dbNumberToInput(str(r, "unit_price")),
    }));
    const { before, during } = splitMonth(parts, 1);
    const { data: measured } = await admin
      .from("measured_items")
      .select("measured_volume")
      .in("approval_id", sources);
    return {
      contract,
      rows,
      sources: sources.sort(),
      recap: buildRecap({ rows }, before, during),
      allocated: parts.reduce((s, p) => s + p.volume, 0n),
      measured: (measured ?? []).reduce(
        (s, m) => s + BigInt(Math.round(Number(m.measured_volume) * 1e6)),
        0n,
      ),
    };
  };
  const seal = (week: number, reason = "", weekTwo = "100") =>
    sealWeek(
      tl,
      project,
      week,
      [
        week === 5
          ? {
              id: item,
              daily: "390",
              allocations: [
                { month: 1, volume: "250" },
                { month: 2, volume: "140" },
              ],
            }
          : {
              id: item,
              daily: week === 2 ? weekTwo : "100",
              parts:
                week === 3
                  ? [
                      { version: first, volume: "60" },
                      { version: second, volume: "40" },
                    ]
                  : [],
            },
      ],
      reason,
    );

  beforeAll(async () => {
    const seeded = await seedActiveProject(admin, {
      code: `RKA-${tag}`,
      name: "Pipa Rekap Addendum Uji",
      start,
      mail,
      people: {
        tl: { name: "Rina Team Leader", role: "team_leader" },
        ani: { name: "Ani Inspector", role: "inspector", pic: true },
      },
      items,
    });
    ({ userIds, projectId: project } = seeded);
    item = seeded.itemIds[0] ?? "";
    tl = await signedInClient(mail("tl"));
    first = must(
      await admin
        .from("contract_versions")
        .select("id")
        .eq("project_id", project)
        .single(),
    ).id;
    const approve = async (week: number) => {
      for (const [i, d] of requiredDays(week).entries())
        await approveDay(tl, project, d, {
          ...(week === 3 && i === 0 ? { [item]: "60" } : {}),
          ...(week === 3 && i === 3 ? { [item]: "40" } : {}),
          ...(week !== 3 && i === 0
            ? { [item]: week === 5 ? "390" : "100" }
            : {}),
        });
    };
    for (const week of [1, 2]) {
      await approve(week);
      await seal(week);
    }
    const draft = must(
      await tl.rpc("save_contract_change", {
        p_project: project,
        p_id: change,
        p_expected_version: 0,
        p_data: {
          kind: "addendum",
          number: "01/ADD/UJI",
          doc_date: start,
          effective_date: requiredDays(3)[2] ?? "",
          reason: "Perpanjangan jalur sesuai pengukuran ulang",
          edits: { [item]: { add: "200" } },
        },
      }),
    );
    const file = randomUUID();
    const path = `${project}/${change}/${file}.pdf`;
    must(
      await tl.storage
        .from("dokumen-kontrak")
        .upload(path, new TextEncoder().encode("%PDF-1.4 uji"), {
          contentType: "application/pdf",
        }),
    );
    const attached = await tl.rpc("set_contract_change_file", {
      p_id: file,
      p_change: change,
      p_path: path,
      p_kind: "pengesahan",
      p_name: "dokumen.pdf",
    });
    if (attached.error) throw new Error(attached.error.message);
    const recorded = await tl.rpc("record_contract_change", {
      p_change: change,
      p_expected_version: draft,
      p_operation_id: randomUUID(),
    });
    if (recorded.error) throw new Error(recorded.error.message);
    second = must(
      await tl.rpc("activate_contract_change", {
        p_change: change,
        p_expected_version: draft,
        p_operation_id: randomUUID(),
      }),
    );
    for (const week of [3, 4, 5]) {
      await approve(week);
      await seal(week);
    }
  }, 120_000);

  afterAll(async () => {
    await removeProjectFiles(admin, project);
    await cleanup(admin, [project], Object.values(userIds));
  });

  it("volume sekali, dasar kontrak penutup, versi lama tetap setelah koreksi", async () => {
    // Minggu 1–2 disahkan dengan kontrak awal, minggu 3–5 dengan addendum.
    expect(
      list(await index(), "approvals").map((a) =>
        str(a, "contract_version_id"),
      ),
    ).toEqual([first, first, second, second, second]);

    expect(await issue(0)).toBe(1);
    const v1 = await recapOf(1);
    expect(v1.contract).toBe(second);
    // 100 + 100 + (60 + 40) + 100 + 250; bagian 140 m milik bulan 2.
    expect(v1.recap.rows[0]).toMatchObject({
      contract: 1_200_000_000n,
      during: 650_000_000n,
      cumulative: 650_000_000n,
    });
    expect(v1.recap.cumulative).toBeCloseTo((650 / 1200) * 100, 8);
    expect(v1.recap.outside).toBe(0);
    expect(v1.allocated).toBe(790_000_000n);
    expect(v1.allocated).toBe(v1.measured);

    // T12: laporan bulanan memuat bagian bulan 1 saja, dengan volume addendum.
    const sheet = progressSheet({
      kind: "bulanan",
      head: sampleHead(),
      rows: v1.rows,
      period: {
        sheet: "B1",
        no: 1,
        week: 5,
        month: 1,
        start: "",
        end: "",
        dayNo: 31,
        totalDays: 120,
        before: new Map(v1.recap.rows.map((r) => [r.id, r.before])),
        during: new Map(v1.recap.rows.map((r) => [r.id, r.during])),
        previous: null,
        target: null,
        mark: null,
      },
    });
    const line = sheet.cells.get(18);
    const shown = (column: string) => {
      const v = line?.get(columnIndex(column))?.value;
      return v && "n" in v ? Number(v.n) / 10 ** v.dp : null;
    };
    expect(["H", "M", "O", "Q"].map(shown)).toEqual([1200, 0, 650, 650]);
    expect(shown("R")).toBeCloseTo((650 / 1200) * 100, 8);

    await approveDay(tl, project, requiredDays(2)[0] ?? "", { [item]: "80" });
    for (const week of [2, 3, 4, 5]) await seal(week, "Koreksi volume", "80");
    expect(await issue(1, "Koreksi minggu 2")).toBe(2);

    const v2 = await recapOf(2);
    expect(v2.contract).toBe(second);
    expect(v2.recap.rows[0]?.cumulative).toBe(630_000_000n);
    expect(v2.recap.cumulative).toBeCloseTo((630 / 1200) * 100, 8);
    expect(v2.sources).toHaveLength(5);
    expect(v2.allocated).toBe(v2.measured);
    // Versi 1: sumber, kontrak dan seluruh angkanya tidak berubah.
    expect(await recapOf(1)).toEqual(v1);
  }, 60_000);
});
