/**
 * T08 • Hasil ukur mingguan pada Supabase lokal (U06, U07, MG-01–MG-04, PG-05,
 * PG-08). Jalankan: npm run test:db.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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
/** Minggu 1 mulai Rabu (parsial); batas bulan 1/2 selalu di tengah minggu 5. */
const START = addDays(monday, -33);
const weekStart = (n: number) =>
  n === 1 ? START : addDays(monday, -35 + 7 * (n - 1));
const saturday = (n: number) => addDays(monday, -35 + 7 * (n - 1) + 5);
const requiredDays = (n: number) => {
  const out: string[] = [];
  for (let d = weekStart(n); d <= saturday(n); d = addDays(d, 1)) out.push(d);
  return out;
};

interface Entry {
  daily: string;
  measured: string | null;
  reason?: string;
  allocations?: { month: number; volume: string }[];
}

describe("hasil ukur mingguan", () => {
  const tag = runTag();
  const mail = (who: string) => `${who}.${tag.toLowerCase()}@uji.simp.local`;
  const ids: Record<string, string> = {};
  const clients: Record<string, Db> = {};
  let project = "";
  let item = "";

  const as = (who: string): Db => {
    const c = clients[who];
    if (!c) throw new Error(`klien ${who} belum siap`);
    return c;
  };
  const save = (
    week: number,
    version: number,
    entry: Entry | null,
    reason = "",
    who = "tl",
  ) =>
    as(who)
      .rpc("save_measurement", {
        p_project: project,
        p_week: week,
        p_expected_version: version,
        p_revision_reason: reason,
        p_items: entry
          ? [
              {
                work_item_id: item,
                daily: entry.daily,
                measured: entry.measured,
                reason: entry.reason ?? "",
                allocations: entry.allocations ?? [],
              },
            ]
          : [],
      })
      .single();
  const saved = async (...args: Parameters<typeof save>) => {
    const { data, error } = await save(...args);
    if (error) throw new Error(error.message);
    return data;
  };
  const approve = (
    d: { approval_id: string; draft_version: number },
    op = randomUUID(),
    who = "tl",
    selfReason = SELF_REASON,
  ) =>
    as(who).rpc("approve_measurement", {
      p_approval: d.approval_id,
      p_expected_version: d.draft_version,
      p_operation_id: op,
      p_self_reason: selfReason,
    });
  interface Week {
    week: number;
    has_draft: boolean;
    approved_at: string | null;
    version_no: number | null;
    source_changed: boolean;
    changed_by: number | null;
    volumes: Record<string, string>;
  }
  const summary = async (who = "tl") => {
    const { data, error } = await as(who).rpc("get_measurement_summary", {
      p_project: project,
    });
    if (error) throw new Error(error.message);
    const s = data as unknown as {
      weeks: Week[];
      daily_after: Record<string, string>;
    };
    return {
      after: Number(s.daily_after[item] ?? 0),
      week: (n: number) => {
        const w = s.weeks.find((x) => x.week === n);
        if (!w) throw new Error(`minggu ${n} tidak ada`);
        return { ...w, volume: Number(w.volumes[item] ?? 0) };
      },
    };
  };

  beforeAll(async () => {
    for (const [key, name] of [
      ["adm", "Admin Ukur"],
      ["tl", "Rina Team Leader"],
      ["ani", "Ani Inspector"],
      ["eko", "Eko Engineer"],
      ["oka", "Oka Owner"],
      ["asing", "Bukan Anggota"],
    ] as const)
      ids[key] = await createUser(admin, mail(key), name);
    await admin.from("profiles").update({ is_admin: true }).eq("id", ids.adm!);
    project = await createProject(admin, `UKUR-${tag}`, "Pipa Hasil Ukur Uji");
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
      .update({ start_date: START, end_date: addDays(START, 119) })
      .eq("project_id", project)
      .select("id")
      .single();
    const w = await admin
      .from("work_items")
      .insert({ project_id: project })
      .select("id")
      .single();
    item = w.data!.id;
    await admin.from("item_versions").insert({
      contract_version_id: version.data!.id,
      work_item_id: item,
      project_id: project,
      kind: "item",
      position: 0,
      code: "1",
      description: "Pemasangan pipa",
      unit: "m",
      volume: 1000,
      unit_price: 50_000,
    });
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
  });

  afterAll(async () => {
    await removeProjectFiles(admin, project);
    await cleanup(admin, [project], Object.values(ids));
  });

  it("MG-03: hari wajib yang belum lengkap disebutkan dan menahan pengesahan", async () => {
    const [first, ...rest] = requiredDays(1);
    await approveDay(as("tl"), project, first!, { [item]: "400" });
    const draft = await saved(1, 0, { daily: "400", measured: "400" });
    const early = await approve(draft);
    expect(early.error?.code).toBe("22023");
    for (const d of rest)
      expect(early.error?.message).toContain(d.split("-").reverse().join("-"));
    // K2: hari Minggu tanpa laporan tidak ikut menahan.
    expect(early.error?.message).not.toContain(
      addDays(saturday(1), 1).split("-").reverse().join("-"),
    );
    for (const d of rest) await approveDay(as("tl"), project, d);
    expect((await summary()).week(1).approved_at).toBeNull();
    expect((await summary()).after).toBe(400);
  });

  it("hanya Team Leader menyimpan dan mengesahkan; Owner dan pihak luar tidak membaca", async () => {
    for (const who of ["ani", "eko", "oka", "asing"])
      expect((await save(1, 1, null, "", who)).error?.code).toBe("42501");
    const { data } = await admin
      .from("measurement_approvals")
      .select("approval_id:id, draft_version")
      .eq("project_id", project)
      .single();
    for (const who of ["ani", "eko", "oka"])
      expect((await approve(data!, randomUUID(), who)).error?.code).toBe(
        "42501",
      );
    for (const who of ["oka", "asing"]) {
      const s = await as(who).rpc("get_measurement_summary", {
        p_project: project,
      });
      expect(s.error?.code).toBe("42501");
      const rows = await as(who).from("measured_items").select("work_item_id");
      expect(rows.data).toEqual([]);
    }
    expect((await summary("ani")).week(1).has_draft).toBe(true);
    const direct = await as("tl")
      .from("measured_items")
      .update({ measured_volume: 1 })
      .eq("project_id", project)
      .select();
    expect(direct.error ?? direct.data).not.toEqual([
      expect.objectContaining({ measured_volume: 1 }),
    ]);
    expect(direct.error).not.toBeNull();
  });

  it("U06: 390 dari rekap 400 beralasan, satu pengesahan, harian baru menjadi sementara", async () => {
    // Versi draf lama ditolak; belum diukur, selisih tanpa alasan dan kelebihan ditahan.
    expect(
      (await save(1, 0, { daily: "400", measured: "390" })).error?.code,
    ).toBe("40001");
    let d = await saved(1, 1, { daily: "400", measured: null });
    expect((await approve(d)).error?.message).toContain("belum diukur");
    d = await saved(1, d.draft_version, { daily: "400", measured: "390" });
    expect((await approve(d)).error?.message).toContain("alasan selisih");
    d = await saved(1, d.draft_version, {
      daily: "400",
      measured: "1000.000001",
      reason: "Uji kelebihan",
    });
    expect((await approve(d)).error?.message).toContain("melebihi kontrak");
    d = await saved(1, d.draft_version, {
      daily: "400",
      measured: "390",
      reason: "Ukur bersama kontraktor",
    });
    // K3: selisih wajib berbukti. K1: pengisi yang mengesahkan wajib beralasan.
    expect((await approve(d)).error?.message).toContain("Lampirkan bukti ukur");
    await attachEvidence(as("tl"), project, d.approval_id);
    expect((await approve(d, randomUUID(), "tl", "")).error?.message).toContain(
      "alasan mengesahkan sendiri",
    );
    const op = randomUUID();
    const same = await Promise.all([approve(d, op), approve(d, op)]);
    expect(same.map((r) => r.error)).toEqual([null, null]);
    expect((await approve(d)).error?.code).toBe("40001");

    const events = await admin
      .from("audit_events")
      .select("changes")
      .eq("project_id", project)
      .eq("operation", "measurement.approve");
    expect(events.data).toHaveLength(1);
    expect(events.data?.[0]?.changes).toMatchObject({
      self_approval: true,
      self_reason: SELF_REASON,
    });
    const kept = await as("tl")
      .from("measured_items")
      .select("daily_volume, measured_volume, reason")
      .eq("approval_id", d.approval_id)
      .single();
    expect(kept.data).toEqual({
      daily_volume: 400,
      measured_volume: 390,
      reason: "Ukur bersama kontraktor",
    });
    const meta = await as("tl")
      .from("measurement_approvals")
      .select(
        "contract_version_id, plan_id, approved_name, approved_at, self_approval_reason",
      )
      .eq("id", d.approval_id)
      .single();
    expect(meta.data).toEqual({
      contract_version_id: expect.any(String),
      plan_id: expect.any(String),
      approved_name: "Rina Team Leader",
      approved_at: expect.any(String),
      self_approval_reason: SELF_REASON,
    });
    const sources = await as("tl")
      .from("measurement_sources")
      .select("report_date")
      .eq("approval_id", d.approval_id);
    expect(sources.data).toHaveLength(requiredDays(1).length);

    await approveDay(as("tl"), project, weekStart(2), { [item]: "30" });
    const s = await summary();
    expect(s.week(1).volume).toBe(390);
    expect(s.week(1).volume + s.after).toBe(420);
    // Sisa volume laporan harian memakai hasil ukur untuk minggu yang ditutup.
    const totals = await as("tl").rpc("get_item_totals", {
      p_project: project,
      p_date: addDays(weekStart(2), 1),
    });
    expect(
      Number(totals.data?.find((t) => t.work_item_id === item)?.before),
    ).toBe(420);
  });

  it("minggu disahkan berurutan; dua pengesahan bersamaan menghasilkan satu", async () => {
    for (const n of [2, 3, 4])
      for (const d of requiredDays(n).slice(n === 2 ? 1 : 0))
        await approveDay(as("tl"), project, d);
    const third = await saved(3, 0, null);
    expect((await approve(third)).error?.message).toContain(
      "Minggu 2 belum disahkan",
    );
    const second = await saved(2, 0, { daily: "30", measured: "30" });
    const both = await Promise.all([approve(second), approve(second)]);
    expect(both.filter((r) => !r.error)).toHaveLength(1);
    expect(both.find((r) => r.error)?.error?.code).toBe("40001");
    // Minggu nihil tetap disahkan.
    expect((await approve(third)).error).toBeNull();
    expect((await approve(await saved(4, 0, null))).error).toBeNull();
  }, 60_000);

  it("U07: 250 + 140 diterima, jumlah atau bulan lain ditolak", async () => {
    const days = requiredDays(5);
    await approveDay(as("tl"), project, days[0]!, { [item]: "250" });
    for (const d of days.slice(1, -1)) await approveDay(as("tl"), project, d);
    await approveDay(as("tl"), project, days.at(-1)!, { [item]: "140" });
    const attempt = async (parts: [number, string][], version: number) => {
      const d = await saved(5, version, {
        daily: "390",
        measured: "390",
        allocations: parts.map(([month, volume]) => ({ month, volume })),
      });
      return { d, error: (await approve(d)).error };
    };
    const cases: [number, string][][] = [
      [],
      [[1, "390"]],
      [[2, "390"]],
      [[1, "390.5"]],
      [
        [1, "250"],
        [2, "150"],
      ],
      [
        [1, "250"],
        [3, "140"],
      ],
    ];
    let version = 0;
    for (const parts of cases) {
      const { d, error } = await attempt(parts, version);
      expect(error?.message).toContain("jumlah pembagian bulan");
      version = d.draft_version;
    }
    // Bagian 0 yang diisi eksplisit sah (sama dengan entry.ts).
    const zero = await saved(5, version, {
      daily: "390",
      measured: "390",
      allocations: [
        { month: 1, volume: "390" },
        { month: 2, volume: "0" },
      ],
    });
    version = zero.draft_version;
    const issues = await admin.rpc("measurement_issues", {
      p_approval: zero.approval_id,
    });
    expect(issues.data).toEqual([]);
    const ok = await attempt(
      [
        [1, "250"],
        [2, "140"],
      ],
      version,
    );
    expect(ok.error).toBeNull();
    const parts = await as("eko")
      .from("measurement_allocations")
      .select("month_no, volume")
      .eq("approval_id", ok.d.approval_id)
      .order("month_no");
    expect(parts.data).toEqual([
      { month_no: 1, volume: 250 },
      { month_no: 2, volume: 140 },
    ]);
  }, 60_000);

  it("MG-04: koreksi sumber menandai periode; versi lama berlaku sampai revisi disahkan", async () => {
    await approveDay(as("tl"), project, weekStart(1), { [item]: "395" });
    let s = await summary();
    expect(s.week(1)).toMatchObject({ source_changed: true, volume: 390 });
    expect(s.week(5).source_changed).toBe(false);

    const entry = { daily: "395", measured: "395" };
    expect((await save(1, 0, entry)).error?.code).toBe("22023");
    let d = await saved(1, 0, entry, "Koreksi laporan harian");
    // MG-03: batas kontrak dihitung kumulatif; minggu lain sudah 420 dari 1.000 m.
    d = await saved(1, d.draft_version, {
      daily: "395",
      measured: "580.000001",
      reason: "Uji batas kumulatif",
    });
    expect((await approve(d)).error?.message).toContain("melebihi kontrak");
    d = await saved(1, d.draft_version, entry);
    s = await summary();
    expect(s.week(1)).toMatchObject({
      has_draft: true,
      version_no: 1,
      volume: 390,
    });
    expect((await approve(d)).error).toBeNull();
    s = await summary();
    expect(s.week(1)).toMatchObject({
      version_no: 2,
      source_changed: false,
      has_draft: false,
      volume: 395,
      changed_by: null,
    });
    for (const n of [2, 3, 4, 5]) expect(s.week(n).changed_by).toBe(1);
    // Versi pertama tetap tersimpan utuh.
    const versions = await as("tl")
      .from("measurement_approvals")
      .select("version_no, revision_reason, measured_items(measured_volume)")
      .eq("project_id", project)
      .in("version_no", [1, 2])
      .not("approved_at", "is", null)
      .order("approved_at");
    expect(versions.data?.at(0)).toMatchObject({
      version_no: 1,
      measured_items: [{ measured_volume: 390 }],
    });
    expect(versions.data?.at(-1)).toMatchObject({
      version_no: 2,
      revision_reason: "Koreksi laporan harian",
    });
    // Minggu 2 ditinjau lalu disahkan ulang: penandanya hilang.
    const again = await saved(
      2,
      0,
      { daily: "30", measured: "30" },
      "Ditinjau, tetap sama",
    );
    expect((await approve(again)).error).toBeNull();
    s = await summary();
    expect(s.week(2).changed_by).toBeNull();
    expect(s.week(3).changed_by).toBe(1);
  });

  it("rekap harian yang berubah setelah draf disimpan menolak pengesahan", async () => {
    const d = await saved(
      1,
      0,
      { daily: "395", measured: "395" },
      "Periksa ulang",
    );
    await approveDay(as("tl"), project, weekStart(1), { [item]: "396" });
    expect((await approve(d)).error?.code).toBe("40001");
  });

  it("bukti ukur: Team Leader menambah di draf, peran lain ditolak, terkunci setelah disahkan", async () => {
    const draft = await admin
      .from("measurement_approvals")
      .select("approval_id:id, draft_version")
      .eq("project_id", project)
      .is("approved_at", null)
      .single();
    const d = draft.data!;
    const id = randomUUID();
    const path = `${project}/${d.approval_id}/${id}.pdf`;
    const pdf = new TextEncoder().encode("%PDF-1.4 uji");
    const put = (who: string) =>
      as(who)
        .storage.from("bukti-ukur")
        .upload(path, pdf, { contentType: "application/pdf" });
    for (const who of ["ani", "oka", "asing"])
      expect((await put(who)).error).not.toBeNull();
    const args = {
      p_id: id,
      p_approval: d.approval_id,
      p_path: path,
      p_name: "berita-acara.pdf",
    };
    expect(
      (await as("tl").rpc("set_measurement_evidence", args)).error?.code,
    ).toBe("22023");
    expect((await put("tl")).error).toBeNull();
    expect(
      (await as("tl").rpc("set_measurement_evidence", args)).error,
    ).toBeNull();
    expect(
      (await as("eko").storage.from("bukti-ukur").download(path)).error,
    ).toBeNull();
    expect(
      (await as("oka").storage.from("bukti-ukur").download(path)).error,
    ).not.toBeNull();
    const next = await saved(1, d.draft_version, {
      daily: "396",
      measured: "396",
    });
    expect((await approve(next)).error).toBeNull();
    const gone = {
      p_id: args.p_id,
      p_approval: args.p_approval,
      p_path: args.p_path,
    };
    expect(
      (await as("tl").rpc("set_measurement_evidence", gone)).error?.code,
    ).toBe("55000");
  });

  it("minggu yang belum berakhir dan minggu di luar kontrak ditolak", async () => {
    // Minggu 7 mulai pekan depan, sehingga tes ini juga berlaku pada hari Minggu.
    const running = await saved(7, 0, null);
    expect((await approve(running)).error?.message).toContain("baru berakhir");
    expect((await save(99, 0, null)).error?.code).toBe("22023");
  });
});
