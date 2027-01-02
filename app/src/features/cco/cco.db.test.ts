/**
 * T09 • CCO, addendum dan revisi jadwal pada Supabase lokal (U08, CC-01–CC-08,
 * K4 usulan). Jalankan: npm run test:db.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Json } from "@/shared/supabase/database.types";
import {
  addMember,
  approveDay,
  attachEvidence,
  cleanup,
  createProject,
  createUser,
  type Db,
  prepareActivation,
  removeProjectFiles,
  runTag,
  SELF_REASON,
  serviceClient,
  signedInClient,
  wibDate,
} from "@/shared/supabase/test-support";

const admin = serviceClient();
const addDays = (iso: string, n: number) =>
  new Date(Date.parse(iso) + n * 86_400_000).toISOString().slice(0, 10);
const today = wibDate();
const monday = addDays(today, -((new Date(today).getUTCDay() + 6) % 7));
/** Minggu 1 mulai Rabu; batas bulan kontrak 1/2 ada di minggu 5. */
const START = addDays(monday, -33);
const END = addDays(START, 119);
const weekDay = (week: number, day: number) =>
  addDays(monday, -35 + 7 * (week - 1) + day);
const days = (week: number) =>
  [0, 1, 2, 3, 4, 5].map((d) => weekDay(week, d)).filter((d) => d >= START);
/** Rabu minggu 3: peralihan di tengah minggu. */
const SWITCH = weekDay(3, 2);
const PDF = new TextEncoder().encode("%PDF-1.4 uji");

