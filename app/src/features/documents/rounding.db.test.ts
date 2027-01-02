/**
 * K5.9 • Ketentuan pembulatan per versi kontrak dan penerbitan dokumen pada
 * Supabase lokal. Jalankan: npm run test:db.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { field, list, text } from "@/shared/json";
import type { Json } from "@/shared/supabase/database.types";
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
import { sampleHead } from "./fixtures";

const admin = serviceClient();
const { start, requiredDays } = testCalendar();
const HASH = "a".repeat(64);

describe("pembulatan nilai kontrak", () => {
  const tag = runTag();
  const mail = (who: string) => `${who}.${tag.toLowerCase()}@uji.simp.local`;
  const clients: Record<string, Db> = {};
  const userIds: string[] = [];
  let project = "";
  let first = "";
  let pipe = "";
  let week = "";
  const as = (who: string): Db => {
    const c = clients[who];
    if (!c) throw new Error(`klien ${who} belum siap`);
    return c;
  };
  const rule = (
    revision: number,
    patch: Partial<{
      id: string;
      version: string;
      method: string;
      unit: number;
      basis: string;
      reason: string;
    }> = {},
    who = "tl",
  ) =>
    as(who).rpc("save_contract_rounding", {
      p_id: patch.id ?? randomUUID(),
      p_version: patch.version ?? first,
      p_expected_revision: revision,
      p_method: patch.method ?? "turun",
      p_unit: patch.unit ?? 1000,
      p_basis: patch.basis ?? "Pasal 7 ayat 2 kontrak uji",
      p_reason: patch.reason ?? "",
    });
  const values = async (version = first) => {
    const { data, error } = await as("tl").rpc("get_contract_values", {
      p_project: project,
    });
    if (error) throw new Error(error.message);
    return list(data, "versions").find((v) => field(v, "id") === version);
  };
  const ruleId = async () => {
    const { data } = await as("tl").rpc("get_document_context", {
      p_project: project,
    });
    const v = list(data, "versions").find((x) => field(x, "id") === first);
    return text(field(field(v, "rounding"), "rule_id")) ?? undefined;
  };
  /** Terbitkan laporan minggu 1, yang memakai kontrak awal. */
  const publish = async (
    revision: number,
    rounding?: string,
    id = randomUUID(),
  ) => {
    for (const [ext, contentType] of [
      ["pdf", "application/pdf"],
      [
        "xlsx",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      ],
    ] as const)
      await admin.storage
        .from("dokumen-terbit")
        .upload(`${project}/${id}.${ext}`, Buffer.from(`uji ${id}`), {
          contentType,
        });
    return as("tl").rpc("publish_document", {
      p_id: id,
      p_project: project,
      p_kind: "mingguan",
      p_period: "1",
      p_source: week,
      p_expected_revision: revision,
      p_settings_revision: 1,
      p_template: "UJI",
      p_file_name: "UJI_mingguan_1",
      p_xlsx_sha256: HASH,
      p_pdf_sha256: HASH,
      p_reason: revision ? "Terbit ulang" : "",
      p_rounding: rounding,
    });
  };
  const history = async () => {
    const tables = await Promise.all([
      admin.from("contract_versions").select().eq("id", first),
      admin.from("item_versions").select().eq("contract_version_id", first),
      admin.from("measured_items").select().eq("project_id", project),
      admin.from("publications").select().eq("project_id", project),
    ]);
    return tables.map((t) => t.data);
  };

  beforeAll(async () => {
    const seeded = await seedActiveProject(admin, {
      code: `UJI-B-${tag}`,
      name: "Uji Pembulatan",
      start,
      mail,
      people: {
        tl: { name: "Tara Leader", role: "team_leader" },
        ani: { name: "Ani Inspector", role: "inspector", pic: true },
        oka: { name: "Oka Owner", role: "owner" },
      },
      // 1.000 × 50.000,35 + 11% = 55.500.388,50.
      items: [
        {
          code: "1",
          description: "Pemasangan pipa",
          unit: "m",
          volume: 1000,
          unit_price: 50_000.35,
        },
      ],
      officialValue: 55_500_000,
    });
    project = seeded.projectId;
    pipe = seeded.itemIds[0] ?? "";
    userIds.push(...Object.values(seeded.userIds));
    for (const who of ["tl", "ani", "oka"])
      clients[who] = await signedInClient(mail(who));
    const version = await admin
      .from("contract_versions")
      .select("id")
      .eq("project_id", project)
      .single();
    first = version.data?.id ?? "";
    for (const [i, date] of requiredDays(1).entries())
      await approveDay(as("tl"), project, date, i ? {} : { [pipe]: "10" });
    await sealWeek(as("tl"), project, 1, [{ id: pipe, daily: "10" }]);
    const sealed = await admin
      .from("measurement_periods")
      .select("active_approval_id")
      .eq("project_id", project)
      .eq("week_no", 1)
      .single();
    week = sealed.data?.active_approval_id ?? "";
    const saved = await as("tl").rpc("save_document_settings", {
      p_operation_id: randomUUID(),
      p_project: project,
      p_kind: "mingguan",
      p_expected_revision: 0,
      p_content: sampleHead().settings as unknown as Json,
    });
    if (saved.error) throw new Error(saved.error.message);
  }, 120_000);
  afterAll(async () => {
    if (project) await removeProjectFiles(admin, project);
    await cleanup(admin, [project].filter(Boolean), userIds);
  });

  it("membulatkan eksak, tepat di tengah ke atas", async () => {
    for (const [total, method, unit, expected] of [
      ["55500388.5", "turun", 1000, 55_500_000],
      ["55500388.5", "terdekat", 1000, 55_500_000],
      ["55500388.5", "terdekat", 100, 55_500_400],
      ["55500388.5", "naik", 1000, 55_501_000],
      ["55500388.5", "turun", 1, 55_500_388],
      ["55500388.5", "terdekat", 1, 55_500_389],
      ["1500", "terdekat", 1000, 2000],
      ["1499.99999999", "terdekat", 1000, 1000],
      ["999999.99999999999999", "turun", 1_000_000, 0],
      ["3000", "naik", 1000, 3000],
    ] as const) {
      const { data, error } = await admin.rpc("round_contract_total", {
        p_total: total as unknown as number,
        p_method: method,
        p_unit: unit,
      });
      expect(error).toBeNull();
      expect(data, `${total} ${method} ${unit}`).toBe(expected);
    }
  });

  it("selisih tanpa ketentuan menahan dokumen", async () => {
    expect(await values()).toMatchObject({
      difference: expect.stringMatching(/^-388\.50*$/),
      matches: false,
      applied: false,
      method: null,
    });
    expect((await publish(0)).error?.message).toContain(
      "Nilai kontrak tidak sama",
    );
  });

  it("hak, isian dan tabel dijaga", async () => {
    for (const who of ["ani", "oka"])
      expect((await rule(0, {}, who)).error?.code).toBe("42501");
    expect(
      (await as("oka").rpc("get_contract_values", { p_project: project })).error
        ?.code,
    ).toBe("42501");
    for (const patch of [
      { unit: 250 },
      { unit: 55_500_000 },
      { method: "bebas" },
      { basis: " " },
      { method: "" },
    ])
      expect((await rule(0, patch)).error?.code).toBe("22023");
    expect(
      (await as("tl").from("contract_rounding_rules").select("id")).error,
    ).not.toBeNull();
  });

  it("ketentuan yang hasilnya bukan nilai resmi tetap menahan", async () => {
    const id = randomUUID();
    expect((await rule(0, { id, method: "terdekat", unit: 100 })).data).toBe(1);
    // Kirim ulang tidak mencatat dua kali; revisi usang ditolak.
    expect((await rule(0, { id, method: "terdekat", unit: 100 })).data).toBe(1);
    expect((await rule(0)).error?.code).toBe("40001");
    expect(await values()).toMatchObject({
      applied: false,
      rounded: expect.stringMatching(/^55500400(\.0*)?$/),
    });
    expect((await publish(0, await ruleId())).error?.message).toContain(
      "Nilai kontrak tidak sama",
    );
  });

  it("ketentuan sah menerbitkan dokumen tanpa mengubah kontrak dan hasil ukur", async () => {
    const before = await history();
    expect((await rule(1)).error?.code).toBe("22023");
    expect((await rule(1, { reason: "Kelipatan salah baca" })).data).toBe(2);
    expect(await history()).toEqual(before);
    expect(await values()).toMatchObject({
      applied: true,
      work: expect.stringMatching(/^50000350(\.0*)?$/),
      tax: expect.stringMatching(/^5500038\.50*$/),
      total: expect.stringMatching(/^55500388\.50*$/),
      official: "55500000.00",
    });
    // Berkas harus dicetak dengan ketentuan yang masih berlaku.
    expect((await publish(0)).error?.code).toBe("40001");
    const used = await ruleId();
    expect((await publish(0, used)).data).toBe(1);
    const { data } = await admin
      .from("publications")
      .select("rounding_rule_id")
      .eq("project_id", project);
    expect(data).toEqual([{ rounding_rule_id: used }]);
  });

  it("ketentuan lama tidak dapat diubah; pencabutan menahan lagi dan arsip tetap", async () => {
    expect(
      (
        await admin
          .from("contract_rounding_rules")
          .update({ unit: 1 })
          .eq("project_id", project)
          .select()
      ).error,
    ).not.toBeNull();
    const before = await history();
    const revoke = { method: "", basis: "", reason: "Salah dokumen" };
    expect((await rule(2, revoke)).data).toBe(3);
    expect((await rule(3, revoke)).error?.code).toBe("22023");
    expect((await publish(1)).error?.message).toContain(
      "Nilai kontrak tidak sama",
    );
    expect(await history()).toEqual(before);
    expect(list(await values(), "history")).toHaveLength(3);
    expect((await rule(3, { reason: "Dasar sudah diperiksa" })).data).toBe(4);
  });

  it("versi kontrak baru tidak mewarisi ketentuan; versi lama tetap dapat terbit", async () => {
    const before = await history();
    const change = randomUUID();
    const saved = await as("tl").rpc("save_contract_change", {
      p_project: project,
      p_id: change,
      p_expected_version: 0,
      p_data: {
        kind: "addendum",
        number: "01/ADD/UJI",
        doc_date: start,
        effective_date: requiredDays(3)[0] ?? "",
        reason: "Tambahan volume uji",
        edits: { [pipe]: { add: "100" } },
        // 1.100 × 50.000,35 + 11% = 61.050.427,35.
        official_value: "61050000",
      },
    });
    expect(saved.error).toBeNull();
    const file = randomUUID();
    const path = `${project}/${change}/${file}.pdf`;
    await as("tl")
      .storage.from("dokumen-kontrak")
      .upload(path, new TextEncoder().encode("%PDF-1.4 uji"), {
        contentType: "application/pdf",
      });
    await as("tl").rpc("set_contract_change_file", {
      p_id: file,
      p_change: change,
      p_path: path,
      p_kind: "pengesahan",
      p_name: "dokumen.pdf",
    });
    const step = {
      p_change: change,
      p_expected_version: saved.data ?? 0,
    };
    expect(
      (
        await as("tl").rpc("record_contract_change", {
          ...step,
          p_operation_id: randomUUID(),
        })
      ).error,
    ).toBeNull();
    const done = await as("tl").rpc("activate_contract_change", {
      ...step,
      p_operation_id: randomUUID(),
    });
    expect(done.error).toBeNull();
    const second = done.data ?? "";

    expect(await values(second)).toMatchObject({
      rule_no: 0,
      method: null,
      applied: false,
      matches: false,
    });
    expect((await rule(0, { version: second })).data).toBe(1);
    expect(await values(second)).toMatchObject({ applied: true });
    // Versi awal, ukuran dan arsipnya tidak tersentuh; minggu 1 memakai ketentuannya sendiri.
    expect(await history()).toEqual(before);
    expect(await values()).toMatchObject({ applied: true, rule_no: 4 });
    expect((await publish(1, await ruleId())).data).toBe(2);
  }, 60_000);
});
