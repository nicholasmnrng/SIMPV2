/**
 * Regresi otorisasi impor (T04, dipakai ulang T05): pratinjau dan simpan impor
 * RAB maupun TS hanya untuk Administrator atau Team Leader aktif proyek
 * terkait. Diuji terhadap fungsi is_admin/has_project_role di Supabase lokal.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  addMember,
  cleanup,
  createProject,
  createUser,
  type Db,
  runTag,
  serviceClient,
  signedInClient,
  wibDate,
} from "@/shared/supabase/test-support";

vi.mock("server-only", () => ({}));
const { canImport, importAccessMessage } = await import("./upload");

const admin = serviceClient();

describe("hak impor Excel per proyek", () => {
  const tag = runTag();
  const mail = (who: string) => `${who}.${tag.toLowerCase()}@uji.simp.local`;
  const ids: Record<string, string> = {};
  const clients: Record<string, Db> = {};
  const projects = { a: "", b: "" };
  const people = [
    "admin",
    "tl",
    "tlEnded",
    "tlFuture",
    "inspector",
    "engineer",
    "owner",
    "tlb",
  ] as const;

  beforeAll(async () => {
    for (const key of people)
      ids[key] = await createUser(admin, mail(key), `Uji ${key}`);
    await admin
      .from("profiles")
      .update({ is_admin: true })
      .eq("id", ids.admin!);
    projects.a = await createProject(admin, `IMP-A-${tag}`, "Impor A");
    projects.b = await createProject(admin, `IMP-B-${tag}`, "Impor B");
    const add = (
      project: string,
      who: string,
      role: "team_leader" | "inspector" | "engineer" | "owner",
      from = wibDate(-30),
      until: string | null = null,
    ) =>
      addMember(admin, {
        project_id: project,
        user_id: ids[who]!,
        role,
        is_pic: false,
        active_from: from,
        active_until: until,
      });
    await add(projects.a, "tl", "team_leader");
    await add(projects.a, "tlEnded", "team_leader", wibDate(-30), wibDate(-1));
    await add(projects.a, "tlFuture", "team_leader", wibDate(5));
    await add(projects.a, "inspector", "inspector");
    await add(projects.a, "engineer", "engineer");
    await add(projects.a, "owner", "owner");
    await add(projects.b, "tlb", "team_leader");
    for (const key of people) clients[key] = await signedInClient(mail(key));
  });

  afterAll(async () => {
    await cleanup(admin, [projects.a, projects.b], Object.values(ids));
  });

  it("Administrator dan Team Leader aktif proyek ini diizinkan", async () => {
    for (const who of ["admin", "tl"]) {
      const allowed = await canImport(clients[who]!, projects.a);
      expect(allowed, who).toBe(true);
      expect(importAccessMessage(allowed, "RAB")).toBeNull();
    }
  });

  it("peran lain, Team Leader nonaktif dan Team Leader proyek lain ditolak", async () => {
    for (const who of [
      "tlEnded",
      "tlFuture",
      "inspector",
      "engineer",
      "owner",
      "tlb",
    ]) {
      const allowed = await canImport(clients[who]!, projects.a);
      expect(allowed, who).toBe(false);
      expect(importAccessMessage(allowed, "jadwal")).toBe(
        "Hanya Administrator atau Team Leader proyek ini yang dapat mengimpor jadwal.",
      );
    }
  });
});
