/**
 * T07 • Persetujuan dan revisi pada Supabase lokal (U05, LH-11, K1, catatan
 * Engineer) serta lokasi foto. Jalankan: npm run test:db.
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
const GPS = {
  p_latitude: -7.123456,
  p_longitude: 110.654321,
  p_location_source: "foto",
};
const fine = { condition: "baik", start: "", end: "" };
const RECAP = {
  condition: "ada-kegiatan",
  condition_reason: "",
  work_start: "07:30",
  work_end: "16:30",
  has_material: false,
  has_issue: false,
  notes: "",
  workforce: { pekerja: 8 },
  weather: { pagi: fine, siang: fine, sore: fine },
  materials: [],
  issues: [],
};

describe("persetujuan, revisi dan versi berlaku", () => {
  const tag = runTag();
  const mail = (who: string) => `${who}.${tag.toLowerCase()}@uji.simp.local`;
  const ids: Record<string, string> = {};
  const clients: Record<string, Db> = {};
  const people = [
    ["adm", "Admin Setuju"],
    ["tl", "Rina Team Leader"],
    ["ani", "Ani Inspector"],
    ["budi", "Budi Inspector"],
    ["eko", "Eko Engineer"],
    ["oka", "Oka Owner"],
  ] as const;
  let project = "";
  let item = "";
  const [d1, d2, d3, d4] = [wibDate(-1), wibDate(-2), wibDate(-3), wibDate(-4)];
  const today = wibDate();

  const as = (who: string): Db => {
    const c = clients[who];
    if (!c) throw new Error(`klien ${who} belum siap`);
    return c;
  };

  const reportOf = async (date: string) => {
    const { data, error } = await admin
      .from("daily_reports")
      .select(
        "id, approved_revision_id, versions:daily_revisions!daily_revisions_report_id_project_id_fkey(id, revision_no, status, closed_as, closed_reason, revision_reason, recap_version, submitted_name, decided_name, self_approval_reason, daily_contributions(id, version, volume, author_name, daily_photos(id, path, latitude, longitude, location_source)))",
      )
      .eq("project_id", project)
      .eq("report_date", date)
      .single();
    if (error) throw new Error(error.message);
    const versions = data.versions.sort(
      (a, b) => a.revision_no - b.revision_no,
    );
    const last = versions.at(-1);
    if (!last) throw new Error("tanpa revisi");
    return { ...data, versions, last };
  };
  const contribute = async (
    who: string,
    date: string,
    volume: string,
    gps: object = GPS,
  ) => {
    const { last } = await reportOf(date);
    const id = randomUUID();
    const c = await as(who).rpc("save_contribution", {
      p_revision: last.id,
      p_id: id,
      p_expected_version: 0,
      p_work_item: item,
      p_location: "STA 0+100",
      p_description: "",
      p_volume: volume,
    });
    if (c.error) throw new Error(c.error.message);
    const photoId = randomUUID();
    await as(who)
      .storage.from(BUCKET)
      .upload(`${project}/${id}/${photoId}.jpg`, JPEG, {
        contentType: "image/jpeg",
      });
    const p = await as(who).rpc("add_report_photo", {
      p_id: photoId,
      p_contribution: id,
      p_name: "galian.jpg",
      ...gps,
    });
    return { id, photo: p };
  };
  const setVolume = async (who: string, date: string, volume: string) => {
    const { last } = await reportOf(date);
    const [first, ...others] = last.daily_contributions;
    for (const o of others)
      await as(who).rpc("delete_contribution", {
        p_revision: last.id,
        p_id: o.id,
        p_expected_version: o.version,
      });
    return as(who).rpc("save_contribution", {
      p_revision: last.id,
      p_id: first!.id,
      p_expected_version: first!.version,
      p_work_item: item,
      p_location: "STA 0+100",
      p_description: "",
      p_volume: volume,
    });
  };
  const start = async (date: string) => {
    const o = await as("ani").rpc("open_daily_report", {
      p_project: project,
      p_date: date,
    });
    if (o.error) throw new Error(o.error.message);
    const { last } = await reportOf(date);
    const r = await as("ani").rpc("save_daily_recap", {
      p_revision: last.id,
      p_expected_version: 0,
      p_recap: RECAP,
    });
    if (r.error) throw new Error(r.error.message);
  };
  const submit = async (who: string, date: string) => {
    const { last } = await reportOf(date);
    return as(who).rpc("submit_daily_report", {
      p_revision: last.id,
      p_expected_recap: last.recap_version,
      p_seen: Object.fromEntries(
        last.daily_contributions.map((c) => [c.id, c.version]),
      ),
      p_operation_id: randomUUID(),
    });
  };
  const approve = (
    who: string,
    revision: string,
    reason = "",
    op = randomUUID(),
  ) =>
    as(who).rpc("approve_daily_report", {
      p_revision: revision,
      p_self_reason: reason,
      p_operation_id: op,
    });
  const requestRevision = (
    who: string,
    revision: string,
    reason: string,
    op = randomUUID(),
  ) =>
    as(who).rpc("request_daily_revision", {
      p_revision: revision,
      p_reason: reason,
      p_operation_id: op,
    });
  const openRevision = (who: string, report: string, reason: string) =>
    as(who).rpc("open_daily_revision", {
      p_report: report,
      p_reason: reason,
      p_operation_id: randomUUID(),
    });
  const totalBefore = async (date: string) =>
    (
      await as("eko").rpc("get_item_totals", {
        p_project: project,
        p_date: date,
      })
    ).data?.reduce((s, t) => s + Number(t.before), 0);

  beforeAll(async () => {
    for (const [key, name] of people)
      ids[key] = await createUser(admin, mail(key), name);
    await admin.from("profiles").update({ is_admin: true }).eq("id", ids.adm!);
    project = await createProject(admin, `STJ-${tag}`, "Persetujuan Uji");
    for (const [who, role, pic] of [
      ["tl", "team_leader", false],
      ["ani", "inspector", true],
      ["budi", "inspector", false],
      ["eko", "engineer", false],
      ["oka", "owner", false],
    ] as const)
      await addMember(admin, {
        project_id: project,
        user_id: ids[who]!,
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
    item = w.data!.id;
    const { error } = await admin.from("item_versions").insert({
      contract_version_id: version.data!.id,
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
    await prepareActivation(admin, project);
    for (const [key] of people) clients[key] = await signedInClient(mail(key));
    const s = await as("adm").rpc("set_project_status", {
      p_project: project,
      p_status: "aktif",
      p_reason: "",
      p_operation_id: randomUUID(),
    });
    if (s.error) throw new Error(s.error.message);
  });

  afterAll(async () => {
    const { data } = await admin
      .from("daily_photos")
      .select("path")
      .eq("project_id", project);
    if (data?.length)
      await admin.storage
        .from(BUCKET)
        .remove([...new Set(data.map((p) => p.path))]);
    await cleanup(admin, [project], Object.values(ids));
    const left = await admin
      .from("daily_reports")
      .select("id")
      .eq("project_id", project);
    expect(left.data).toEqual([]);
  });

  it("lokasi foto tersimpan; nilai tidak sah ditolak; tanpa lokasi tetap diterima", async () => {
    await start(d1);
    const a = await contribute("ani", d1, "50");
    expect(a.photo.error).toBeNull();
    for (const bad of [
      { ...GPS, p_latitude: 91 },
      { ...GPS, p_location_source: "tebakan" },
      { p_latitude: 1, p_longitude: 1 },
      { p_location_source: "foto" },
    ]) {
      const r = await as("ani").rpc("add_report_photo", {
        p_id: randomUUID(),
        p_contribution: a.id,
        p_name: "x.jpg",
        ...bad,
      });
      expect(r.error?.message).toBe("Lokasi foto tidak sah.");
    }
    expect((await contribute("budi", d1, "35", {})).photo.error).toBeNull();
    const photos = (await reportOf(d1)).last.daily_contributions.flatMap(
      (c) => c.daily_photos,
    );
    expect(photos.map((p) => p.location_source).sort()).toEqual(["foto", null]);
    expect(photos.find((p) => p.location_source)).toMatchObject({
      latitude: -7.123456,
      longitude: 110.654321,
    });
  });

  it("Engineer: catatan opsional hanya saat menunggu, tanpa hak memutuskan", async () => {
    const { last } = await reportOf(d1);
    const note = (who: string, id = randomUUID()) =>
      as(who).rpc("add_daily_note", {
        p_id: id,
        p_revision: last.id,
        p_body: "Cek kedalaman galian.",
      });
    expect((await note("eko")).error?.code).toBe("55000");
    expect((await submit("ani", d1)).error).toBeNull();
    const id = randomUUID();
    expect((await note("eko", id)).error).toBeNull();
    expect((await note("eko", id)).error).toBeNull();
    for (const who of ["ani", "tl", "oka"])
      expect((await note(who)).error?.code).toBe("42501");
    for (const [who, n] of [
      ["tl", 1],
      ["ani", 1],
      ["oka", 0],
    ] as const)
      expect(
        (
          await as(who)
            .from("daily_notes")
            .select("id")
            .eq("revision_id", last.id)
        ).data,
      ).toHaveLength(n);
    for (const who of ["eko", "ani", "adm", "oka"]) {
      expect((await approve(who, last.id)).error?.code).toBe("42501");
      expect((await requestRevision(who, last.id, "Coba")).error?.code).toBe(
        "42501",
      );
    }
  });

  it("U05: minta revisi menyimpan versi terkirim dan membuka salinannya untuk PIC", async () => {
    const before = await reportOf(d1);
    expect(
      (await requestRevision("tl", before.last.id, "  ")).error?.code,
    ).toBe("22023");
    const op = randomUUID();
    const first = await requestRevision(
      "tl",
      before.last.id,
      "Volume STA 0+400 keliru",
      op,
    );
    expect(first.error).toBeNull();
    const again = await requestRevision("tl", before.last.id, "Volume", op);
    expect(again.data).toBe(first.data);
    const { versions } = await reportOf(d1);
    expect(versions).toHaveLength(2);
    expect(versions[0]).toMatchObject({
      closed_as: "dikembalikan",
      closed_reason: "Volume STA 0+400 keliru",
      submitted_name: "Ani Inspector",
      decided_name: "Rina Team Leader",
      daily_contributions: before.last.daily_contributions,
    });
    expect(versions[1]).toMatchObject({
      id: first.data,
      status: "perlu-revisi",
      revision_reason: "Volume STA 0+400 keliru",
    });
    // Salinan: isi, penulis, berkas dan lokasi sama, baris berbeda.
    const shape = (v: (typeof versions)[number]) =>
      v.daily_contributions
        .map((c) => [
          c.author_name,
          c.volume,
          c.daily_photos.map((p) => [p.path, p.latitude, p.location_source]),
        ])
        .sort();
    expect(shape(versions[1]!)).toEqual(shape(versions[0]!));
    const old = await as("ani").rpc("save_daily_recap", {
      p_revision: versions[0]!.id,
      p_expected_version: 1,
      p_recap: RECAP,
    });
    expect(old.error?.code).toBe("55000");
  });

  it("foto yang dihapus dari revisi tetap ada pada versi lama", async () => {
    const { last, versions } = await reportOf(d1);
    const photo = last.daily_contributions[0]!.daily_photos[0]!;
    const del = await as("ani").rpc("edit_report_photo", { p_id: photo.id });
    expect(del.data).toBe(photo.path);
    await as("ani").storage.from(BUCKET).remove([photo.path]);
    expect(
      (await admin.storage.from(BUCKET).download(photo.path)).error,
    ).toBeNull();
    expect(
      versions[0]!.daily_contributions.flatMap((c) => c.daily_photos),
    ).toHaveLength(2);
    // Lengkapi lagi agar dapat dikirim ulang.
    const id = randomUUID();
    const c = last.daily_contributions[0]!.id;
    await as("ani")
      .storage.from(BUCKET)
      .upload(`${project}/${c}/${id}.jpg`, JPEG, { contentType: "image/jpeg" });
    const add = await as("ani").rpc("add_report_photo", {
      p_id: id,
      p_contribution: c,
      p_name: "baru.jpg",
      ...GPS,
    });
    expect(add.error).toBeNull();
  });

  it("U05: disetujui sekali; 85 m tidak terhitung ulang", async () => {
    expect(await totalBefore(today)).toBe(85);
    expect((await submit("ani", d1)).error).toBeNull();
    const { last } = await reportOf(d1);
    const op = randomUUID();
    expect((await approve("tl", last.id, "", op)).error).toBeNull();
    expect((await approve("tl", last.id, "", op)).error).toBeNull();
    expect((await approve("tl", last.id)).error?.code).toBe("40001");
    const after = await reportOf(d1);
    expect(after.approved_revision_id).toBe(last.id);
    expect(after.last).toMatchObject({
      status: "disetujui",
      submitted_name: "Ani Inspector",
      decided_name: "Rina Team Leader",
      self_approval_reason: null,
    });
    expect(await totalBefore(today)).toBe(85);
  });

  it("LH-11: versi disetujui tetap dipakai sampai penggantinya disetujui", async () => {
    const r = await reportOf(d1);
    expect((await openRevision("ani", r.id, "Koreksi")).error?.code).toBe(
      "42501",
    );
    expect((await openRevision("tl", r.id, "")).error?.code).toBe("22023");
    const both = await Promise.all([
      openRevision("tl", r.id, "Koreksi hasil ukur"),
      openRevision("tl", r.id, "Koreksi hasil ukur"),
    ]);
    expect(both.filter((x) => !x.error)).toHaveLength(1);
    expect((await reportOf(d1)).last).toMatchObject({
      revision_no: 2,
      status: "draf",
    });
    expect((await setVolume("ani", d1, "60")).error).toBeNull();
    expect(await totalBefore(today)).toBe(85);
    expect((await submit("ani", d1)).error).toBeNull();
    expect(await totalBefore(today)).toBe(85);
    const { last } = await reportOf(d1);
    expect((await approve("tl", last.id)).error).toBeNull();
    expect(await totalBefore(today)).toBe(60);
    expect((await reportOf(d1)).approved_revision_id).toBe(last.id);
  });

  it("LH-11: revisi dibatalkan dengan alasan tanpa mengubah versi berlaku", async () => {
    const r = await reportOf(d1);
    const opened = await openRevision("tl", r.id, "Periksa ulang");
    const cancel = (who: string, reason: string) =>
      as(who).rpc("cancel_daily_revision", {
        p_revision: opened.data!,
        p_reason: reason,
        p_operation_id: randomUUID(),
      });
    expect((await cancel("ani", "Tidak jadi")).error?.code).toBe("42501");
    expect((await cancel("tl", "")).error?.code).toBe("22023");
    expect((await cancel("tl", "Data awal sudah benar")).error).toBeNull();
    const after = await reportOf(d1);
    expect(after.approved_revision_id).toBe(r.approved_revision_id);
    expect(after.last).toMatchObject({
      closed_as: "dibatalkan",
      closed_reason: "Data awal sudah benar",
    });
    expect(await totalBefore(today)).toBe(60);
    expect((await setVolume("ani", d1, "1")).error?.code).toBe("55000");
    // Laporan dapat direvisi lagi setelah pembatalan.
    expect((await openRevision("tl", r.id, "Koreksi kedua")).error).toBeNull();
  });

  it("persetujuan memeriksa ulang sisa kontrak yang berubah sejak pengiriman", async () => {
    // d1 berlaku 60 dari 100 m; revisinya mengusulkan 100 m.
    expect((await setVolume("ani", d1, "100")).error).toBeNull();
    expect((await submit("ani", d1)).error).toBeNull();
    await start(d2);
    await contribute("ani", d2, "40");
    expect((await submit("ani", d2)).error).toBeNull();
    const rev = (await reportOf(d1)).last;
    expect((await approve("tl", rev.id)).error?.message).toContain(
      "volume melebihi sisa kontrak",
    );
    expect(
      (await approve("tl", (await reportOf(d2)).last.id)).error,
    ).toBeNull();
    expect(await totalBefore(today)).toBe(100);
  });

  it("dua keputusan bersamaan: hanya satu yang berlaku", async () => {
    await start(d3);
    await contribute("ani", d3, "0");
    const { last } = await reportOf(d3);
    await as("ani").rpc("save_contribution", {
      p_revision: last.id,
      p_id: last.daily_contributions[0]!.id,
      p_expected_version: 1,
      p_work_item: item,
      p_location: "STA 0+100",
      p_description: "Perapihan",
      p_volume: "0",
    });
    expect((await submit("ani", d3)).error).toBeNull();
    const results = await Promise.all([
      approve("tl", last.id),
      requestRevision("tl", last.id, "Lengkapi uraian"),
    ]);
    expect(results.map((r) => r.error?.code ?? "ok").sort()).toEqual([
      "40001",
      "ok",
    ]);
  });

  it("K1: pengirim atau pencatat yang mengesahkan sendiri wajib beralasan dan ditandai", async () => {
    await start(d4);
    const add = async (who: string) => {
      const { last } = await reportOf(d4);
      return as(who).rpc("save_contribution", {
        p_revision: last.id,
        p_id: randomUUID(),
        p_expected_version: 0,
        p_work_item: item,
        p_location: "STA 0+200",
        p_description: "Pembersihan",
        p_volume: "",
      });
    };
    // Pekerjaan dicatat Team Leader, dikirim PIC.
    expect((await add("tl")).error).toBeNull();
    expect((await submit("ani", d4)).error).toBeNull();
    const { id, last } = await reportOf(d4);
    expect((await approve("tl", last.id)).error?.message).toContain(
      "alasan pengesahan sendiri",
    );
    expect(
      (await approve("tl", last.id, "PIC sakit, tidak ada pengganti")).error,
    ).toBeNull();
    expect((await reportOf(d4)).last.self_approval_reason).toBe(
      "PIC sakit, tidak ada pengganti",
    );
    const audit = await as("tl")
      .from("audit_events")
      .select("reason, changes")
      .eq("operation", "report.approve")
      .eq("changes->>report_id", id)
      .single();
    expect(audit.data).toMatchObject({
      reason: "PIC sakit, tidak ada pengganti",
      changes: {
        self_approval: true,
        submitted_name: "Ani Inspector",
        actor_name: "Rina Team Leader",
      },
    });
  });

  it("versi berlaku harus milik laporan yang sama; klien tidak menulis langsung", async () => {
    const [a, b] = [await reportOf(d1), await reportOf(d2)];
    const cross = await admin
      .from("daily_reports")
      .update({ approved_revision_id: b.approved_revision_id })
      .eq("id", a.id);
    expect(cross.error?.code).toBe("23503");
    const direct = await as("tl")
      .from("daily_reports")
      .update({ approved_revision_id: null })
      .eq("id", a.id);
    expect(direct.error?.code).toBe("42501");
    for (const [fn, args] of [
      [
        "copy_daily_revision",
        { p_from: a.last.id, p_status: "draf", p_reason: "xxx" },
      ],
      ["begin_report_decision", { p_project: project }],
    ] as const)
      expect((await as("tl").rpc(fn as never, args as never)).error?.code).toBe(
        "42501",
      );
  });
});
