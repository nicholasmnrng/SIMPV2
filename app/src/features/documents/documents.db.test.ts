/**
 * T12 • Pengaturan dan penerbitan dokumen pada Supabase lokal (U09, PR-05, EX-01–EX-04).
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
import { field, list, number, text } from "@/shared/json";
import type { Json } from "@/shared/supabase/database.types";
import { sampleHead } from "./fixtures";
import type { DocumentKind } from "./settings";
import { scheduleSource } from "./source";

const admin = serviceClient();
const { start, requiredDays } = testCalendar();
const day = requiredDays(1)[0] ?? "";
const HASH = "a".repeat(64);
const item = {
  code: "1",
  description: "Pemasangan pipa",
  unit: "m",
  volume: 1000,
  unit_price: 50_000,
};

describe("dokumen resmi", () => {
  const tag = runTag();
  const mail = (who: string) => `${who}.${tag.toLowerCase()}@uji.simp.local`;
  const clients: Record<string, Db> = {};
  const userIds: string[] = [];
  let project = "";
  let mismatch = "";
  let measured = "";
  let work = "";
  const as = (who: string): Db => {
    const c = clients[who];
    if (!c) throw new Error(`klien ${who} belum siap`);
    return c;
  };
  const save = (
    who: string,
    kind: DocumentKind,
    revision: number,
    patch: Record<string, unknown> = {},
    target = project,
  ) =>
    as(who).rpc("save_document_settings", {
      p_operation_id: randomUUID(),
      p_project: target,
      p_kind: kind,
      p_expected_revision: revision,
      p_content: { ...sampleHead().settings, ...patch } as unknown as Json,
    });
  const upload = async (id: string, target = project) => {
    for (const [ext, contentType] of [
      ["pdf", "application/pdf"],
      [
        "xlsx",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      ],
    ] as const) {
      const { error } = await admin.storage
        .from("dokumen-terbit")
        .upload(`${target}/${id}.${ext}`, Buffer.from(`uji ${id}`), {
          contentType,
        });
      if (error) throw new Error(error.message);
    }
  };
  const context = async (who: string, target = project) => {
    const { data, error } = await as(who).rpc("get_document_context", {
      p_project: target,
    });
    if (error) throw new Error(error.message);
    return data;
  };
  /** Sumber Time Schedule dari data resmi saat ini, seperti yang dibaca aplikasi. */
  const schedule = async (target = project, who = "tl") => {
    const { data } = await as(who).rpc("get_official_overview", {
      p_project: target,
    });
    return scheduleSource(
      text(field(list(data, "versions").at(-1), "id")) ?? "",
      list(data, "weeks").map((w) => ({
        week: number(field(w, "week")) ?? 0,
        versionNo: number(field(w, "version_no")) ?? 0,
      })),
    );
  };
  const publish = (
    who: string,
    input: {
      id: string;
      kind: DocumentKind;
      period: string;
      source: string;
      revision?: number;
      settings?: number;
      reason?: string;
    },
    target = project,
  ) =>
    as(who).rpc("publish_document", {
      p_id: input.id,
      p_project: target,
      p_kind: input.kind,
      p_period: input.period,
      p_source: input.source,
      p_expected_revision: input.revision ?? 0,
      p_settings_revision: input.settings ?? 1,
      p_template: "UJI",
      p_file_name: `UJI_${input.kind}_${input.period}`,
      p_xlsx_sha256: HASH,
      p_pdf_sha256: HASH,
      p_reason: input.reason ?? "",
    });

  beforeAll(async () => {
    const seeded = await seedActiveProject(admin, {
      code: `UJI-D-${tag}`,
      name: "Uji Dokumen",
      start,
      mail,
      people: {
        tl: { name: "Tara Leader", role: "team_leader" },
        ani: { name: "Ani Inspector", role: "inspector", pic: true },
        oka: { name: "Oka Owner", role: "owner" },
        luar: { name: "Luar Proyek" },
      },
      items: [item],
      officialValue: 55_500_000,
    });
    project = seeded.projectId;
    work = seeded.itemIds[0] ?? "";
    userIds.push(...Object.values(seeded.userIds));
    // Nilai kontrak bawaan tidak sama dengan RAB dan pajak (EX-02).
    const other = await seedActiveProject(admin, {
      code: `UJI-S-${tag}`,
      name: "Uji Selisih",
      start,
      mail: (who) => mail(`s${who}`),
      people: {
        tl: { name: "Tara Kedua", role: "team_leader" },
        pic: { name: "Pia Inspector", role: "inspector", pic: true },
      },
      items: [item],
    });
    mismatch = other.projectId;
    userIds.push(...Object.values(other.userIds));
    for (const who of ["tl", "ani", "oka", "luar"])
      clients[who] = await signedInClient(mail(who));
    clients.stl = await signedInClient(mail("stl"));
    await approveDay(as("tl"), project, day, { [work]: "10" });
  });
  afterAll(async () => {
    const projects = [project, mismatch, measured].filter(Boolean);
    for (const p of projects) await removeProjectFiles(admin, p);
    await cleanup(admin, projects, userIds);
  });

  it("pengaturan hanya disimpan Team Leader atau Admin dan menolak versi usang", async () => {
    expect((await save("ani", "harian", 0)).error?.code).toBe("42501");
    expect((await save("oka", "harian", 0)).error?.code).toBe("42501");
    expect((await save("tl", "harian", 0)).data).toBe(1);
    expect((await save("tl", "harian", 0)).error?.code).toBe("40001");
    expect(
      (
        await save("tl", "harian", 1, {
          agencyLogo: `${project}/tidak-ada.png`,
        })
      ).error?.code,
    ).toBe("22023");
    expect(
      (
        await save("tl", "harian", 1, {
          signatories: Array.from({ length: 7 }, () => ({ name: "A" })),
        })
      ).error?.code,
    ).toBe("22023");
  });

  it("tabel dan bucket tidak dapat ditulis langsung", async () => {
    for (const who of ["tl", "oka"]) {
      expect(
        (await as(who).from("publications").select("id")).error,
      ).not.toBeNull();
      expect(
        (await as(who).from("document_settings").select("kind")).error,
      ).not.toBeNull();
    }
    const id = randomUUID();
    for (const bucket of ["dokumen-terbit", "dokumen-logo"])
      expect(
        (
          await as("tl")
            .storage.from(bucket)
            .upload(`${project}/${id}.pdf`, Buffer.from("x"), {
              contentType: "application/pdf",
            })
        ).error,
      ).not.toBeNull();
  });

  it("Owner tidak menerima pengaturan, selisih maupun draf", async () => {
    const own = await context("oka");
    expect(field(own, "internal")).toBe(false);
    expect(field(own, "settings")).toBeNull();
    expect(field(list(own, "versions")[0], "difference")).toBeNull();
    expect(
      (await as("luar").rpc("get_document_context", { p_project: project }))
        .error,
    ).not.toBeNull();
  });

  it("laporan harian terbit sekali, revisi beralasan dan arsip tetap", async () => {
    const found = await as("tl")
      .from("daily_reports")
      .select("approved_revision_id")
      .eq("project_id", project)
      .eq("report_date", day)
      .single();
    const source = found.data?.approved_revision_id ?? "";
    const base = { kind: "harian", period: day, source } as const;
    const first = randomUUID();
    // Berkas belum ada.
    expect((await publish("tl", { ...base, id: first })).error?.code).toBe(
      "22023",
    );
    await upload(first);
    for (const who of ["ani", "oka"])
      expect((await publish(who, { ...base, id: first })).error).not.toBeNull();
    // Sumber, periode dan pengaturan harus yang berlaku.
    for (const patch of [
      { source: randomUUID() },
      { period: requiredDays(1)[1] ?? "" },
      { settings: 9 },
    ])
      expect(
        (await publish("tl", { ...base, id: first, ...patch })).error,
      ).not.toBeNull();
    expect((await publish("tl", { ...base, id: first })).data).toBe(1);
    // Percobaan ulang tidak menambah revisi.
    expect((await publish("tl", { ...base, id: first })).data).toBe(1);

    const second = randomUUID();
    await upload(second);
    expect((await publish("tl", { ...base, id: second })).error?.code).toBe(
      "40001",
    );
    expect(
      (await publish("tl", { ...base, id: second, revision: 1 })).error,
    ).not.toBeNull();
    expect((await save("tl", "harian", 1, { city: "Kota Baru" })).data).toBe(2);
    expect(
      (
        await publish("tl", {
          ...base,
          id: second,
          revision: 1,
          settings: 2,
          reason: "Kota tanda tangan",
        })
      ).data,
    ).toBe(2);

    const { data: kept } = await admin
      .from("publications")
      .select("revision_no, settings")
      .eq("project_id", project)
      .order("revision_no");
    expect(kept?.map((k) => field(k.settings, "city"))).toEqual([
      "Kota Contoh",
      "Kota Baru",
    ]);
    // Terbitan tidak dapat diubah, juga oleh peran layanan.
    expect(
      (
        await admin
          .from("publications")
          .update({ file_name: "ubah" })
          .eq("id", first)
          .select()
      ).error,
    ).not.toBeNull();

    // Owner membuka berkas terbit tanpa alasan; orang luar tidak.
    const own = list(await context("oka"), "publications");
    expect(own).toHaveLength(2);
    expect(own.map((p) => field(p, "reason"))).toEqual([null, null]);
    const path = `${project}/${first}.pdf`;
    const bucket = (who: string) => as(who).storage.from("dokumen-terbit");
    expect((await bucket("oka").download(path)).error).toBeNull();
    expect((await bucket("luar").download(path)).error).not.toBeNull();
    // Logo dan pengaturan bukan berkas terbitan.
    const logo = `${project}/${randomUUID()}.png`;
    await admin.storage
      .from("dokumen-logo")
      .upload(logo, Buffer.from("uji"), { contentType: "image/png" });
    expect(
      (await as("oka").storage.from("dokumen-logo").download(logo)).error,
    ).not.toBeNull();
    // Berkas yang diunggah tetapi tidak jadi terbit tidak terbaca.
    const orphan = randomUUID();
    await upload(orphan);
    expect(
      (await bucket("tl").download(`${project}/${orphan}.pdf`)).error,
    ).not.toBeNull();
    // Pengguna, termasuk Team Leader, tidak dapat menimpa atau menghapusnya.
    const before = await (await bucket("tl").download(path)).data?.text();
    await bucket("tl").update(path, Buffer.from("palsu"), {
      contentType: "application/pdf",
    });
    await bucket("tl").remove([path]);
    expect(await (await bucket("tl").download(path)).data?.text()).toBe(before);
  });

  it("nilai kontrak yang berbeda menahan Time Schedule", async () => {
    expect((await save("tl", "jadwal", 0)).data).toBe(1);
    const ok = randomUUID();
    await upload(ok);
    expect(
      (
        await publish("tl", {
          id: ok,
          kind: "jadwal",
          period: "0",
          source: await schedule(),
        })
      ).data,
    ).toBe(1);

    clients.tlUtama = as("tl");
    clients.tl = as("stl");
    try {
      expect((await save("tl", "jadwal", 0, {}, mismatch)).data).toBe(1);
      const held = randomUUID();
      await upload(held, mismatch);
      const res = await publish(
        "tl",
        {
          id: held,
          kind: "jadwal",
          period: "0",
          source: await schedule(mismatch),
        },
        mismatch,
      );
      expect(res.error?.message).toContain("Nilai kontrak tidak sama");
    } finally {
      clients.tl = as("tlUtama");
    }
  });

  it("Time Schedule dari hasil ukur sebelum koreksi ditolak, arsipnya tetap", async () => {
    const seeded = await seedActiveProject(admin, {
      code: `UJI-U-${tag}`,
      name: "Uji Koreksi Ukur",
      start,
      mail: (who) => mail(`u${who}`),
      people: {
        tl: { name: "Tara Ketiga", role: "team_leader" },
        pic: { name: "Pia Ketiga", role: "inspector", pic: true },
      },
      items: [item],
      officialValue: 55_500_000,
    });
    measured = seeded.projectId;
    userIds.push(...Object.values(seeded.userIds));
    const tl = await signedInClient(mail("utl"));
    clients.utl = tl;
    const id = seeded.itemIds[0] ?? "";
    for (const [i, date] of requiredDays(1).entries())
      await approveDay(tl, measured, date, i ? {} : { [id]: "10" });
    await sealWeek(tl, measured, 1, [{ id, daily: "10" }]);
    expect((await save("utl", "jadwal", 0, {}, measured)).data).toBe(1);

    const base = { kind: "jadwal", period: "1" } as const;
    const old = await schedule(measured, "utl");
    const first = randomUUID();
    await upload(first, measured);
    expect(
      (await publish("utl", { ...base, id: first, source: old }, measured))
        .data,
    ).toBe(1);
    const stored = async () => ({
      row: (await admin.from("publications").select().eq("id", first).single())
        .data,
      file: await (
        await tl.storage
          .from("dokumen-terbit")
          .download(`${measured}/${first}.pdf`)
      ).data?.text(),
    });
    const archived = await stored();

    // Versi kontrak dan jumlah minggu sama; hanya hasil ukurnya yang berubah.
    await sealWeek(
      tl,
      measured,
      1,
      [{ id, daily: "10", measured: "8", reason: "Ukur ulang" }],
      "Koreksi hasil ukur",
    );
    const fresh = await schedule(measured, "utl");
    expect(fresh).not.toBe(old);
    const second = randomUUID();
    await upload(second, measured);
    const next = {
      ...base,
      id: second,
      revision: 1,
      reason: "Koreksi hasil ukur",
    };
    expect(
      (await publish("utl", { ...next, source: old }, measured)).error?.code,
    ).toBe("40001");
    expect(
      (await publish("utl", { ...next, source: fresh }, measured)).data,
    ).toBe(2);
    expect(await stored()).toEqual(archived);
  });

  it("lampiran hanya memuat laporan disetujui, paling lama 31 hari", async () => {
    const range = (from: string, to: string, who = "oka") =>
      as(who).rpc("get_approved_reports", {
        p_project: project,
        p_from: from,
        p_to: to,
      });
    const { data } = await range(day, day);
    expect(Array.isArray(data) ? data : []).toHaveLength(1);
    expect((await range("2026-01-01", "2026-02-01")).error).not.toBeNull();
    expect((await range(day, day, "luar")).error).not.toBeNull();

    // Laporan baru dan revisi yang belum disetujui tidak ikut, juga lewat RPC.
    const next = requiredDays(1)[1] ?? "";
    const opened = await as("tl").rpc("open_daily_report", {
      p_project: project,
      p_date: next,
    });
    expect(opened.error).toBeNull();
    const old = await as("tl")
      .from("daily_reports")
      .select("id, approved_revision_id")
      .eq("project_id", project)
      .eq("report_date", day)
      .single();
    const revised = await as("tl").rpc("open_daily_revision", {
      p_report: old.data?.id ?? "",
      p_reason: "Koreksi uji",
      p_operation_id: randomUUID(),
    });
    expect(revised.error).toBeNull();
    const after = await range(day, next);
    expect(after.error).toBeNull();
    expect(after.data).toEqual(data);
  });

  it("proyek arsip: dokumen terbaca, penerbitan dan pengaturan ditolak", async () => {
    const { error } = await admin
      .from("projects")
      .update({ status: "arsip" })
      .eq("id", project);
    expect(error).toBeNull();
    expect((await save("tl", "harian", 2)).error).not.toBeNull();
    const id = randomUUID();
    await upload(id);
    expect(
      (
        await publish("tl", {
          id,
          kind: "jadwal",
          period: "0",
          source: await schedule(),
          revision: 1,
          reason: "Uji arsip",
        })
      ).error,
    ).not.toBeNull();
    expect(list(await context("oka"), "publications")).toHaveLength(3);
  });
});
