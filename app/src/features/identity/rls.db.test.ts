/**
 * T02 • Hak akses per proyek pada Supabase lokal (DATABASE.md: uji tiap peran
 * pada dua proyek sintetis termasuk Owner dan keanggotaan kedaluwarsa).
 * Jalankan: npm run test:db (reset database lalu tes).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  addMember,
  anonClient,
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

it("migrasi dari nol: tabel bisnis kosong sebelum data uji dimuat", async () => {
  for (const table of ["profiles", "projects", "project_members"] as const) {
    const { count, error } = await admin
      .from(table)
      .select("*", { count: "exact", head: true });
    expect(error).toBeNull();
    expect(count, table).toBe(0);
  }
});

describe("hak akses per proyek", () => {
  const tag = runTag();
  const mail = (who: string) => `${who}.${tag.toLowerCase()}@uji.simp.local`;
  const ids: Record<string, string> = {};
  const projects = { a: "", b: "" };
  const clients: Record<string, Db> = {};
  const people = [
    ["admin", "Admin Uji"],
    ["tl", "Team Leader Uji"],
    ["pic", "Inspector PIC Uji"],
    ["engineer", "Engineer Uji"],
    ["owner", "Owner Uji"],
    ["expired", "Inspector Lama Uji"],
    ["multi", "Inspector Dua Proyek Uji"],
    ["outsider", "Tanpa Penugasan Uji"],
  ] as const;

  beforeAll(async () => {
    for (const [key, name] of people)
      ids[key] = await createUser(admin, mail(key), name);
    const { error } = await admin
      .from("profiles")
      .update({ is_admin: true })
      .eq("id", ids.admin ?? "");
    if (error) throw new Error(error.message);

    projects.a = await createProject(admin, `UJI-A-${tag}`, "Proyek Uji A");
    projects.b = await createProject(admin, `UJI-B-${tag}`, "Proyek Uji B");
    const start = wibDate(-30);
    const member = (
      project: string,
      who: string,
      role: "team_leader" | "inspector" | "engineer" | "owner",
      extra: { is_pic?: boolean; active_until?: string } = {},
    ) =>
      addMember(admin, {
        project_id: project,
        user_id: ids[who] ?? "",
        role,
        active_from: start,
        ...extra,
      });
    await member(projects.a, "tl", "team_leader");
    await member(projects.a, "pic", "inspector", { is_pic: true });
    await member(projects.a, "engineer", "engineer");
    await member(projects.a, "owner", "owner");
    await member(projects.a, "expired", "inspector", {
      active_until: wibDate(-1),
    });
    await member(projects.a, "multi", "engineer");
    await member(projects.b, "multi", "inspector", { is_pic: true });

    for (const [key] of people) clients[key] = await signedInClient(mail(key));
  });

  afterAll(async () => {
    await cleanup(admin, [projects.a, projects.b], Object.values(ids));
  });

  const client = (key: string): Db => {
    const c = clients[key];
    if (!c) throw new Error(`klien ${key} belum siap`);
    return c;
  };
  const visibleCodes = async (key: string) => {
    const { data, error } = await client(key).from("projects").select("code");
    expect(error).toBeNull();
    return (data ?? []).map((p) => p.code).sort();
  };
  const A = () => `UJI-A-${tag}`;
  const B = () => `UJI-B-${tag}`;

  it("profil dibuat otomatis untuk setiap akun Auth", async () => {
    const { data } = await admin
      .from("profiles")
      .select("id, full_name, is_admin")
      .in("id", Object.values(ids));
    expect(data).toHaveLength(people.length);
    expect(data?.find((p) => p.id === ids.owner)?.full_name).toBe("Owner Uji");
  });

  it("tanpa masuk (anon) tidak dapat membaca tabel", async () => {
    const anon = anonClient();
    for (const table of ["profiles", "projects", "project_members"] as const) {
      const { data, error } = await anon.from(table).select("*");
      expect(error?.code, table).toBe("42501");
      expect(data).toBeNull();
    }
  });

  it("setiap peran hanya melihat proyek dengan penugasan aktif", async () => {
    expect(await visibleCodes("admin")).toEqual([A(), B()]);
    expect(await visibleCodes("tl")).toEqual([A()]);
    expect(await visibleCodes("pic")).toEqual([A()]);
    expect(await visibleCodes("engineer")).toEqual([A()]);
    expect(await visibleCodes("owner")).toEqual([A()]);
    expect(await visibleCodes("multi")).toEqual([A(), B()]);
    expect(await visibleCodes("expired")).toEqual([]);
    expect(await visibleCodes("outsider")).toEqual([]);
  });

  it("tim proyek terlihat oleh anggota; Owner hanya melihat keanggotaannya sendiri", async () => {
    const membersOf = async (key: string) => {
      const { data, error } = await client(key)
        .from("project_members")
        .select("user_id")
        .eq("project_id", projects.a);
      expect(error).toBeNull();
      return data ?? [];
    };
    expect(await membersOf("tl")).toHaveLength(6);
    expect(await membersOf("pic")).toHaveLength(6);
    expect(await membersOf("owner")).toEqual([{ user_id: ids.owner }]);
    // Keanggotaan kedaluwarsa: hanya riwayat miliknya sendiri, tanpa tim.
    expect(await membersOf("expired")).toEqual([{ user_id: ids.expired }]);
    expect(await membersOf("outsider")).toEqual([]);
    // Anggota proyek A tidak melihat tim proyek B.
    const { data } = await client("tl")
      .from("project_members")
      .select("user_id")
      .eq("project_id", projects.b);
    expect(data).toEqual([]);
  });

  it("profil rekan terlihat oleh tim, tidak oleh Owner atau orang luar", async () => {
    const names = async (key: string) => {
      const { data } = await client(key)
        .from("profiles")
        .select("full_name")
        .in("id", Object.values(ids));
      return (data ?? []).map((p) => p.full_name).sort();
    };
    expect(await names("pic")).toContain("Owner Uji");
    expect(await names("pic")).not.toContain("Tanpa Penugasan Uji");
    expect(await names("owner")).toEqual(["Owner Uji"]);
    expect(await names("outsider")).toEqual(["Tanpa Penugasan Uji"]);
    expect(await names("admin")).toHaveLength(people.length);
  });

  it("pengguna mengubah nama sendiri, tetapi tidak dapat menjadi Administrator", async () => {
    const own = await client("pic")
      .from("profiles")
      .update({ full_name: "Inspector PIC Uji (ubah)" })
      .eq("id", ids.pic ?? "")
      .select("full_name");
    expect(own.error).toBeNull();
    expect(own.data).toEqual([{ full_name: "Inspector PIC Uji (ubah)" }]);

    const escalate = await client("pic")
      .from("profiles")
      .update({ is_admin: true })
      .eq("id", ids.pic ?? "");
    expect(escalate.error?.code).toBe("42501");

    const other = await client("pic")
      .from("profiles")
      .update({ full_name: "Diubah orang lain" })
      .eq("id", ids.tl ?? "")
      .select("id");
    expect(other.data).toEqual([]);
  });

  it("hanya Administrator yang membuat dan mengubah proyek", async () => {
    const byTl = await client("tl")
      .from("projects")
      .insert({ code: `UJI-C-${tag}`, name: "Tidak boleh" });
    expect(byTl.error?.code).toBe("42501");

    const rename = await client("tl")
      .from("projects")
      .update({ name: "Diubah TL" })
      .eq("id", projects.a)
      .select("id");
    expect(rename.data).toEqual([]);

    const byAdmin = await client("admin")
      .from("projects")
      .update({ name: "Proyek Uji A (admin)" })
      .eq("id", projects.a)
      .select("name");
    expect(byAdmin.error).toBeNull();
    expect(byAdmin.data).toEqual([{ name: "Proyek Uji A (admin)" }]);
  });

  it("Team Leader menugaskan Inspector/Engineer di proyeknya, bukan Owner atau proyek lain", async () => {
    const insp = await client("tl")
      .from("project_members")
      .insert({
        project_id: projects.a,
        user_id: ids.outsider ?? "",
        role: "inspector",
        active_from: wibDate(),
      })
      .select("id");
    expect(insp.error).toBeNull();

    const owner = await client("tl")
      .from("project_members")
      .insert({
        project_id: projects.a,
        user_id: ids.admin ?? "",
        role: "owner",
        active_from: wibDate(),
      });
    expect(owner.error?.code).toBe("42501");

    const otherProject = await client("tl")
      .from("project_members")
      .insert({
        project_id: projects.b,
        user_id: ids.outsider ?? "",
        role: "inspector",
        active_from: wibDate(),
      });
    expect(otherProject.error?.code).toBe("42501");

    for (const key of ["pic", "engineer", "owner"]) {
      const r = await client(key)
        .from("project_members")
        .insert({
          project_id: projects.a,
          user_id: ids.admin ?? "",
          role: "engineer",
          active_from: wibDate(),
        });
      expect(r.error?.code, key).toBe("42501");
    }
    // Penugasan baru langsung memberi akses.
    expect(await visibleCodes("outsider")).toEqual([A()]);
  });

  it("periode PIC tidak tumpang tindih dan PIC harus Inspector", async () => {
    const overlap = await admin.from("project_members").insert({
      project_id: projects.a,
      user_id: ids.engineer ?? "",
      role: "inspector",
      is_pic: true,
      active_from: wibDate(10),
    });
    // Engineer sudah aktif di proyek A (tumpang tindih keanggotaan) dan PIC sudah ada.
    expect(overlap.error?.code).toBe("23P01");

    const notInspector = await admin.from("project_members").insert({
      project_id: projects.b,
      user_id: ids.tl ?? "",
      role: "engineer",
      is_pic: true,
      active_from: wibDate(),
    });
    expect(notInspector.error?.code).toBe("23514");

    const badPeriod = await admin.from("project_members").insert({
      project_id: projects.b,
      user_id: ids.tl ?? "",
      role: "team_leader",
      active_from: wibDate(),
      active_until: wibDate(-1),
    });
    expect(badPeriod.error?.code).toBe("23514");
  });

  it("aktivasi proyek mensyaratkan tepat satu PIC aktif", async () => {
    const empty = await createProject(admin, `UJI-D-${tag}`, "Tanpa PIC");
    try {
      const fail = await admin
        .from("projects")
        .update({ status: "aktif" })
        .eq("id", empty);
      expect(fail.error?.code).toBe("23514");
      expect(fail.error?.message).toContain("tepat satu PIC aktif");

      await prepareActivation(admin, projects.a);
      const ok = await admin
        .from("projects")
        .update({ status: "aktif" })
        .eq("id", projects.a)
        .select("status");
      expect(ok.error).toBeNull();
      expect(ok.data).toEqual([{ status: "aktif" }]);
    } finally {
      await cleanup(admin, [empty], []);
    }
  });
});