describe("CCO dan addendum", () => {
  const tag = runTag();
  const mail = (who: string) => `${who}.${tag.toLowerCase()}@uji.simp.local`;
  const ids: Record<string, string> = {};
  const clients: Record<string, Db> = {};
  let project = "";
  let base = "";
  let group = "";
  let pipe = "";
  let lid = "";
  const extra = randomUUID();
  const change = randomUUID();

  const as = (who: string): Db => {
    const c = clients[who];
    if (!c) throw new Error(`klien ${who} belum siap`);
    return c;
  };
  const doc = (patch: Record<string, Json> = {}): Record<string, Json> => ({
    kind: "addendum",
    number: "01/ADD/2027",
    doc_date: START,
    effective_date: SWITCH,
    reason: "Perpanjangan jalur sesuai pengukuran ulang",
    ...patch,
  });
  const save = (id: string, version: number, data: Json, who = "tl") =>
    as(who).rpc("save_contract_change", {
      p_project: project,
      p_id: id,
      p_expected_version: version,
      p_data: data,
    });
  const attach = async (id: string, kind = "pengesahan", who = "tl") => {
    const file = randomUUID();
    const path = `${project}/${id}/${file}.pdf`;
    const up = await as(who)
      .storage.from("dokumen-kontrak")
      .upload(path, PDF, { contentType: "application/pdf" });
    if (up.error) return up.error;
    const { error } = await as(who).rpc("set_contract_change_file", {
      p_id: file,
      p_change: id,
      p_path: path,
      p_kind: kind,
      p_name: "dokumen.pdf",
    });
    return error;
  };
  const record = (id: string, version: number, op = randomUUID()) =>
    as("tl").rpc("record_contract_change", {
      p_change: id,
      p_expected_version: version,
      p_operation_id: op,
    });
  const activate = (
    id: string,
    version: number,
    op = randomUUID(),
    who = "tl",
  ) =>
    as(who).rpc("activate_contract_change", {
      p_change: id,
      p_expected_version: version,
      p_operation_id: op,
    });
  /** Dokumen lengkap yang sudah dicatat; mengembalikan versi drafnya. */
  const recorded = async (id: string, data: Json) => {
    const saved = await save(id, 0, data);
    if (saved.error) throw new Error(saved.error.message);
    expect(await attach(id)).toBeNull();
    const done = await record(id, saved.data);
    if (done.error) throw new Error(done.error.message);
    return saved.data;
  };
  const measure = async (
    week: number,
    version: number,
    volume: string,
    parts: { version: string; volume: string }[] = [],
    item = pipe,
    daily = volume,
  ) => {
    const { data, error } = await as("tl")
      .rpc("save_measurement", {
        p_project: project,
        p_week: week,
        p_expected_version: version,
        p_revision_reason: "",
        p_items: [
          {
            work_item_id: item,
            daily,
            measured: volume,
            reason: daily === volume ? "" : "Pengukuran bersama",
            allocations: [],
            parts,
          },
        ],
      })
      .single();
    if (error) throw new Error(error.message);
    if (daily !== volume)
      await attachEvidence(as("tl"), project, data.approval_id);
    const done = await as("tl").rpc("approve_measurement", {
      p_approval: data.approval_id,
      p_expected_version: data.draft_version,
      p_operation_id: randomUUID(),
      p_self_reason: SELF_REASON,
    });
    return { ...data, error: done.error };
  };
  const rowsOf = async (version: string) => {
    const { data } = await as("eko")
      .from("item_versions")
      .select("work_item_id, code, volume, unit_price, position")
      .eq("contract_version_id", version)
      .order("position");
    return data ?? [];
  };

  beforeAll(async () => {
    for (const [key, name] of [
      ["adm", "Admin Addendum"],
      ["tl", "Rina Team Leader"],
      ["ani", "Ani Inspector"],
      ["eko", "Eko Engineer"],
      ["oka", "Oka Owner"],
    ] as const)
      ids[key] = await createUser(admin, mail(key), name);
    await admin.from("profiles").update({ is_admin: true }).eq("id", ids.adm!);
    project = await createProject(admin, `CCO-${tag}`, "Pipa Addendum Uji");
    for (const [who, role, pic] of [
      ["tl", "team_leader", false],
      ["ani", "inspector", true],
      ["eko", "engineer", false],
      ["oka", "owner", false],
    ] as const)
      await addMember(admin, {
        project_id: project,
        user_id: ids[who]!,
        role,
        is_pic: pic,
        active_from: START,
      });
    const version = await admin
      .from("contract_versions")
      .update({ start_date: START, end_date: END })
      .eq("project_id", project)
      .select("id")
      .single();
    base = version.data!.id;
    const works = await admin
      .from("work_items")
      .insert([1, 2, 3].map(() => ({ project_id: project })))
      .select("id");
    [group = "", pipe = "", lid = ""] = works.data!.map((w) => w.id);
    const row = {
      contract_version_id: base,
      project_id: project,
      kind: "item" as const,
      parent_item_id: group,
    };
    const items = await admin.from("item_versions").insert([
      {
        ...row,
        work_item_id: group,
        parent_item_id: null,
        kind: "kelompok" as const,
        position: 0,
        code: "A",
        description: "Pekerjaan pipa",
        unit: null,
        volume: null,
        unit_price: null,
      },
      {
        ...row,
        work_item_id: pipe,
        position: 1,
        code: "1",
        description: "Pemasangan pipa",
        unit: "m",
        volume: 1000,
        unit_price: 50_000,
      },
      {
        ...row,
        work_item_id: lid,
        position: 2,
        code: "2",
        description: "Penutup jalur",
        unit: "bh",
        volume: 10,
        unit_price: 100_000,
      },
    ]);
    if (items.error) throw new Error(items.error.message);
    await prepareActivation(admin, project);
    for (const who of Object.keys(ids))
      clients[who] = await signedInClient(mail(who));
    const { error } = await as("adm").rpc("set_project_status", {
      p_project: project,
      p_status: "aktif",
      p_reason: "",
      p_operation_id: randomUUID(),
    });
    if (error) throw new Error(error.message);
    // Realisasi resmi 500 m pada minggu 1.
    const [first, ...rest] = days(1);
    await approveDay(as("tl"), project, first!, { [pipe]: "500" });
    for (const d of rest) await approveDay(as("tl"), project, d);
    expect((await measure(1, 0, "500")).error).toBeNull();
  }, 60_000);

  afterAll(async () => {
    await removeProjectFiles(admin, project);
    await cleanup(admin, [project], Object.values(ids));
    const left = await admin.from("projects").select("id").eq("id", project);
    expect(left.data).toEqual([]);
  });

  it("hanya Team Leader menyusun; Owner tidak membaca; draf usang ditolak", async () => {
    for (const who of ["ani", "eko", "oka", "adm"])
      expect((await save(change, 0, doc(), who)).error?.code).toBe("42501");
    expect((await save(change, 0, doc())).data).toBe(1);
    expect((await save(change, 0, doc())).error?.code).toBe("40001");
    expect(
      (await save(change, 1, doc({ edits: { [pipe]: { add: "200" } } }))).data,
    ).toBe(2);
    expect((await save(change, 1, doc())).error?.code).toBe("40001");
    const list = (who: string) =>
      as(who).from("contract_changes").select("id").eq("project_id", project);
    expect((await list("eko")).data).toHaveLength(1);
    expect((await list("oka")).data).toEqual([]);
    expect(await attach(change, "pengesahan", "ani")).not.toBeNull();
    // Draf tidak mengubah kontrak aktif.
    expect((await rowsOf(base)).find((r) => r.work_item_id === pipe)).toEqual(
      expect.objectContaining({ volume: 1000 }),
    );
  });

  it("isian tidak sah ditolak; revisi jadwal tidak mengubah volume atau harga", async () => {
    const bad = (data: Record<string, Json>) =>
      save(change, 2, doc(data)).then((r) => r.error?.code);
    expect(await bad({ edits: { [pipe]: { add: "-1" } } })).toBe("22023");
    expect(await bad({ edits: { [pipe]: { price: "1.234" } } })).toBe("22023");
    expect(await bad({ edits: { [group]: { add: "1" } } })).toBe("22023");
    expect(
      await bad({
        added: [
          {
            id: pipe,
            parentId: group,
            code: "3",
            description: "Identitas lama",
            unit: "m",
            volume: "1",
            unitPrice: "1",
          },
        ],
      }),
    ).toBe("22023");
    const plan = await save(
      randomUUID(),
      0,
      doc({ kind: "jadwal", edits: { [pipe]: { add: "1" } } }),
    );
    expect(plan.error?.message).toContain("Revisi jadwal tidak mengubah");
  });

  it("U08/CC-07: 450 m dan pekerjaan terealisasi yang dihapus ditahan", async () => {
    const less = randomUUID();
    const v = await recorded(
      less,
      doc({ number: "450", edits: { [pipe]: { reduce: "550" } } }),
    );
    expect((await activate(less, v)).error?.message).toContain(
      "A.1 akhir 450 m, terealisasi 500 m",
    );
    const gone = randomUUID();
    const g = await recorded(
      gone,
      doc({ number: "hapus", edits: { [pipe]: { removed: true } } }),
    );
    expect((await activate(gone, g)).error?.message).toContain(
      "terealisasi 500 m",
    );
    // Dokumen tercatat tidak berubah, juga lewat peran layanan.
    expect((await save(less, v, doc())).error?.code).toBe("55000");
    const direct = await admin
      .from("contract_changes")
      .update({ number: "diubah" })
      .eq("id", less);
    expect(direct.error?.code).toBe("55000");
    const kept = await as("tl")
      .from("measured_items")
      .select("measured_volume")
      .eq("project_id", project)
      .single();
    expect(kept.data?.measured_volume).toBe(500);
  });

  it("CC-02/K4: usulan CCO, dokumen kurang dan tanggal surut tidak dapat diaktifkan", async () => {
    const cco = randomUUID();
    const v = (await save(cco, 0, doc({ kind: "cco", number: "" }))).data!;
    expect((await record(cco, v)).error?.message).toContain(
      "Lengkapi nomor dokumen, berkas pendukung",
    );
    const v2 = (await save(cco, v, doc({ number: "CCO-01" }))).data!;
    expect(await attach(cco, "pendukung")).toBeNull();
    expect((await record(cco, v2)).error).toBeNull();
    expect((await activate(cco, v2)).error?.message).toContain(
      "Usulan CCO tidak diaktifkan langsung",
    );
    const retro = randomUUID();
    const r = await recorded(
      retro,
      doc({ number: "surut", effective_date: addDays(START, 1) }),
    );
    expect((await activate(retro, r)).error?.message).toContain(
      "surut menunggu keputusan K4",
    );
  });

  it("CC-04–CC-06: jadwal wajib 100%, aktivasi ganda menghasilkan satu versi", async () => {
    // Laporan sebelum aktivasi tetap memakai kontrak awal.
    for (const d of days(2)) await approveDay(as("tl"), project, d);
    await approveDay(as("tl"), project, weekDay(3, 0), { [pipe]: "60" });
    const added = [
      {
        id: extra,
        parentId: group,
        code: "3",
        description: "Katup udara",
        unit: "bh",
        volume: "4",
        unitPrice: "2500000.50",
      },
    ];
    const content = doc({
      edits: { [pipe]: { add: "200" }, [lid]: { removed: true } },
      added,
      duration_days: "134",
      official_value: "80000000",
    });
    let v = (await save(change, 2, content)).data!;
    expect((await activate(change, v)).error?.message).toContain(
      "Pengesahan dokumen belum dicatat",
    );
    const early = randomUUID();
    const e = await recorded(early, {
      ...content,
      number: "tanpa jadwal",
      added: [{ ...added[0]!, id: randomUUID() }],
    });
    expect((await activate(early, e)).error?.message).toContain(
      "Jadwal belum tepat 100%: 3 Katup udara",
    );
    v = (
      await save(change, v, {
        ...content,
        targets: {
          [pipe]: { "1": "40", "18": "60" },
          [extra]: { "20": "100" },
        },
      })
    ).data!;
    expect(await attach(change)).toBeNull();
    expect((await record(change, v)).error).toBeNull();
    expect((await activate(change, v, randomUUID(), "ani")).error?.code).toBe(
      "42501",
    );
    const op = randomUUID();
    const [a, b] = await Promise.all([
      activate(change, v, op),
      activate(change, v, op),
    ]);
    expect([a!.error, b!.error]).toEqual([null, null]);
    expect(a!.data).toBe(b!.data);
    expect((await activate(change, v)).error?.code).toBe("40001");

    const versions = await as("eko")
      .from("contract_versions")
      .select("id, version_no, label, status, effective_date, end_date")
      .eq("project_id", project)
      .order("version_no");
    expect(versions.data).toEqual([
      expect.objectContaining({ id: base, version_no: 1, end_date: END }),
      {
        id: a!.data,
        version_no: 2,
        label: "Addendum 1",
        status: "aktif",
        effective_date: SWITCH,
        end_date: addDays(START, 133),
      },
    ]);
    // Identitas pekerjaan lama dipertahankan; versi lama tidak berubah.
    expect((await rowsOf(a!.data!)).map((r) => [r.work_item_id, r.volume]))
      // prettier-ignore
      .toEqual([
        [group, null],
        [pipe, 1200],
        [extra, 4],
      ]);
    expect((await rowsOf(base)).map((r) => r.volume)).toEqual([null, 1000, 10]);
    const frozen = await admin
      .from("item_versions")
      .update({ volume: 1 })
      .eq("contract_version_id", a!.data!)
      .eq("work_item_id", pipe);
    expect(frozen.error?.code).toBe("55000");
    const plan = await as("eko")
      .from("plans")
      .select("label, status, plan_targets(week)")
      .eq("contract_version_id", a!.data!)
      .single();
    expect(plan.data).toMatchObject({
      label: "Jadwal Addendum 1",
      status: "acuan",
    });
    expect(plan.data?.plan_targets).toHaveLength(3);
  }, 60_000);

  it("CC-06: tanggal yang sama atau lebih awal dan dasar lama ditahan", async () => {
    for (const effective_date of [SWITCH, addDays(SWITCH, -1)]) {
      const id = randomUUID();
      const v = await recorded(id, doc({ number: "ganda", effective_date }));
      expect((await activate(id, v)).error?.message).toContain(
        "Tanggal berlaku harus sesudah versi lain: Addendum 1 (v2)",
      );
    }
    const id = randomUUID();
    const v = (await save(id, 0, doc({ effective_date: START }))).data!;
    expect((await save(id, v, doc({ effective_date: today }))).data).toBe(2);
    await attach(id);
    await record(id, 2);
    expect((await activate(id, 2)).error?.message).toContain(
      "Dasar draf bukan versi yang berlaku",
    );
  });

  it("CC-06/CC-08: laporan lama tetap, minggu peralihan dibagi dan ditahan bila belum terpetakan", async () => {
    await approveDay(as("tl"), project, weekDay(3, 1));
    await approveDay(as("tl"), project, SWITCH, { [pipe]: "40" });
    for (const d of [3, 4, 5])
      await approveDay(as("tl"), project, weekDay(3, d));
    const { data: reports } = await as("tl")
      .from("daily_reports")
      .select("report_date, contract_version_id")
      .eq("project_id", project);
    const versionOn = (d: string) =>
      reports?.find((r) => r.report_date === d)?.contract_version_id;
    expect(versionOn(weekDay(3, 0))).toBe(base);
    const next = versionOn(SWITCH)!;
    expect(next).not.toBe(base);

    expect((await measure(2, 0, "0")).error).toBeNull();
    const split = (a: string, b: string) => [
      { version: base, volume: a },
      { version: next, volume: b },
    ];
    let version = 0;
    for (const parts of [
      [],
      [{ version: base, volume: "100" }],
      split("60", "30"),
    ]) {
      const held = await measure(3, version, "100", parts);
      expect(held.error?.message).toContain(
        "A.1: bagi hasil ukur ke kontrak sebelum dan sesudah",
      );
      version = held.draft_version;
    }
    // Volume pada pekerjaan yang dihapus belum terpetakan ke kontrak penutup.
    const lost = await measure(3, version, "2", [], lid);
    expect(lost.error).not.toBeNull();
    version = lost.draft_version;
    // Hasil ukur 0 dengan pembagian lama 60 + 40 ditolak; draf berikutnya
    // mengganti seluruh pembagian.
    const stale = await measure(
      3,
      version,
      "0",
      split("60", "40"),
      pipe,
      "100",
    );
    expect(stale.error?.message).toContain(
      "A.1: jumlah pembagian kontrak harus sama dengan hasil ukur",
    );
    const zero = await as("tl")
      .rpc("save_measurement", {
        p_project: project,
        p_week: 3,
        p_expected_version: stale.draft_version,
        p_revision_reason: "",
        p_items: [
          {
            work_item_id: pipe,
            daily: "100",
            measured: "0",
            reason: "Pengukuran bersama",
            allocations: [],
            parts: [],
          },
        ],
      })
      .single();
    expect(zero.error).toBeNull();
    const left = await as("tl")
      .from("measurement_version_parts")
      .select("volume")
      .eq("approval_id", stale.approval_id);
    expect(left.data).toEqual([]);
    version = zero.data!.draft_version;
    const ok = await measure(3, version, "100", split("60", "40"));
    expect(ok.error).toBeNull();
    const kept = await as("eko")
      .from("measurement_approvals")
      .select(
        "contract_version_id, period:measurement_periods!measurement_approvals_period_id_project_id_fkey(week_no)",
      )
      .eq("project_id", project)
      .not("approved_at", "is", null);
    const basis = Object.fromEntries(
      (kept.data ?? []).map((a) => [a.period.week_no, a.contract_version_id]),
    );
    expect(basis).toEqual({ 1: base, 2: base, 3: next });
    const parts = await as("eko")
      .from("measurement_version_parts")
      .select("contract_version_id, volume")
      .eq("approval_id", ok.approval_id)
      .order("volume");
    expect(parts.data).toEqual([
      { contract_version_id: next, volume: 40 },
      { contract_version_id: base, volume: 60 },
    ]);
  }, 60_000);

  it("draf dapat dibatalkan; dokumen tercatat tidak", async () => {
    const id = randomUUID();
    const v = (await save(id, 0, doc({ effective_date: today }))).data!;
    expect(await attach(id)).toBeNull();
    const discard = (x: string, n: number) =>
      as("tl").rpc("discard_contract_change", {
        p_change: x,
        p_expected_version: n,
      });
    const done = await discard(id, v);
    expect(done.data).toHaveLength(1);
    const removed = await as("tl")
      .storage.from("dokumen-kontrak")
      .remove(done.data!);
    expect(removed.data).toHaveLength(1);
    const { data } = await as("tl")
      .from("contract_changes")
      .select("draft_version")
      .eq("id", change)
      .single();
    expect((await discard(change, data!.draft_version)).error?.code).toBe(
      "55000",
    );
  });
});
