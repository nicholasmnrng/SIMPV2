/**
 * T03 • Pergantian PIC, penugasan dan arsip pada Supabase lokal
 * (PRD 03 AK-01/AK-02, U03; DATABASE.md: transaksi, pemeriksaan versi, ID operasi).
 * Jalankan: npm run test:db (reset database lalu tes).
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  addMember,
  cleanup,
  createProject,
  createUser,
  type Db,
  runTag,
  prepareActivation,
  serviceClient,
  signedInClient,
  wibDate,
} from "@/shared/supabase/test-support";

const admin = serviceClient();

describe("tim proyek: PIC, penugasan dan arsip", () => {
  const tag = runTag();
  const mail = (who: string) => `${who}.${tag.toLowerCase()}@uji.simp.local`;
  const ids: Record<string, string> = {};
  const projects = { a: "", b: "" };
  const clients: Record<string, Db> = {};
  const people = [
    ["admin", "Admin Uji"],
    ["tl", "Rina Team Leader"],
    ["ani", "Ani Inspector"],
    ["budi", "Budi Inspector"],
    ["engineer", "Eko Engineer"],
    ["owner", "Oka Owner"],
    ["tlb", "Team Leader Proyek B"],
    ["baru", "Citra Calon Anggota"],
  ] as const;
  const today = wibDate();
  const start = wibDate(-30);

  beforeAll(async () => {
    for (const [key, name] of people)
      ids[key] = await createUser(admin, mail(key), name);
    const { error } = await admin
      .from("profiles")
      .update({ is_admin: true })
      .eq("id", id("admin"));
    if (error) throw new Error(error.message);

    projects.a = await createProject(admin, `TIM-A-${tag}`, "Proyek Tim A");
    projects.b = await createProject(admin, `TIM-B-${tag}`, "Proyek Tim B");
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
    await member(projects.a, "budi", "inspector");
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
  const membersOf = async (who: string) => {
    const { data, error } = await admin
      .from("project_members")
      .select("id, role, is_pic, active_from, active_until")
      .eq("project_id", projects.a)
      .eq("user_id", id(who))
      .order("active_from")
      .order("created_at");
    expect(error).toBeNull();
    return data ?? [];
  };
  const currentPic = async () => {
    const { data } = await admin
      .from("project_members")
      .select("id, user_id")
      .eq("project_id", projects.a)
      .eq("is_pic", true)
      .lte("active_from", today)
      .or(`active_until.is.null,active_until.gte.${today}`);
    expect(data).toHaveLength(1);
    const pic = data?.[0];
    if (!pic) throw new Error("PIC aktif tidak ada");
    return pic;
  };
  const transfer = (
    who: string,
    args: Partial<{
      p_new_user: string;
      p_start: string;
      p_reason: string;
      p_expected_member: string;
      p_operation_id: string;
      p_keep_previous: boolean;
    }>,
  ) =>
    client(who).rpc("transfer_pic", {
      p_project: projects.a,
      p_new_user: id("budi"),
      p_start: today,
      p_reason: "Ani cuti panjang",
      p_operation_id: randomUUID(),
      ...args,
    });
  const setStatus = (
    who: string,
    status: "draf" | "aktif" | "arsip",
    reason = "",
    project = projects.a,
  ) =>
    client(who).rpc("set_project_status", {
      p_project: project,
      p_status: status,
      p_reason: reason,
      p_operation_id: randomUUID(),
    });

  it("status proyek hanya diubah Administrator lewat fungsi; aktivasi memerlukan satu PIC", async () => {
    const direct = await client("admin")
      .from("projects")
      .update({ status: "aktif" })
      .eq("id", projects.a);
    expect(direct.error?.code).toBe("42501");

    const byTl = await setStatus("tl", "aktif");
    expect(byTl.error?.code).toBe("42501");

    const noPic = await setStatus("admin", "aktif", "", projects.b);
    expect(noPic.error?.code).toBe("23514");

    // Syarat kontrak PR-06 dilengkapi; yang diuji di sini hak dan PIC.
    await prepareActivation(admin, projects.a);
    const ok = await setStatus("admin", "aktif");
    expect(ok.error).toBeNull();
    expect(ok.data).toBe("aktif");

    const back = await setStatus("admin", "draf", "kembali ke draf");
    expect(back.error?.code).toBe("22023");
  });

  it("Administrator dan Team Leader melihat daftar orang yang dapat ditugaskan", async () => {
    const { data, error } = await client("tl").rpc("list_assignable_people", {
      p_project: projects.a,
    });
    expect(error).toBeNull();
    expect(data?.map((p) => p.full_name)).toContain("Citra Calon Anggota");
    for (const key of ["ani", "owner", "tlb"]) {
      const r = await client(key).rpc("list_assignable_people", {
        p_project: projects.a,
      });
      expect(r.error?.code, key).toBe("42501");
    }
  });

  it("pergantian PIC ditolak tanpa hak, alasan, tanggal sah atau peran Inspector", async () => {
    const pic = await currentPic();
    for (const key of ["ani", "budi", "engineer", "owner", "tlb"]) {
      const r = await transfer(key, { p_expected_member: pic.id });
      expect(r.error?.code, key).toBe("42501");
    }
    const noReason = await transfer("tl", {
      p_expected_member: pic.id,
      p_reason: "  ",
    });
    expect(noReason.error?.code).toBe("22023");
    const past = await transfer("tl", {
      p_expected_member: pic.id,
      p_start: wibDate(-1),
    });
    expect(past.error?.code).toBe("22023");
    const engineer = await transfer("tl", {
      p_expected_member: pic.id,
      p_new_user: id("engineer"),
    });
    expect(engineer.error?.code).toBe("22023");
    expect(engineer.error?.message).toContain("PIC harus Inspector");
    // PIC tidak dapat dipindah lewat penulisan langsung di proyek aktif.
    const direct = await client("tl")
      .from("project_members")
      .update({ active_until: today })
      .eq("id", pic.id);
    expect(direct.error?.code).toBe("22023");
    const directInsert = await client("tl")
      .from("project_members")
      .insert({
        project_id: projects.a,
        user_id: id("baru"),
        role: "inspector",
        is_pic: true,
        active_from: wibDate(5),
      });
    expect(directInsert.error?.code).toBe("22023");
    expect((await currentPic()).user_id).toBe(id("ani"));
  });

  it("AK-01: Team Leader mengganti PIC dalam satu transaksi; riwayat dan PIC lama tetap tercatat", async () => {
    const pic = await currentPic();
    const operation = randomUUID();
    const r = await transfer("tl", {
      p_expected_member: pic.id,
      p_operation_id: operation,
    });
    expect(r.error).toBeNull();
    expect(typeof r.data).toBe("string");

    const now = await currentPic();
    expect(now.user_id).toBe(id("budi"));
    expect(now.id).toBe(r.data);

    // PIC lama: periode PIC ditutup kemarin, lalu lanjut sebagai Inspector.
    expect(await membersOf("ani")).toEqual([
      expect.objectContaining({
        is_pic: true,
        active_from: start,
        active_until: wibDate(-1),
      }),
      expect.objectContaining({
        role: "inspector",
        is_pic: false,
        active_from: today,
        active_until: null,
      }),
    ]);
    // Pengganti: penugasan Inspector sebelumnya ditutup, PIC mulai hari ini.
    expect(await membersOf("budi")).toEqual([
      expect.objectContaining({ is_pic: false, active_until: wibDate(-1) }),
      expect.objectContaining({
        is_pic: true,
        active_from: today,
        active_until: null,
      }),
    ]);

    // Keduanya tetap dapat membuka proyek (pengganti dapat melanjutkan).
    for (const key of ["ani", "budi"]) {
      const { data } = await client(key)
        .from("projects")
        .select("id")
        .eq("id", projects.a);
      expect(data, key).toHaveLength(1);
    }

    // Audit: pelaku, alasan, nama lama/baru; tidak terbaca Owner.
    const { data: events } = await client("tl")
      .from("audit_events")
      .select("operation, reason, actor_id, changes")
      .eq("operation_id", operation);
    expect(events).toEqual([
      expect.objectContaining({
        operation: "team.pic_transfer",
        reason: "Ani cuti panjang",
        actor_id: id("tl"),
        changes: expect.objectContaining({
          previous_name: "Ani Inspector",
          new_name: "Budi Inspector",
          actor_name: "Rina Team Leader",
          keep_previous: true,
          start: today,
        }),
      }),
    ]);
    const ownerView = await client("owner")
      .from("audit_events")
      .select("id")
      .eq("project_id", projects.a);
    expect(ownerView.data).toEqual([]);

    // Permintaan diulang dengan ID operasi sama: hasil sama, tanpa data ganda.
    const again = await transfer("tl", {
      p_expected_member: pic.id,
      p_operation_id: operation,
    });
    expect(again.error).toBeNull();
    expect(again.data).toBe(r.data);
    expect(await membersOf("budi")).toHaveLength(2);
    const { count } = await admin
      .from("audit_events")
      .select("id", { count: "exact", head: true })
      .eq("operation_id", operation);
    expect(count).toBe(1);
  });

  it("versi usang ditolak dengan pesan muat ulang tanpa mengubah data", async () => {
    // Formulir lama masih menganggap Ani sebagai PIC.
    const stale = (await membersOf("ani"))[0];
    const r = await transfer("tl", {
      p_new_user: id("baru"),
      p_expected_member: stale?.id,
    });
    expect(r.error?.code).toBe("40001");
    expect(r.error?.message).toContain("Muat ulang");
    expect((await currentPic()).user_id).toBe(id("budi"));
    expect(await membersOf("baru")).toEqual([]);
  });

  it("pergantian terjadwal: PIC lama bertugas sampai sehari sebelumnya, tanpa melanjutkan", async () => {
    const pic = await currentPic();
    const r = await transfer("admin", {
      p_new_user: id("baru"),
      p_start: wibDate(7),
      p_expected_member: pic.id,
      p_keep_previous: false,
      p_reason: "Rotasi tim",
    });
    expect(r.error).toBeNull();
    expect((await currentPic()).user_id).toBe(id("budi"));
    expect((await membersOf("budi")).at(-1)).toEqual(
      expect.objectContaining({ is_pic: true, active_until: wibDate(6) }),
    );
    expect(await membersOf("baru")).toEqual([
      expect.objectContaining({
        is_pic: true,
        active_from: wibDate(7),
        active_until: null,
      }),
    ]);
  });

  it("penugasan: Team Leader menambah dan mengakhiri, riwayat tidak dihapus atau ditulis ulang", async () => {
    const tl = client("tl");
    const eng = (await membersOf("engineer"))[0];
    if (!eng) throw new Error("engineer tidak ada");

    const yesterday = await tl
      .from("project_members")
      .update({ active_until: wibDate(-1) })
      .eq("id", eng.id);
    expect(yesterday.error?.code).toBe("22023");
    const rewrite = await tl
      .from("project_members")
      .update({ role: "inspector" })
      .eq("id", eng.id);
    expect(rewrite.error?.code).toBe("22023");
    const remove = await tl.from("project_members").delete().eq("id", eng.id);
    expect(remove.error?.code).toBe("22023");

    const end = await tl
      .from("project_members")
      .update({ active_until: today })
      .eq("id", eng.id)
      .select("active_until");
    expect(end.error).toBeNull();
    expect(end.data).toEqual([{ active_until: today }]);
    expect(await membersOf("engineer")).toHaveLength(1);

    // Penugasan yang belum dimulai boleh dibatalkan (dihapus).
    const future = await tl
      .from("project_members")
      .insert({
        project_id: projects.a,
        user_id: id("tlb"),
        role: "engineer",
        active_from: wibDate(3),
      })
      .select("id")
      .single();
    expect(future.error).toBeNull();
    const cancel = await tl
      .from("project_members")
      .delete()
      .eq("id", future.data?.id ?? "")
      .select("id");
    expect(cancel.error).toBeNull();
    expect(cancel.data).toHaveLength(1);

    // Team Leader tidak menugaskan Owner; anggota proyek lain tidak terlihat.
    const owner = await tl.from("project_members").insert({
      project_id: projects.a,
      user_id: id("tlb"),
      role: "owner",
      active_from: today,
    });
    expect(owner.error?.code).toBe("42501");

    const { data: events } = await admin
      .from("audit_events")
      .select("operation, actor_id, changes")
      .eq("project_id", projects.a)
      .eq("actor_id", id("tl"))
      .in("operation", [
        "team.member_changed",
        "team.member_added",
        "team.member_removed",
      ])
      .order("id");
    expect(events?.map((e) => e.operation)).toEqual([
      "team.member_changed",
      "team.member_added",
      "team.member_removed",
    ]);
    expect(events?.[0]).toEqual(
      expect.objectContaining({
        actor_id: id("tl"),
        changes: expect.objectContaining({
          user_name: "Eko Engineer",
          previous_until: null,
          active_until: today,
        }),
      }),
    );
  });

  it("arsip: perlu alasan, proyek hanya dapat dibaca, lalu dapat dipulihkan", async () => {
    const noReason = await setStatus("admin", "arsip");
    expect(noReason.error?.code).toBe("22023");
    const archived = await setStatus("admin", "arsip", "Pekerjaan selesai");
    expect(archived.error).toBeNull();

    // Anggota tetap membaca proyek dan timnya.
    const { data: seen } = await client("budi")
      .from("projects")
      .select("status")
      .eq("id", projects.a);
    expect(seen).toEqual([{ status: "arsip" }]);
    const team = await client("tl")
      .from("project_members")
      .select("id")
      .eq("project_id", projects.a);
    expect(team.data?.length).toBeGreaterThan(5);

    // Semua penulisan ditolak, termasuk oleh Administrator dan peran layanan.
    const pic = await currentPic();
    const checks = [
      await client("tl")
        .from("project_members")
        .insert({
          project_id: projects.a,
          user_id: id("tlb"),
          role: "inspector",
          active_from: wibDate(1),
        }),
      await client("tl")
        .from("project_members")
        .update({ active_until: today })
        .eq("user_id", id("ani"))
        .is("active_until", null),
      await transfer("tl", {
        p_new_user: id("ani"),
        p_start: wibDate(1),
        p_expected_member: pic.id,
      }),
      await client("admin")
        .from("projects")
        .update({ name: "Ubah arsip" })
        .eq("id", projects.a),
      await admin
        .from("projects")
        .update({ name: "Ubah arsip" })
        .eq("id", projects.a),
    ];
    expect(checks.map((c) => c.error?.code)).toEqual(Array(5).fill("55000"));

    const restore = await setStatus("admin", "aktif", "Masa pemeliharaan");
    expect(restore.error).toBeNull();
    const { data: log } = await admin
      .from("audit_events")
      .select("reason, changes")
      .eq("project_id", projects.a)
      .eq("operation", "project.status")
      .order("id");
    expect(log?.map((e) => e.reason)).toEqual([
      null,
      "Pekerjaan selesai",
      "Masa pemeliharaan",
    ]);

    // Proyek arsip tetap dapat dibersihkan dari database uji (cascade).
    expect((await setStatus("admin", "arsip", "Selesai uji")).error).toBeNull();
  });
});
