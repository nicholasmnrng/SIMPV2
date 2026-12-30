/**
 * T06 • Laporan harian dan foto pada Supabase lokal (U02–U04, LH-01–LH-10,
 * AK-01/AK-02). Setiap peran memakai sesi sendiri lewat RLS dan fungsi yang
 * dipanggil Server Action. Jalankan: npm run test:db.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  addMember,
  cleanup,
  createProject,
  createUser,
  type Db,
  prepareActivation,
  runTag,
  serviceClient,
  signedInClient,
  wibDate,
} from "@/shared/supabase/test-support";

const admin = serviceClient();
const BUCKET = "laporan-foto";
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0xff, 0xd9]);
const RECAP = {
  condition: "ada-kegiatan",
  condition_reason: "",
  work_start: "07:30",
  work_end: "16:30",
  has_material: false,
  has_issue: false,
  notes: "",
  workforce: { pekerja: 8, mandor: 1 },
  weather: {
    pagi: { condition: "baik", start: "", end: "" },
    siang: { condition: "baik", start: "", end: "" },
    sore: { condition: "hujan", start: "15:00", end: "16:00" },
  },
  materials: [],
  issues: [],
};

describe("laporan harian: satu identitas, kontribusi, foto dan pengiriman", () => {
  const tag = runTag();
  const mail = (who: string) => `${who}.${tag.toLowerCase()}@uji.simp.local`;
  const ids: Record<string, string> = {};
  const clients: Record<string, Db> = {};
  const people = [
    ["adm", "Admin Laporan"],
    ["tl", "Rina Team Leader"],
    ["ani", "Ani Inspector"],
    ["budi", "Budi Inspector"],
    ["eko", "Eko Engineer"],
    ["oka", "Oka Owner"],
    ["lain", "Inspector Proyek B"],
  ] as const;
  let project = "";
  let other = "";
  let item = "";
  const today = wibDate();
  const yesterday = wibDate(-1);

  const as = (who: string): Db => {
    const c = clients[who];
    if (!c) throw new Error(`klien ${who} belum siap`);
    return c;
  };
  const id = (who: string) => ids[who] ?? "";

  const open = async (who: string, date: string, p = project) =>
    as(who).rpc("open_daily_report", { p_project: p, p_date: date });
  const revisionOf = async (date: string) => {
    const { data, error } = await admin
      .from("daily_reports")
      .select(
        "id, report_no, daily_revisions!daily_revisions_report_id_project_id_fkey(id, status, recap_version, submitted_name, daily_contributions(id, version, volume::text, author_name, daily_photos(id)))",
      )
      .eq("project_id", project)
      .eq("report_date", date)
      .single();
    if (error) throw new Error(error.message);
    const rev = data.daily_revisions[0];
    if (!rev || data.daily_revisions.length !== 1)
      throw new Error("harus tepat satu revisi");
    return { reportId: data.id, no: data.report_no, ...rev };
  };
  const contribute = (
    who: string,
    revision: string,
    contribution: string,
    volume: string,
    version = 0,
    location = "STA 0+100",
  ) =>
    as(who).rpc("save_contribution", {
      p_revision: revision,
      p_id: contribution,
      p_expected_version: version,
      p_work_item: item,
      p_location: location,
      p_description: "",
      p_volume: volume,
    });
  const photo = async (who: string, contribution: string, photoId: string) => {
    const path = `${project}/${contribution}/${photoId}.jpg`;
    const up = await as(who)
      .storage.from(BUCKET)
      .upload(path, JPEG, { contentType: "image/jpeg" });
    const add = await as(who).rpc("add_report_photo", {
      p_id: photoId,
      p_contribution: contribution,
      p_name: "galian.jpg",
    });
    return { path, up, add };
  };
  const recap = (who: string, revision: string, version: number, data = {}) =>
    as(who).rpc("save_daily_recap", {
      p_revision: revision,
      p_expected_version: version,
      p_recap: { ...RECAP, ...data },
    });
  const submit = async (
    who: string,
    date: string,
    operation = randomUUID(),
  ) => {
    const r = await revisionOf(date);
    return as(who).rpc("submit_daily_report", {
      p_revision: r.id,
      p_expected_recap: r.recap_version,
      p_seen: Object.fromEntries(
        r.daily_contributions.map((c) => [c.id, c.version]),
      ),
      p_operation_id: operation,
    });
  };

  beforeAll(async () => {
    for (const [key, name] of people)
      ids[key] = await createUser(admin, mail(key), name);
    await admin.from("profiles").update({ is_admin: true }).eq("id", id("adm"));
    project = await createProject(admin, `LAP-${tag}`, "Laporan Uji");
    other = await createProject(admin, `LAPB-${tag}`, "Laporan Uji B");
    for (const [p, who, role, pic] of [
      [project, "tl", "team_leader", false],
      [project, "ani", "inspector", true],
      [project, "budi", "inspector", false],
      [project, "eko", "engineer", false],
      [project, "oka", "owner", false],
      [other, "lain", "inspector", true],
    ] as const)
      await addMember(admin, {
        project_id: p,
        user_id: id(who),
        role,
        is_pic: pic,
        active_from: wibDate(-14),
      });
    const version = await admin
      .from("contract_versions")
      .select("id")
      .eq("project_id", project)
      .single();
    const w = await admin
      .from("work_items")
      .insert({ project_id: project })
      .select("id")
      .single();
    item = w.data?.id ?? "";
    const { error } = await admin.from("item_versions").insert({
      contract_version_id: version.data?.id ?? "",
      work_item_id: item,
      project_id: project,
      kind: "item",
      position: 0,
      code: "1",
      description: "Galian tanah",
      unit: "m",
      volume: 100,
      unit_price: 50_000,
    });
    if (error) throw new Error(error.message);
    for (const p of [project, other]) await prepareActivation(admin, p);
    for (const [key] of people) clients[key] = await signedInClient(mail(key));
    const early = await open("ani", today);
    expect(early.error?.code).toBe("55000");
    for (const p of [project, other]) {
      const s = await as("adm").rpc("set_project_status", {
        p_project: p,
        p_status: "aktif",
        p_reason: "",
        p_operation_id: randomUUID(),
      });
      if (s.error) throw new Error(s.error.message);
    }
  });

  afterAll(async () => {
    const { data } = await admin
      .from("daily_photos")
      .select("path")
      .eq("project_id", project);
    if (data?.length)
      await admin.storage.from(BUCKET).remove(data.map((p) => p.path));
    await cleanup(admin, [project, other], Object.values(ids));
  });

  it("U02: PIC dan Team Leader membuka tanggal kosong bersamaan = satu laporan dan nomor", async () => {
    const results = await Promise.all(
      ["ani", "tl", "budi", "ani", "tl", "budi"].map((who) => open(who, today)),
    );
    expect(results.map((r) => r.error)).toEqual(results.map(() => null));
    expect(new Set(results.map((r) => r.data)).size).toBe(1);
    const r = await revisionOf(today);
    expect(r.no).toBe(8);
    expect(r.status).toBe("draf");
    const again = await open("ani", today);
    expect(again.data).toBe(r.reportId);
  });

  it("LH-02: tanggal mendatang dan di luar masa pelaksanaan ditolak", async () => {
    expect((await open("ani", wibDate(1))).error?.message).toContain(
      "mendatang",
    );
    expect((await open("ani", wibDate(-30))).error?.message).toContain(
      "di luar masa pelaksanaan",
    );
  });

  const c1 = randomUUID();
  const c2 = randomUUID();

  it("U03: dua Inspector 50 m + 35 m = 85 m; kirim ulang tidak menggandakan", async () => {
    const r = await revisionOf(today);
    expect((await contribute("ani", r.id, c1, "50")).data).toBe(1);
    expect(
      (await contribute("budi", r.id, c2, "35", 0, "STA 0+400")).data,
    ).toBe(1);
    // Respons hilang lalu dikirim ulang: ditolak sebagai usang, tidak ada baris kedua.
    expect((await contribute("budi", r.id, c2, "35")).error?.code).toBe(
      "40001",
    );
    const after = await revisionOf(today);
    const list = after.daily_contributions;
    expect(list).toHaveLength(2);
    expect(list.reduce((s, c) => s + Number(c.volume), 0)).toBe(85);
    expect(new Set(list.map((c) => c.author_name))).toEqual(
      new Set(["Ani Inspector", "Budi Inspector"]),
    );
  });

  it("LH-10: kontributor hanya mengubah miliknya dan tidak mengisi rekap", async () => {
    const r = await revisionOf(today);
    expect((await contribute("budi", r.id, c1, "1", 1)).error?.code).toBe(
      "42501",
    );
    const del = await as("budi").rpc("delete_contribution", {
      p_revision: r.id,
      p_id: c1,
      p_expected_version: 1,
    });
    expect(del.error?.code).toBe("42501");
    expect((await recap("budi", r.id, 0)).error?.code).toBe("42501");
    expect((await submit("budi", today)).error?.code).toBe("42501");
  });

  it("dua penyimpanan bersamaan pada baris sama: satu berhasil, satu ditolak usang", async () => {
    const r = await revisionOf(today);
    const two = await Promise.all([
      contribute("ani", r.id, c1, "50.5", 1),
      contribute("tl", r.id, c1, "49", 1),
    ]);
    expect(two.filter((x) => x.error === null)).toHaveLength(1);
    expect(two.find((x) => x.error)?.error?.code).toBe("40001");
    expect((await contribute("tl", r.id, c1, "50", 2)).data).toBe(3);
    // Perubahan Team Leader atas catatan Ani tercatat dengan nilai sebelum/sesudah.
    const { data } = await admin
      .from("audit_events")
      .select("changes")
      .eq("project_id", project)
      .eq("operation", "report.contribution_edit")
      .order("id", { ascending: false })
      .limit(1)
      .single();
    expect(data?.changes).toMatchObject({
      author_name: "Ani Inspector",
      actor_name: "Rina Team Leader",
      after: { volume: "50" },
    });
  });

  it("volume tidak sah ditolak tanpa pembulatan diam-diam", async () => {
    const r = await revisionOf(today);
    for (const bad of ["-1", "abc", "1.1234567", "1e3"])
      expect(
        (await contribute("ani", r.id, randomUUID(), bad)).error?.code,
      ).toBe("22023");
    expect((await revisionOf(today)).daily_contributions).toHaveLength(2);
  });

  it("U04: draf tanpa foto tersimpan, pengiriman ditahan sampai foto tersedia", async () => {
    const r = await revisionOf(today);
    expect((await recap("ani", r.id, 0)).data).toBe(1);
    expect((await recap("tl", r.id, 0)).error?.code).toBe("40001");
    const held = await submit("ani", today);
    expect(held.error?.message).toBe(
      "Laporan belum dapat dikirim: 1: tambahkan minimal satu foto.",
    );
    expect((await revisionOf(today)).status).toBe("draf");
  });

  const p1 = randomUUID();
  it("foto: unggah ulang dengan ID sama tidak menggandakan; tanpa berkas ditolak", async () => {
    const none = await as("ani").rpc("add_report_photo", {
      p_id: randomUUID(),
      p_contribution: c1,
      p_name: "x.jpg",
    });
    expect(none.error?.message).toContain("Berkas foto belum tersimpan");
    const first = await photo("ani", c1, p1);
    expect([first.up.error, first.add.error]).toEqual([null, null]);
    const again = await photo("ani", c1, p1);
    expect(again.up.error).not.toBeNull();
    expect(again.add.error).toBeNull();
    const { count } = await admin
      .from("daily_photos")
      .select("id", { count: "exact", head: true })
      .eq("contribution_id", c1);
    expect(count).toBe(1);
  });

  it("AK-02: berkas foto privat; peran lain dan proyek lain ditolak", async () => {
    const path = `${project}/${c1}/${p1}.jpg`;
    for (const who of ["ani", "tl", "eko"])
      expect(
        (await as(who).storage.from(BUCKET).createSignedUrl(path, 60)).error,
      ).toBeNull();
    for (const who of ["oka", "lain"])
      expect(
        (await as(who).storage.from(BUCKET).createSignedUrl(path, 60)).error,
      ).not.toBeNull();
    // Kontributor tidak menaruh berkas pada pekerjaan orang lain; Engineer tidak mengunggah.
    for (const who of ["budi", "eko", "oka", "lain"])
      expect((await photo(who, c1, randomUUID())).up.error).not.toBeNull();
    // Bukti yang tercatat tidak dapat dihapus langsung dari penyimpanan.
    await as("ani").storage.from(BUCKET).remove([path]);
    expect(
      (await as("ani").storage.from(BUCKET).download(path)).error,
    ).toBeNull();
  });

  it("RLS: Owner dan proyek lain tidak melihat draf; tidak ada penulisan langsung", async () => {
    for (const table of [
      "daily_reports",
      "daily_revisions",
      "daily_contributions",
      "daily_photos",
      "daily_workforce",
      "daily_weather",
    ] as const) {
      for (const who of ["oka", "lain"])
        expect(
          (
            await as(who)
              .from(table)
              .select("project_id")
              .eq("project_id", project)
          ).data,
        ).toEqual([]);
      expect(
        (
          await as("eko")
            .from(table)
            .select("project_id")
            .eq("project_id", project)
        ).data?.length,
      ).toBeGreaterThan(0);
    }
    const direct = await as("ani")
      .from("daily_contributions")
      .update({ volume: 1 })
      .eq("id", c1);
    expect(direct.error?.code).toBe("42501");
    for (const who of ["eko", "oka", "lain"])
      expect((await open(who, yesterday)).error?.code).toBe("42501");
  });

  it("U03: PIC dipindahkan; pengganti melanjutkan, penulis dan nomor tetap", async () => {
    const pic = await admin
      .from("project_members")
      .select("id")
      .eq("project_id", project)
      .eq("is_pic", true)
      .single();
    const before = await revisionOf(today);
    const moved = await as("tl").rpc("transfer_pic", {
      p_project: project,
      p_new_user: id("budi"),
      p_start: today,
      p_reason: "Rotasi petugas",
      p_operation_id: randomUUID(),
      p_expected_member: pic.data?.id ?? "",
    });
    expect(moved.error).toBeNull();
    // Budi kini PIC: mengisi rekap; Ani menjadi kontributor.
    expect((await recap("budi", before.id, 1)).data).toBe(2);
    expect((await recap("ani", before.id, 2)).error?.code).toBe("42501");
    const after = await revisionOf(today);
    expect([after.reportId, after.no]).toEqual([before.reportId, before.no]);
    expect(after.daily_contributions.map((c) => c.author_name).sort()).toEqual([
      "Ani Inspector",
      "Budi Inspector",
    ]);
  });

  it("pengiriman ditahan bila entri rekan berubah sejak diperiksa", async () => {
    await photo("budi", c2, randomUUID());
    const r = await revisionOf(today);
    const res = await as("budi").rpc("submit_daily_report", {
      p_revision: r.id,
      p_expected_recap: r.recap_version,
      p_seen: { [c2]: 1 },
      p_operation_id: randomUUID(),
    });
    expect(res.error?.code).toBe("40001");
  });

  it("LH-09: hari nihil tidak dapat dikirim dengan pekerjaan tercatat", async () => {
    const r = await revisionOf(today);
    await recap("budi", r.id, 2, {
      condition: "libur",
      condition_reason: "Libur",
    });
    expect((await submit("budi", today)).error?.message).toContain(
      "Masih ada pekerjaan tercatat",
    );
    expect((await recap("budi", r.id, 3)).data).toBe(4);
  });

  it("U04: setelah foto lengkap terkirim sekali; ulang aman, isian terkunci", async () => {
    const operation = randomUUID();
    const first = await submit("budi", today, operation);
    expect(first.error).toBeNull();
    expect(first.data).toBe("menunggu-persetujuan");
    expect((await submit("budi", today, operation)).data).toBe(
      "menunggu-persetujuan",
    );
    expect((await submit("budi", today)).error?.code).toBe("55000");
    const r = await revisionOf(today);
    expect(r.submitted_name).toBe("Budi Inspector");
    expect((await contribute("ani", r.id, c1, "10", 3)).error?.code).toBe(
      "55000",
    );
    expect((await photo("ani", c1, randomUUID())).up.error).not.toBeNull();
    const { count } = await admin
      .from("audit_events")
      .select("id", { count: "exact", head: true })
      .eq("project_id", project)
      .eq("operation", "report.submit");
    expect(count).toBe(1);
  });

  it("volume dibatasi sisa kontrak dari laporan terkirim lain; draf tidak dihitung", async () => {
    await open("tl", yesterday);
    const r = await revisionOf(yesterday);
    const c = randomUUID();
    await contribute("tl", r.id, c, "15.000001");
    await photo("tl", c, randomUUID());
    await recap("tl", r.id, 0);
    // Kontrak 100, terkirim 85: 15,000001 melebihi, 15 tepat habis.
    expect((await submit("tl", yesterday)).error?.message).toContain(
      "volume melebihi sisa kontrak",
    );
    await contribute("tl", r.id, c, "15", 1);
    const totals = async (date: string) =>
      (
        await as("eko").rpc("get_item_totals", {
          p_project: project,
          p_date: date,
        })
      ).data?.map((t) => Number(t.before));
    expect(await totals(today)).toEqual([]);
    expect((await submit("tl", yesterday)).error).toBeNull();
    expect(await totals(today)).toEqual([15]);
    expect(await totals(yesterday)).toEqual([0]);
  });

  it("proyek arsip: laporan dan foto hanya dapat dibaca", async () => {
    const day = wibDate(-2);
    await open("ani", day);
    const r = await revisionOf(day);
    const s = await as("adm").rpc("set_project_status", {
      p_project: project,
      p_status: "arsip",
      p_reason: "Uji arsip",
      p_operation_id: randomUUID(),
    });
    expect(s.error).toBeNull();
    expect((await contribute("ani", r.id, randomUUID(), "1")).error?.code).toBe(
      "55000",
    );
    expect(
      (
        await as("ani")
          .from("daily_reports")
          .select("id")
          .eq("project_id", project)
      ).data,
    ).toHaveLength(3);
    // Dipulihkan agar pembersihan data uji dapat menghapus proyek.
    await as("adm").rpc("set_project_status", {
      p_project: project,
      p_status: "aktif",
      p_reason: "Selesai uji",
      p_operation_id: randomUUID(),
    });
  });
});
