/**
 * T05 • Time Schedule dan pembekuan acuan pada Supabase lokal
 * (PRD 04 PR-03/PR-06, PG-06/07, U01; DATABASE.md plans/plan_targets).
 * Payload dibuat lewat jalur yang sama dengan Server Action: sheet TS sintetis →
 * analyzeScheduleWorkbook (RAB tersimpan) → scheduleToTargets → save_schedule.
 * Jalankan: npm run test:db.
 */
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  assignStableIds,
  dbNumberToInput,
  parseRabRows,
} from "@/features/rab/contract-input";
import { officeWorkbook, SAMPLE_ROWS } from "@/features/rab/import/fixtures";
import { analyzeWorkbook } from "@/features/rab/import/office-format";
import type { RabContract, RabRow } from "@/features/rab/types";
import {
  addMember,
  anonClient,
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
import { buildCalendar } from "./calendar";
import {
  basisSnapshot,
  deserializeSchedule,
  FULL,
  scheduleBasis,
  summarize,
} from "./engine";
import {
  contractCalendarInput,
  planTargetRows,
  scheduleToTargets,
  targetsToEntries,
} from "./targets";
import { analyzeScheduleWorkbook } from "./ts-import";

const admin = serviceClient();
// Senin 4 Jan – Minggu 28 Feb 2027: 8 minggu, sama dengan TS sampel.
const START = "2027-01-04";
const END = "2027-02-28";
const CONTRACT: RabContract = {
  status: "draf",
  version: "",
  number: "",
  taxLabel: "PPN",
  taxRatePct: "",
  officialValue: null,
};

describe("jadwal: transaksi utuh, presisi, hak dan acuan tetap", () => {
  const tag = runTag();
  const mail = (who: string) => `${who}.${tag.toLowerCase()}@uji.simp.local`;
  const ids: Record<string, string> = {};
  const projects = { a: "", b: "" };
  const clients: Record<string, Db> = {};
  const people = [
    ["admin", "Admin Uji Jadwal"],
    ["tl", "Rina Team Leader"],
    ["ani", "Ani Inspector"],
    ["engineer", "Eko Engineer"],
    ["owner", "Oka Owner"],
    ["tlb", "Team Leader Proyek B"],
    ["luar", "Lina Tanpa Penugasan"],
    ["lama", "Leo Penugasan Berakhir"],
    ["nanti", "Nia Belum Mulai"],
  ] as const;

  const id = (key: string): string => {
    const v = ids[key];
    if (!v) throw new Error(`akun ${key} belum dibuat`);
    return v;
  };
  const client = (key: string): Db => {
    const c = clients[key];
    if (!c) throw new Error(`klien ${key} belum siap`);
    return c;
  };

  const version = async (project: string) => {
    const { data, error } = await admin
      .from("contract_versions")
      .select("id, status, rab_revision, activated_at")
      .eq("project_id", project)
      .single();
    if (error) throw new Error(error.message);
    return data;
  };
  const plan = async (project: string) => {
    const { data, error } = await admin
      .from("plans")
      .select("id, status, revision, rab_revision, frozen_at, basis")
      .eq("project_id", project)
      .single();
    if (error) throw new Error(error.message);
    return data;
  };
  const targets = async (project: string) => {
    const { data, error } = await admin
      .from("plan_targets")
      .select("work_item_id, week, proportion::text")
      .eq("project_id", project)
      .order("work_item_id")
      .order("week");
    if (error) throw new Error(error.message);
    return data;
  };
  const savedRows = async (project: string): Promise<RabRow[]> => {
    const v = await version(project);
    const { data, error } = await admin
      .from("item_versions")
      .select(
        "work_item_id, parent_item_id, kind, code, description, unit, volume::text, unit_price::text",
      )
      .eq("contract_version_id", v.id)
      .order("position");
    if (error) throw new Error(error.message);
    return data.map((r) => ({
      id: r.work_item_id,
      parentId: r.parent_item_id,
      kind: r.kind,
      code: r.code,
      description: r.description,
      unit: r.unit ?? "",
      volume: dbNumberToInput(r.volume),
      unitPrice: dbNumberToInput(r.unit_price),
    }));
  };
  const saveRab = async (who: string, project: string, rows = SAMPLE_ROWS) => {
    const buf = officeWorkbook({ rows });
    const a = analyzeWorkbook(readXlsx(buf), {
      fileName: "rab.xlsx",
      sha256: "0".repeat(64),
    });
    const parsed = parseRabRows(
      assignStableIds(a.rab!.rows, await savedRows(project)),
    );
    if (!parsed.ok) throw new Error(parsed.message);
    const v = await version(project);
    return client(who).rpc("save_rab", {
      p_project: project,
      p_expected_revision: v.rab_revision,
      p_operation_id: randomUUID(),
      p_rows: JSON.parse(JSON.stringify(parsed.rows)),
    });
  };
  /** Payload impor TS (jalur Server Action) terhadap RAB tersimpan. */
  const tsPayload = async (project: string, schedule = {}) => {
    const rows = await savedRows(project);
    const cal = buildCalendar(contractCalendarInput(START, END)!);
    if (!cal.ok) throw new Error(cal.error);
    const basis = scheduleBasis(rows, CONTRACT);
    const buf = officeWorkbook({ rab: false, schedule });
    const { analysis, entries } = analyzeScheduleWorkbook(
      readXlsx(buf),
      {
        fileName: "ts.xlsx",
        sha256: createHash("sha256").update(buf).digest("hex"),
      },
      rows,
      basis,
      cal.calendar,
    );
    return {
      analysis,
      targets: entries ? scheduleToTargets(deserializeSchedule(entries)) : null,
      basis: JSON.parse(JSON.stringify(basisSnapshot(basis))),
      rows,
    };
  };
  const saveSchedule = (
    who: string,
    project: string,
    revision: number,
    t: unknown,
    opts: { op?: string; basis?: unknown; source?: object } = {},
  ) =>
    client(who).rpc("save_schedule", {
      p_project: project,
      p_expected_revision: revision,
      p_operation_id: opts.op ?? randomUUID(),
      p_targets: JSON.parse(JSON.stringify(t)),
      p_basis: JSON.parse(
        JSON.stringify(opts.basis ?? { v: 2, work: null, items: {} }),
      ),
      ...(opts.source
        ? { p_source: JSON.parse(JSON.stringify(opts.source)) }
        : {}),
    });

  beforeAll(async () => {
    for (const [key, name] of people)
      ids[key] = await createUser(admin, mail(key), name);
    const { error } = await admin
      .from("profiles")
      .update({ is_admin: true })
      .eq("id", id("admin"));
    if (error) throw new Error(error.message);
    projects.a = await createProject(admin, `TS-A-${tag}`, "Proyek Jadwal A");
    projects.b = await createProject(admin, `TS-B-${tag}`, "Proyek Jadwal B");
    const from = wibDate(-30);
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
        active_from: from,
      });
    await member(projects.a, "tl", "team_leader");
    for (const [who, active_from, active_until] of [
      ["lama", wibDate(-30), wibDate(-1)],
      ["nanti", wibDate(1), null],
    ] as const)
      await addMember(admin, {
        project_id: projects.a,
        user_id: id(who),
        role: "team_leader",
        active_from,
        active_until,
      });
    await member(projects.a, "ani", "inspector", true);
    await member(projects.a, "engineer", "engineer");
    await member(projects.a, "owner", "owner");
    await member(projects.b, "tlb", "team_leader");
    for (const [key] of people) clients[key] = await signedInClient(mail(key));
    const saved = await saveRab("tl", projects.a);
    if (saved.error) throw new Error(saved.error.message);
  });

  afterAll(async () => {
    await cleanup(admin, [projects.a, projects.b], Object.values(ids));
  });

  it("setiap versi kontrak memiliki jadwal draf; Owner dan proyek lain tidak membaca", async () => {
    expect(await plan(projects.a)).toMatchObject({
      status: "draf",
      revision: 0,
      frozen_at: null,
    });
    for (const who of ["tl", "ani", "engineer", "admin"]) {
      const { data } = await client(who)
        .from("plans")
        .select("id")
        .eq("project_id", projects.a);
      expect(data, who).toHaveLength(1);
    }
    for (const who of ["owner", "tlb"]) {
      const { data } = await client(who)
        .from("plans")
        .select("id")
        .eq("project_id", projects.a);
      expect(data, who).toEqual([]);
    }
    const ownerIssues = await client("owner").rpc("get_activation_issues", {
      p_project: projects.a,
    });
    expect(ownerIssues.error?.code).toBe("42501");
  });

  it("periode kontrak wajib sebelum jadwal disimpan; minggu Senin–Minggu sama dengan kalender aplikasi", async () => {
    const r = await saveSchedule("tl", projects.a, 0, {});
    expect(r.error?.code).toBe("22023");
    expect(r.error?.message).toContain("Lengkapi tanggal mulai dan selesai");
    const v = await version(projects.a);
    const upd = await admin
      .from("contract_versions")
      .update({ start_date: START, end_date: END })
      .eq("id", v.id);
    expect(upd.error).toBeNull();
    for (const [s, e, n] of [
      [START, END, 8],
      ["2026-07-16", "2026-12-12", 22],
      ["2027-02-11", "2028-03-16", 58],
    ] as const) {
      const db = await client("tl").rpc("contract_week_count", {
        p_start: s,
        p_end: e,
      });
      const app = buildCalendar(contractCalendarInput(s, e)!);
      expect(db.data).toBe(n);
      expect(app.ok && app.calendar.weeks.length).toBe(n);
    }
  });

  it("PR-03: impor TS tersimpan utuh dengan presisi penuh, setiap pekerjaan tepat 100%", async () => {
    const p = await tsPayload(projects.a);
    expect(p.analysis.errorCount).toBe(0);
    const r = await saveSchedule("tl", projects.a, 0, p.targets, {
      basis: p.basis,
      source: {
        file_name: "ts.xlsx",
        file_sha256: p.analysis.sha256,
        sheet: "TS",
      },
    });
    expect(r.error).toBeNull();
    expect(r.data).toBe(1);
    const stored = await targets(projects.a);
    // 8 pekerjaan × 2 minggu (sampel membagi bobot ke dua minggu).
    expect(stored).toHaveLength(16);
    const sums = new Map<string, bigint>();
    for (const t of stored) {
      expect(t.proportion).toMatch(/^\d{1,3}\.\d{10}$/);
      const e = targetsToEntries([t]);
      const v = BigInt(Object.values(e[t.work_item_id]!)[0]!);
      sums.set(t.work_item_id, (sums.get(t.work_item_id) ?? 0n) + v);
    }
    for (const s of sums.values()) expect(s).toBe(FULL);
    // Muat ulang lewat format engine: siap diaktivasi, total tepat 100%.
    const summary = summarize(
      scheduleBasis(p.rows, CONTRACT),
      deserializeSchedule(targetsToEntries(stored)),
      8,
    );
    expect(summary.ready).toBe(true);
    expect(summary.total).toBe(FULL);
    const pl = await plan(projects.a);
    expect(pl.revision).toBe(1);
    expect(pl.rab_revision).toBe((await version(projects.a)).rab_revision);
    const audit = await admin
      .from("audit_events")
      .select("operation, changes")
      .eq("project_id", projects.a)
      .eq("operation", "schedule.import")
      .single();
    expect(audit.data?.changes).toMatchObject({
      revision: 1,
      items: 8,
      cells: 16,
      weeks: 8,
      file_name: "ts.xlsx",
      sheet: "TS",
    });
    const issues = await client("engineer").rpc("get_activation_issues", {
      p_project: projects.a,
    });
    // Jadwal lengkap; yang tersisa hanya identitas PR-01 (dilengkapi di uji PR-06).
    expect(issues.data).toEqual([
      "Lengkapi identitas kontrak: Lokasi, Tahun anggaran, Instansi, Konsultan, Kontraktor, Nomor kontrak, Tanggal kontrak, Tarif PPN, Nilai kontrak awal.",
    ]);
  });

  it("hak: Engineer, Inspector, Owner dan Team Leader proyek lain ditolak", async () => {
    const p = await tsPayload(projects.a);
    for (const who of ["engineer", "ani", "owner", "tlb"]) {
      const r = await saveSchedule(who, projects.a, 1, p.targets);
      expect(r.error?.code, who).toBe("42501");
    }
    const direct = await client("tl")
      .from("plan_targets")
      .delete()
      .eq("project_id", projects.a);
    expect(direct.error?.code).toBe("42501");
    expect(await targets(projects.a)).toHaveLength(16);
  });

  it("get_plan_targets sama dengan tabel untuk tim internal, kosong bagi yang lain", async () => {
    const p = await plan(projects.a);
    const expected = targetsToEntries(await targets(projects.a));
    expect(Object.keys(expected).length).toBeGreaterThan(0);
    for (const who of ["admin", "tl", "ani", "engineer"]) {
      const r = await client(who).rpc("get_plan_targets", { p_plan: p.id });
      expect(r.error, who).toBeNull();
      expect(targetsToEntries(planTargetRows(r.data)), who).toEqual(expected);
    }
    for (const who of ["owner", "tlb", "luar", "lama", "nanti"]) {
      const r = await client(who).rpc("get_plan_targets", { p_plan: p.id });
      expect(r.error, who).toBeNull();
      expect(r.data, who).toEqual({});
    }
    // Fungsi melewati RLS tabel, jadi hasilnya harus sama dengan RLS per akun.
    for (const [who] of people) {
      const rls = await client(who)
        .from("plan_targets")
        .select("work_item_id, week, proportion::text")
        .eq("plan_id", p.id);
      expect(rls.error, who).toBeNull();
      const r = await client(who).rpc("get_plan_targets", { p_plan: p.id });
      expect(targetsToEntries(planTargetRows(r.data)), who).toEqual(
        targetsToEntries(rls.data ?? []),
      );
    }
    // Jadwal yang tidak ada tidak dapat dibedakan dari yang tidak berhak.
    const none = await client("luar").rpc("get_plan_targets", {
      p_plan: randomUUID(),
    });
    expect(none.data).toEqual({});
    const anon = await anonClient().rpc("get_plan_targets", { p_plan: p.id });
    expect(anon.error?.code).toBe("42501");
  });

  it("revisi usang ditolak; ID operasi ulang tidak menulis dua kali", async () => {
    const p = await tsPayload(projects.a);
    const stale = await saveSchedule("tl", projects.a, 0, p.targets);
    expect(stale.error?.code).toBe("40001");
    const op = randomUUID();
    const first = await saveSchedule("tl", projects.a, 1, p.targets, { op });
    expect(first.data).toBe(2);
    const again = await saveSchedule("tl", projects.a, 1, {}, { op });
    expect(again.error).toBeNull();
    expect(again.data).toBe(2);
    expect(await targets(projects.a)).toHaveLength(16);
  });

  it("validasi server: minggu di luar periode, lebih dari 100%, kelompok dan format; tidak ada data parsial", async () => {
    const before = await targets(projects.a);
    const rows = await savedRows(projects.a);
    const item = rows.find((r) => r.kind === "item")!;
    const group = rows.find((r) => r.kind === "kelompok")!;
    const cases: [unknown, string][] = [
      [{ [item.id]: { "9": "100" } }, "di luar periode kontrak (8 minggu)"],
      [{ [item.id]: { "1": "60", "2": "50" } }, "melebihi 100%"],
      [{ [group.id]: { "1": "100" } }, "kelompok tidak dijadwalkan"],
      [{ [item.id]: { "1": "12.12345678901" } }, "maksimal 10 desimal"],
      [{ [item.id]: { "1": "-5" } }, "bukan angka persen"],
      [{ [randomUUID()]: { "1": "100" } }, "tidak ada di RAB"],
      [{ "bukan-uuid": { "1": "100" } }, "Data jadwal tidak sah"],
    ];
    for (const [t, message] of cases) {
      const r = await saveSchedule("tl", projects.a, 2, t);
      expect(r.error?.code, message).toBe("22023");
      expect(r.error?.message).toContain(message);
    }
    expect(await targets(projects.a)).toEqual(before);
    expect((await plan(projects.a)).revision).toBe(2);
  });

  it("RAB berubah: aktivasi ditahan; jadwal pekerjaan terhapus tetap tersimpan sampai dibuang", async () => {
    // Hapus satu pekerjaan (I.2) dari RAB.
    const removed = await saveRab(
      "tl",
      projects.a,
      SAMPLE_ROWS.filter((_, i) => i !== 2),
    );
    expect(removed.error).toBeNull();
    const after = await targets(projects.a);
    expect(after).toHaveLength(16);
    const issues = await client("tl").rpc("get_activation_issues", {
      p_project: projects.a,
    });
    expect(issues.data).toEqual(
      expect.arrayContaining([
        "RAB berubah setelah jadwal disimpan: tinjau lalu simpan jadwal.",
        "2 isian jadwal milik pekerjaan yang dihapus dari RAB.",
      ]),
    );
    // Simpan ulang membawa jadwal lama (untuk ditinjau) diizinkan apa adanya.
    const known = new Set((await savedRows(projects.a)).map((r) => r.id));
    const all: Record<string, Record<string, string>> = {};
    for (const t of after)
      (all[t.work_item_id] ??= {})[String(t.week)] = t.proportion.replace(
        /\.?0+$/,
        "",
      );
    const carry = await saveSchedule("tl", projects.a, 2, all);
    expect(carry.error).toBeNull();
    // Mengubah jadwal pekerjaan yang sudah dihapus tidak diizinkan.
    const orphan = after.find((t) => !known.has(t.work_item_id))!;
    const edited = await saveSchedule("tl", projects.a, 3, {
      ...all,
      [orphan.work_item_id]: { "1": "100" },
    });
    expect(edited.error?.message).toContain("tidak ada di RAB");
    // Dibuang: hanya pekerjaan yang masih ada.
    const kept = Object.fromEntries(
      Object.entries(all).filter(([k]) => known.has(k)),
    );
    const dropped = await saveSchedule("tl", projects.a, 3, kept);
    expect(dropped.error).toBeNull();
    expect(await targets(projects.a)).toHaveLength(14);
    // RAB dikembalikan, jadwal diimpor ulang dari TS.
    expect((await saveRab("tl", projects.a)).error).toBeNull();
    const p = await tsPayload(projects.a);
    const re = await saveSchedule("tl", projects.a, 4, p.targets, {
      basis: p.basis,
    });
    expect(re.error).toBeNull();
  });

  it("PR-06: aktivasi ditolak bila identitas atau jadwal belum lengkap, lalu kontrak dan jadwal terakhir dibekukan utuh", async () => {
    // Satu pekerjaan dikurangi menjadi 95%: aktivasi ditolak dengan daftar masalah.
    const rows = await savedRows(projects.a);
    const p = await tsPayload(projects.a);
    const item = rows.find((r) => r.kind === "item")!;
    const partial = { ...p.targets, [item.id]: { "1": "95" } };
    expect((await saveSchedule("tl", projects.a, 5, partial)).error).toBeNull();
    const activate = () =>
      client("admin").rpc("set_project_status", {
        p_project: projects.a,
        p_status: "aktif",
        p_reason: "",
        p_operation_id: randomUUID(),
      });
    const denied = await activate();
    expect(denied.error?.code).toBe("23514");
    expect(denied.error?.message).toBe(
      "Proyek belum dapat diaktifkan: Lengkapi identitas kontrak: Lokasi, Tahun anggaran, Instansi, Konsultan, Kontraktor, Nomor kontrak, Tanggal kontrak, Tarif PPN, Nilai kontrak awal. 1 pekerjaan belum dijadwalkan tepat 100% (I.1).",
    );
    expect((await version(projects.a)).status).toBe("draf");

    // PR-01: draf identitas boleh disimpan belum lengkap, tetapi tetap menahan aktivasi.
    const identity = {
      location: "Kabupaten Uji",
      fiscal_year: "2027",
      agency: "Dinas Uji",
      consultant: "Konsultan Uji",
      contractor: "Kontraktor Uji",
      document_number: "UJI/JDW/001",
      document_date: "2026-12-20",
      start_date: START,
      end_date: END,
      tax_rate: "11",
      official_value: "500000000",
    };
    const saveIdentity = (rev: number, values: Record<string, string>) =>
      client("tl").rpc("save_contract_identity", {
        p_project: projects.a,
        p_expected_revision: rev,
        p_operation_id: randomUUID(),
        p_identity: values,
      });
    const draft = await saveIdentity(0, { ...identity, official_value: "" });
    expect(draft.error).toBeNull();
    expect(
      (
        await client("tl").rpc("get_activation_issues", {
          p_project: projects.a,
        })
      ).data,
    ).toContain("Lengkapi identitas kontrak: Nilai kontrak awal.");
    expect((await saveIdentity(1, identity)).error).toBeNull();

    // Jadwal terakhir berbeda dari TS (I.1 = 40/50/10): aktivasi membekukan
    // seluruh target mingguan terakhir apa adanya, tidak dari impor.
    const last = {
      ...p.targets,
      [item.id]: { "1": "40", "2": "50", "3": "10" },
    };
    expect(
      (await saveSchedule("tl", projects.a, 6, last, { basis: p.basis })).error,
    ).toBeNull();
    const beforeActivation = await targets(projects.a);
    expect(beforeActivation).toHaveLength(17);
    const ok = await activate();
    expect(ok.error).toBeNull();
    const v = await version(projects.a);
    expect(v.status).toBe("aktif");
    expect(v.activated_at).not.toBeNull();
    const pl = await plan(projects.a);
    expect(pl).toMatchObject({ status: "acuan", revision: 7 });
    expect(pl.frozen_at).not.toBeNull();
    expect(await targets(projects.a)).toEqual(beforeActivation);
    const audit = await admin
      .from("audit_events")
      .select("changes")
      .eq("project_id", projects.a)
      .eq("operation", "contract.baseline")
      .single();
    expect(audit.data?.changes).toMatchObject({
      version_no: 1,
      plan_revision: 7,
      weeks: 8,
      items: 8,
    });

    // Acuan tetap: aplikasi maupun peran layanan tidak dapat mengubahnya.
    const save = await saveSchedule("tl", projects.a, 7, p.targets);
    expect(save.error?.code).toBe("55000");
    const rab = await saveRab("tl", projects.a);
    expect(rab.error?.code).toBe("55000");
    const svcTargets = await admin
      .from("plan_targets")
      .update({ proportion: 1 })
      .eq("project_id", projects.a);
    expect(svcTargets.error?.code).toBe("55000");
    expect(svcTargets.error?.message).toContain("acuan tetap");
    const svcItems = await admin
      .from("item_versions")
      .update({ description: "Ubah" })
      .eq("project_id", projects.a);
    expect(svcItems.error?.code).toBe("55000");
    const svcVersion = await admin
      .from("contract_versions")
      .update({ end_date: "2027-03-31" })
      .eq("project_id", projects.a);
    expect(svcVersion.error?.code).toBe("55000");
    const svcPlan = await admin
      .from("plans")
      .update({ status: "draf", frozen_at: null })
      .eq("project_id", projects.a);
    expect(svcPlan.error?.code).toBe("55000");
    expect(await targets(projects.a)).toEqual(beforeActivation);
    const issues = await client("tl").rpc("get_activation_issues", {
      p_project: projects.a,
    });
    expect(issues.data).toEqual([]);
  });

  it("proyek dengan acuan tetap tetap dapat dihapus peran layanan (cascade bersih)", async () => {
    const tmp = await createProject(admin, `TS-C-${tag}`, "Proyek Jadwal C");
    const pic = await createUser(admin, mail("pic-c"), "PIC Proyek C");
    try {
      await addMember(admin, {
        project_id: tmp,
        user_id: pic,
        role: "inspector",
        is_pic: true,
        active_from: wibDate(-1),
      });
      await prepareActivation(admin, tmp);
      const act = await admin
        .from("projects")
        .update({ status: "aktif" })
        .eq("id", tmp);
      expect(act.error).toBeNull();
      const pl = await admin
        .from("plans")
        .select("status")
        .eq("project_id", tmp)
        .single();
      expect(pl.data?.status).toBe("acuan");
      const del = await admin.from("projects").delete().eq("id", tmp);
      expect(del.error).toBeNull();
      const { count } = await admin
        .from("plan_targets")
        .select("plan_id", { count: "exact", head: true })
        .eq("project_id", tmp);
      expect(count).toBe(0);
    } finally {
      await cleanup(admin, [tmp], [pic]);
    }
  });
});
