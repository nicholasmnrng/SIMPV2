/**
 * T04 • Kontrak, identitas PR-01 dan RAB pada Supabase lokal
 * (PRD 04 PR-01/PR-02, IM-01/IM-02, U01; DATABASE.md: transaksi, revisi, ID operasi).
 * Payload dibuat lewat jalur yang sama dengan Server Action: berkas sintetis →
 * analyzeWorkbook → assignStableIds → parseRabRows → save_rab.
 * Jalankan: npm run test:db (reset database lalu tes).
 */
import { createHash, randomUUID } from "node:crypto";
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
import { readXlsx } from "@/shared/xlsx/read-xlsx";
import { assignStableIds, type DbRabRow, parseRabRows } from "./contract-input";
import { officeWorkbook, SAMPLE_ROWS, withRow } from "./import/fixtures";
import { analyzeWorkbook } from "./import/office-format";
import type { RabRow } from "./types";

const admin = serviceClient();

function payloadFrom(buf: Buffer, current: readonly RabRow[] = []): DbRabRow[] {
  const sha256 = createHash("sha256").update(buf).digest("hex");
  const a = analyzeWorkbook(readXlsx(buf), { fileName: "rab.xlsx", sha256 });
  if (!a.rab || a.errorCount)
    throw new Error(`fixture tidak valid: ${a.issues[0]?.problem}`);
  const parsed = parseRabRows(assignStableIds(a.rab.rows, current));
  if (!parsed.ok) throw new Error(parsed.message);
  return parsed.rows;
}

