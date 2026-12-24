import { beforeEach, describe, expect, it, vi } from "vitest";

/*
 * Hak pratinjau impor di server: hanya Administrator atau Team Leader aktif
 * pada proyek terkait. Berkas tidak dibaca bila hak ditolak.
 */

const rpc = vi.fn();
const getUser = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("@/shared/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ rpc, auth: { getUser } }),
}));

const { previewRabImport } = await import("./actions");

const PROJECT = "11111111-2222-4333-8444-555555555555";
const NO_FILE = "Pilih berkas Excel (.xlsx).";
const FORBIDDEN =
  "Hanya Administrator atau Team Leader proyek ini yang dapat mengimpor RAB.";

function form(projectId: string | null = PROJECT): FormData {
  const fd = new FormData();
  if (projectId != null) fd.set("projectId", projectId);
  return fd; // tanpa berkas: lolos hak = sampai ke pemeriksaan berkas
}

function roles(admin: boolean, teamLeader: boolean) {
  rpc.mockImplementation(async (name: string) =>
    name === "is_admin"
      ? { data: admin, error: null }
      : { data: teamLeader, error: null },
  );
}

beforeEach(() => {
  rpc.mockReset();
  getUser.mockReset();
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
});

describe("previewRabImport: hak akses", () => {
  it("menolak tanpa ID proyek yang sah", async () => {
    for (const id of [null, "bukan-uuid"])
      expect(await previewRabImport(form(id))).toEqual({
        status: "error",
        message: "Muat ulang halaman.",
      });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("menolak pengguna yang belum masuk", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    expect(await previewRabImport(form())).toEqual({
      status: "error",
      message: "Sesi berakhir. Masuk kembali.",
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("menolak anggota non-TL atau TL nonaktif sebelum membaca berkas", async () => {
    roles(false, false);
    expect(await previewRabImport(form())).toEqual({
      status: "error",
      message: FORBIDDEN,
    });
    expect(rpc).toHaveBeenCalledWith("has_project_role", {
      p_project: PROJECT,
      p_roles: ["team_leader"],
    });
  });

  it("mengizinkan Administrator tanpa cek peran proyek", async () => {
    roles(true, false);
    expect(await previewRabImport(form())).toEqual({
      status: "error",
      message: NO_FILE,
    });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("mengizinkan Team Leader aktif pada proyek ini", async () => {
    roles(false, true);
    expect(await previewRabImport(form())).toEqual({
      status: "error",
      message: NO_FILE,
    });
  });

  it("gagal tertutup bila hak tidak dapat diperiksa", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "PGRST000" } });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await previewRabImport(form());
    expect(res).toEqual({
      status: "error",
      message: "Hak akses belum dapat diperiksa. Coba lagi.",
    });
  });
});
