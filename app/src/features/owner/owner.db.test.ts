/**
 * T10 • Bacaan Owner pada Supabase lokal (PRD 03, U10). Jalankan: npm run test:db.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  addMember,
  approveDay,
  cleanup,
  createProject,
  type Db,
  removeProjectFiles,
  runTag,
  sealWeek,
  seedActiveProject,
  serviceClient,
  signedInClient,
  testCalendar,
} from "@/shared/supabase/test-support";

const admin = serviceClient();
const { start, requiredDays } = testCalendar();

describe("bacaan resmi Owner", () => {
  const tag = runTag();
  const mail = (who: string) => `${who}.${tag.toLowerCase()}@uji.simp.local`;
  const clients: Record<string, Db> = {};
  let userIds: Record<string, string> = {};
  let project = "";
  let draft = "";
  let item = "";
  const days = requiredDays(1);
  const [first = "", second = "", revised = ""] = days;
  const pending = requiredDays(2)[0] ?? "";
  const as = (who: string): Db => {
    const c = clients[who];
    if (!c) throw new Error(`klien ${who} belum siap`);
    return c;
  };
  const report = async (date: string, who = "oka") =>
    await as(who).rpc("get_approved_report", {
      p_project: project,
      p_date: date,
    });

  beforeAll(async () => {
    const seeded = await seedActiveProject(admin, {
      code: `OWN-${tag}`,
      name: "Pipa Owner Uji",
      start,
      mail,
      people: {
        tl: { name: "Rina Team Leader", role: "team_leader" },
        ani: { name: "Ani Inspector", role: "inspector", pic: true },
        oka: { name: "Oka Owner", role: "owner" },
        asing: { name: "Bukan Anggota" },
      },
      items: [
        {
          code: "1",
          description: "Pemasangan pipa",
          unit: "m",
          volume: 1000,
          unit_price: 50_000,
        },
      ],
    });
    ({ userIds, projectId: project } = seeded);
    item = seeded.itemIds[0] ?? "";
    for (const who of Object.keys(userIds))
      clients[who] = await signedInClient(mail(who));
    await approveDay(as("tl"), project, first, { [item]: "400" });
    for (const d of days.slice(1)) await approveDay(as("tl"), project, d);
    await sealWeek(as("tl"), project, 1, [
      { id: item, daily: "400", measured: "390", reason: "Rahasia internal" },
    ]);
    // Draf minggu berikutnya dan revisi terbuka: tidak boleh sampai ke Owner.
    await as("tl").rpc("open_daily_report", {
      p_project: project,
      p_date: pending,
    });
    const { data } = await admin
      .from("daily_reports")
      .select("id")
      .eq("project_id", project)
      .eq("report_date", revised)
      .single();
    await as("tl").rpc("open_daily_revision", {
      p_report: data?.id ?? "",
      p_reason: "Alasan internal revisi",
      p_operation_id: crypto.randomUUID(),
    });
  });

  afterAll(async () => {
    await removeProjectFiles(admin, project);
    await cleanup(
      admin,
      [project, draft].filter(Boolean),
      Object.values(userIds),
    );
  });

  it("identitas kontrak hanya dikirim setelah ada versi yang berlaku", async () => {
    const identity = {
      location: "Kabupaten Uji",
      agency: "Dinas Uji",
      consultant: "Konsultan Uji",
      contractor: "Kontraktor Uji",
    };
    draft = await createProject(admin, `OWD-${tag}`, "Proyek Draf Uji");
    await addMember(admin, {
      project_id: draft,
      user_id: userIds.oka ?? "",
      role: "owner",
      active_from: start,
    });
    const filled = await admin
      .from("contracts")
      .update(identity)
      .eq("project_id", draft)
      .select("id");
    expect(filled.data).toHaveLength(1);

    const hidden = await as("oka").rpc("get_official_overview", {
      p_project: draft,
    });
    expect(hidden.error).toBeNull();
    expect(hidden.data).toMatchObject({ contract: null, versions: [] });
    for (const value of Object.values(identity))
      expect(JSON.stringify(hidden.data)).not.toContain(value);

    const active = await as("oka").rpc("get_official_overview", {
      p_project: project,
    });
    expect(active.data).toMatchObject({
      contract: identity,
      versions: [{ version_no: 1 }],
    });
  });

  it("ringkasan hanya memuat minggu disahkan dan laporan disetujui", async () => {
    const { data, error } = await as("oka").rpc("get_official_overview", {
      p_project: project,
    });
    expect(error).toBeNull();
    const d = data as unknown as {
      weeks: { week: number; volumes: Record<string, string> }[];
      reports: { date: string }[];
      versions: { id: string }[];
      photos: { path: string }[];
    };
    expect(d.weeks.map((w) => w.week)).toEqual([1]);
    expect(Number(d.weeks[0]?.volumes[item])).toBe(390);
    expect(d.reports.map((r) => r.date).sort()).toEqual(days);
    const all = JSON.stringify(data);
    for (const hidden of [
      "Rahasia",
      "Alasan internal",
      "source_changed",
      '"400',
    ])
      expect(all).not.toContain(hidden);
    const basis = await as("oka").rpc("get_contract_basis", {
      p_project: project,
      p_version: d.versions[0]?.id ?? "",
    });
    expect(basis.error).toBeNull();
    expect(JSON.stringify(basis.data)).toContain("Pemasangan pipa");

    // Foto laporan disetujui dapat dibuka.
    const photo = await as("oka")
      .storage.from("laporan-foto")
      .download(d.photos[0]?.path ?? "");
    expect(photo.error).toBeNull();
  });

  it("laporan disetujui terbaca, draf tidak, tanpa catatan internal", async () => {
    const ok = await report(second);
    expect(ok.error).toBeNull();
    expect(ok.data).toMatchObject({ report_date: second, condition: "libur" });
    expect((await report(pending)).data).toBeNull();
    // Revisi terbuka: Owner tetap membaca versi yang disetujui.
    const old = await report(revised);
    expect(old.data).toMatchObject({ report_date: revised });
    expect(JSON.stringify(old.data)).not.toContain("Alasan internal");
  });

  it("tabel dan ringkasan internal tetap tertutup bagi Owner", async () => {
    const oka = as("oka");
    for (const table of [
      "contracts",
      "contract_versions",
      "item_versions",
      "daily_reports",
      "daily_revisions",
      "daily_photos",
      "measured_items",
      "measurement_approvals",
    ] as const) {
      const { data } = await oka
        .from(table)
        .select("project_id")
        .eq("project_id", project);
      expect(data, table).toEqual([]);
    }
    const internal = await oka.rpc("get_measurement_summary", {
      p_project: project,
    });
    expect(internal.error?.code).toBe("42501");
  });

  it("bukan anggota dan penugasan yang berakhir ditolak", async () => {
    const calls = (who: string) =>
      Promise.all([
        as(who).rpc("get_official_overview", { p_project: project }),
        report(first, who),
      ]);
    for (const r of await calls("asing")) expect(r.error?.code).toBe("42501");
    await admin
      .from("project_members")
      .update({ active_until: start })
      .eq("project_id", project)
      .eq("role", "owner");
    for (const r of await calls("oka")) expect(r.error?.code).toBe("42501");
  });

  it("foto laporan yang belum disetujui ditolak", async () => {
    await admin
      .from("project_members")
      .update({ active_until: null })
      .eq("project_id", project)
      .eq("role", "owner");
    const contribution = crypto.randomUUID();
    const photo = crypto.randomUUID();
    const path = `${project}/${contribution}/${photo}.jpg`;
    const { data: rev } = await as("tl")
      .from("daily_revisions")
      .select(
        "id, report:daily_reports!daily_revisions_report_id_project_id_fkey!inner(report_date)",
      )
      .eq("project_id", project)
      .eq("status", "draf")
      .eq("report.report_date", pending)
      .single();
    const tl = as("tl");
    const saved = await tl.rpc("save_contribution", {
      p_revision: rev?.id ?? "",
      p_id: contribution,
      p_expected_version: 0,
      p_work_item: item,
      p_location: "STA 1",
      p_description: "",
      p_volume: "5",
    });
    expect(saved.error).toBeNull();
    const up = await tl.storage
      .from("laporan-foto")
      .upload(path, new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), {
        contentType: "image/jpeg",
      });
    expect(up.error).toBeNull();
    await tl.rpc("add_report_photo", {
      p_id: photo,
      p_contribution: contribution,
      p_name: "draf.jpg",
    });
    const denied = await as("oka").storage.from("laporan-foto").download(path);
    expect(denied.error).not.toBeNull();
  });
});