describe("kontrak dan RAB: transaksi utuh, revisi dan hak", () => {
  const tag = runTag();
  const mail = (who: string) => `${who}.${tag.toLowerCase()}@uji.simp.local`;
  const ids: Record<string, string> = {};
  const projects = { a: "", b: "" };
  const clients: Record<string, Db> = {};
  const people = [
    ["admin", "Admin Uji RAB"],
    ["tl", "Rina Team Leader"],
    ["ani", "Ani Inspector"],
    ["engineer", "Eko Engineer"],
    ["owner", "Oka Owner"],
    ["tlb", "Team Leader Proyek B"],
  ] as const;
  const start = wibDate(-30);

  beforeAll(async () => {
    for (const [key, name] of people)
      ids[key] = await createUser(admin, mail(key), name);
    const { error } = await admin
      .from("profiles")
      .update({ is_admin: true })
      .eq("id", id("admin"));
    if (error) throw new Error(error.message);
    projects.a = await createProject(admin, `RAB-A-${tag}`, "Proyek RAB A");
    projects.b = await createProject(admin, `RAB-B-${tag}`, "Proyek RAB B");
    const member = (
      project: string,
      who: string,
      role: "team_leader" | "inspector" | "engineer" | "owner",
      is_pic = false,
    ) =>
      addMember(admin, {
        project_id: project,
        user_id: id(who),
        role,
        is_pic,
        active_from: start,
      });
    await member(projects.a, "tl", "team_leader");
    await member(projects.a, "ani", "inspector", true);
    await member(projects.a, "engineer", "engineer");
    await member(projects.a, "owner", "owner");
    await member(projects.b, "tlb", "team_leader");
    for (const [key] of people) clients[key] = await signedInClient(mail(key));
  });

  afterAll(async () => {
    await cleanup(admin, [projects.a, projects.b], Object.values(ids));
  });

  function id(key: string): string {
    const v = ids[key];
    if (!v) throw new Error(`akun ${key} belum dibuat`);
    return v;
  }
  const client = (key: string): Db => {
    const c = clients[key];
    if (!c) throw new Error(`klien ${key} belum siap`);
    return c;
  };
  const version = async (project: string) => {
    const { data, error } = await admin
      .from("contract_versions")
      .select(
        "id, version_no, status, rab_revision, tax_rate::text, official_value::text, start_date, end_date",
      )
      .eq("project_id", project)
      .single();
    if (error) throw new Error(error.message);
    return data;
  };
  const items = async (project: string) => {
    const { data, error } = await admin
      .from("item_versions")
      .select(
        "work_item_id, parent_item_id, kind, code, unit, volume::text, unit_price::text, position",
      )
      .eq("project_id", project)
      .order("position");
    if (error) throw new Error(error.message);
    return data;
  };
  const workItemCount = async (project: string) => {
    const { count, error } = await admin
      .from("work_items")
      .select("id", { count: "exact", head: true })
      .eq("project_id", project);
    if (error) throw new Error(error.message);
    return count;
  };
  const saveRab = (
    who: string,
    project: string,
    revision: number,
    rows: unknown,
    opId = randomUUID(),
    source?: Record<string, string>,
  ) =>
    client(who).rpc("save_rab", {
      p_project: project,
      p_expected_revision: revision,
      p_operation_id: opId,
      p_rows: JSON.parse(JSON.stringify(rows)),
      ...(source ? { p_source: source } : {}),
    });
  const currentRows = async (project: string): Promise<RabRow[]> =>
    (await items(project)).map((r) => ({
      id: r.work_item_id,
      parentId: r.parent_item_id,
      kind: r.kind,
      code: r.code,
      description: "-",
      unit: r.unit ?? "",
      volume: r.volume ?? "",
      unitPrice: r.unit_price ?? "",
    }));

  it("proyek baru langsung memiliki kontrak dan versi awal draf yang kosong", async () => {
    const v = await version(projects.a);
    expect(v).toMatchObject({
      version_no: 1,
      status: "draf",
      rab_revision: 0,
      tax_rate: null,
      official_value: null,
    });
    expect(await items(projects.a)).toEqual([]);
  });

  it("hak baca: tim internal membaca, Owner dan proyek lain tidak", async () => {
    for (const who of ["tl", "ani", "engineer", "admin"]) {
      const { data, error } = await client(who)
        .from("contracts")
        .select("id")
        .eq("project_id", projects.a);
      expect(error).toBeNull();
      expect(data).toHaveLength(1);
    }
    for (const who of ["owner", "tlb"]) {
      const { data } = await client(who)
        .from("contract_versions")
        .select("id")
        .eq("project_id", projects.a);
      expect(data).toEqual([]);
    }
  });

  it("PR-01: identitas disimpan bertahap; revisi usang dan hak ditolak", async () => {
    const opId = randomUUID();
    const save = (
      who: string,
      revision: number,
      identity: Record<string, string>,
      op = randomUUID(),
    ) =>
      client(who).rpc("save_contract_identity", {
        p_project: projects.a,
        p_expected_revision: revision,
        p_operation_id: op,
        p_identity: identity,
      });
    const first = await save(
      "tl",
      0,
      {
        location: "Kabupaten Contoh",
        start_date: "2026-07-16",
        end_date: "2026-12-12",
        tax_rate: "11",
        official_value: "468360870.31",
      },
      opId,
    );
    expect(first.error).toBeNull();
    expect(first.data).toBe(1);
    // ID operasi sama: hasil sama, tidak menaikkan revisi lagi.
    expect((await save("tl", 0, { location: "Lain" }, opId)).data).toBe(1);
    const v = await version(projects.a);
    expect(v).toMatchObject({
      tax_rate: "11.0000",
      official_value: "468360870.31",
      start_date: "2026-07-16",
      end_date: "2026-12-12",
    });

    expect((await save("tl", 0, { location: "Usang" })).error?.code).toBe(
      "40001",
    );
    expect((await save("engineer", 1, { location: "X" })).error?.code).toBe(
      "42501",
    );
    expect((await save("tlb", 1, { location: "X" })).error?.code).toBe("42501");
    expect(
      (
        await save("tl", 1, {
          start_date: "2026-07-16",
          end_date: "2026-07-01",
        })
      ).error?.code,
    ).toBe("23514");
    expect((await save("tl", 1, { tax_rate: "120" })).error?.code).toBe(
      "23514",
    );
    const { data: contract } = await admin
      .from("contracts")
      .select("location, revision")
      .eq("project_id", projects.a)
      .single();
    expect(contract).toEqual({ location: "Kabupaten Contoh", revision: 1 });
  });

  it("U01: impor berkas valid tersimpan utuh dengan angka presisi penuh dan audit", async () => {
    const buf = officeWorkbook();
    const sha = createHash("sha256").update(buf).digest("hex");
    const { data, error } = await saveRab(
      "tl",
      projects.a,
      0,
      payloadFrom(buf),
      randomUUID(),
      { file_name: "rab.xlsx", file_sha256: sha, sheet: "M1" },
    );
    expect(error).toBeNull();
    expect(data).toBe(1);
    const rows = await items(projects.a);
    expect(rows).toHaveLength(SAMPLE_ROWS.length);
    expect(rows.filter((r) => r.kind === "item")).toHaveLength(8);
    expect(rows[5]).toMatchObject({
      code: "1",
      unit: "M3",
      volume: "1250.500000",
      unit_price: "82504.02",
    });
    // Hierarki: II.A.1 di bawah A, A di bawah II.
    expect(rows[5]?.parent_item_id).toBe(rows[4]?.work_item_id);
    expect(rows[4]?.parent_item_id).toBe(rows[3]?.work_item_id);
    expect(rows[0]).toMatchObject({
      kind: "kelompok",
      unit: null,
      volume: null,
      unit_price: null,
    });
    const { data: audit } = await admin
      .from("audit_events")
      .select("operation, changes")
      .eq("project_id", projects.a)
      .eq("operation", "rab.import");
    expect(audit?.[0]?.changes).toMatchObject({
      revision: 1,
      items: 8,
      groups: 5,
      file_sha256: sha,
      sheet: "M1",
    });
  });

  it("IM-02: satu kesalahan membatalkan seluruh simpan, RAB lama tetap utuh", async () => {
    const before = await items(projects.a);
    const good = payloadFrom(officeWorkbook(), await currentRows(projects.a));
    const variants: [string, DbRabRow[]][] = [
      ["kode ganda", good.map((r, i) => (i === 7 ? { ...r, code: "2" } : r))],
      [
        "satuan kosong",
        good.map((r, i) => (i === 12 ? { ...r, unit: "" } : r)),
      ],
      [
        "volume negatif",
        good.map((r, i) => (i === 12 ? { ...r, volume: "-4" } : r)),
      ],
      [
        "induk hilang",
        good.map((r, i) => (i === 12 ? { ...r, parentId: "tidak-ada" } : r)),
      ],
      [
        "harga 3 desimal",
        good.map((r, i) => (i === 12 ? { ...r, unitPrice: "10.555" } : r)),
      ],
    ];
    for (const [label, rows] of variants) {
      const { error } = await saveRab("tl", projects.a, 1, rows);
      expect(error?.code, label).toBe("22023");
    }
    const dup = await saveRab("tl", projects.a, 1, variants[0]?.[1]);
    expect(dup.error?.message).toContain("Kode ganda II.A.2");
    expect(await items(projects.a)).toEqual(before);
    expect((await version(projects.a)).rab_revision).toBe(1);
  });

  it("unggah ulang berkas sama tidak menggandakan item; identitas pekerjaan stabil", async () => {
    const before = await items(projects.a);
    const count = await workItemCount(projects.a);
    const buf = officeWorkbook();
    const { data, error } = await saveRab(
      "tl",
      projects.a,
      1,
      payloadFrom(buf, await currentRows(projects.a)),
      randomUUID(),
      { file_name: "rab.xlsx", file_sha256: "0".repeat(64), sheet: "M1" },
    );
    expect(error).toBeNull();
    expect(data).toBe(2);
    expect(await workItemCount(projects.a)).toBe(count);
    expect(await items(projects.a)).toEqual(before);
  });

  it("simpan dari editor: ID operasi ulang tidak menggandakan, revisi usang ditolak", async () => {
    const current = await currentRows(projects.a);
    const edited = payloadFrom(
      officeWorkbook({ rows: withRow(12, { volume: 2 }) }),
      current,
    );
    const opId = randomUUID();
    const first = await saveRab("tl", projects.a, 2, edited, opId);
    expect(first.error).toBeNull();
    expect(first.data).toBe(3);
    // Klik ulang / kirim ulang: hasil sama tanpa menulis lagi.
    const again = await saveRab("tl", projects.a, 2, edited, opId);
    expect(again.data).toBe(3);
    expect((await version(projects.a)).rab_revision).toBe(3);
    expect((await items(projects.a))[12]?.volume).toBe("2.000000");
    // Tab lain masih memegang revisi 2.
    const stale = await saveRab("admin", projects.a, 2, edited);
    expect(stale.error?.code).toBe("40001");
    // Pekerjaan baru tanpa UUID mendapat identitas baru; yang dihapus dibuang.
    const withNew = [
      ...edited.slice(0, 12),
      { ...edited[12], id: "baru-1", code: "2" },
    ].filter(Boolean);
    const res = await saveRab("admin", projects.a, 3, withNew as DbRabRow[]);
    expect(res.error).toBeNull();
    expect(await workItemCount(projects.a)).toBe(13);
  });

  it("hak tulis: Engineer, Owner, TL proyek lain dan penulisan langsung ditolak", async () => {
    const rows = payloadFrom(officeWorkbook());
    for (const who of ["engineer", "owner", "ani", "tlb"])
      expect((await saveRab(who, projects.a, 4, rows)).error?.code, who).toBe(
        "42501",
      );
    const direct = await client("tl")
      .from("item_versions")
      .delete()
      .eq("project_id", projects.a)
      .select("work_item_id");
    expect(direct.error?.code).toBe("42501");
    const anon = await client("tl")
      .from("work_items")
      .insert({ project_id: projects.a });
    expect(anon.error?.code).toBe("42501");
  });

  it("proyek aktif mengunci RAB; arsip menolak juga peran layanan; hapus proyek tetap bersih", async () => {
    // Syarat kontrak dan jadwal PR-06 (T05) dilengkapi; yang diuji kuncinya.
    await prepareActivation(admin, projects.a);
    const op = randomUUID();
    const active = await client("admin").rpc("set_project_status", {
      p_project: projects.a,
      p_status: "aktif",
      p_reason: "",
      p_operation_id: op,
    });
    expect(active.error).toBeNull();
    const locked = await saveRab(
      "tl",
      projects.a,
      4,
      payloadFrom(officeWorkbook()),
    );
    expect(locked.error?.code).toBe("55000");
    expect(locked.error?.message).toContain("CCO atau addendum");

    const archive = await client("admin").rpc("set_project_status", {
      p_project: projects.a,
      p_status: "arsip",
      p_reason: "Uji arsip RAB",
      p_operation_id: randomUUID(),
    });
    expect(archive.error).toBeNull();
    const svc = await admin
      .from("contracts")
      .update({ location: "Ubah" })
      .eq("project_id", projects.a);
    expect(svc.error?.code).toBe("55000");
    const del = await admin
      .from("item_versions")
      .delete()
      .eq("project_id", projects.a);
    expect(del.error?.code).toBe("55000");
    expect(await items(projects.a)).toHaveLength(13);

    // Proyek terarsip tetap dapat dihapus peran layanan (cascade ke kontrak dan RAB).
    const tmp = await createProject(admin, `RAB-C-${tag}`, "Proyek RAB C");
    expect(
      (await admin.from("projects").update({ status: "arsip" }).eq("id", tmp))
        .error,
    ).toBeNull();
    const gone = await admin.from("projects").delete().eq("id", tmp);
    expect(gone.error).toBeNull();
    const { count } = await admin
      .from("contracts")
      .select("id", { count: "exact", head: true })
      .eq("project_id", tmp);
    expect(count).toBe(0);
  });
});
