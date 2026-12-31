import { describe, expect, it } from "vitest";
import {
  generalNav,
  type NavAccount,
  projectAt,
  projectNav,
  roleText,
  sectionTitle,
} from "./work-nav";

const INTERNAL = [
  "Dashboard",
  "Identitas kontrak",
  "RAB",
  "Jadwal",
  "CCO & Addendum",
  "Laporan",
  "Dokumen",
];
type Role = NavAccount["projects"][number]["roles"][number]["role"];
const roles = (...r: Role[]) => r.map((role) => ({ role, isPic: false }));
const labels = (isAdmin: boolean, ...r: Role[]) =>
  projectNav(isAdmin, roles(...r)).map((i) => i.label);

describe("menu proyek menurut hak akses (UX-03)", () => {
  it("Administrator dan Team Leader mengelola tim", () => {
    expect(labels(true)).toEqual([...INTERNAL, "Tim proyek"]);
    expect(labels(false, "team_leader")).toEqual([...INTERNAL, "Tim proyek"]);
  });
  it("Inspector dan Engineer tanpa Tim proyek", () => {
    expect(labels(false, "inspector")).toEqual(INTERNAL);
    expect(labels(false, "engineer")).toEqual(INTERNAL);
  });
  it("Owner dan anggota tanpa peran aktif hanya hasil resmi", () => {
    const owner = ["Ringkasan resmi", "Laporan", "Dokumen"];
    expect(labels(false, "owner")).toEqual(owner);
    expect(labels(false)).toEqual(owner);
  });
  it("menu Administrator tidak tampil untuk pengguna lain", () => {
    expect(generalNav(false).map((i) => i.label)).toEqual(["Proyek saya"]);
    expect(generalNav(true)).toHaveLength(3);
  });
});

describe("bagian yang sedang dibuka", () => {
  const account: NavAccount = {
    fullName: "Rina",
    isAdmin: false,
    projects: [
      {
        code: "P-1",
        name: "Satu",
        roles: [{ role: "inspector", isPic: true }],
      },
      { code: "P-10", name: "Sepuluh", roles: roles("team_leader") },
    ],
  };
  it("kode proyek dicocokkan utuh", () => {
    expect(projectAt(account, "/akun/proyek/P-10/rab")?.code).toBe("P-10");
    expect(projectAt(account, "/akun/proyek/P-1")?.code).toBe("P-1");
    expect(projectAt(account, "/akun/proyek/baru")).toBeNull();
  });
  it("judul mengikuti halaman dan subhalamannya", () => {
    const at = (p: string) => sectionTitle(account, p);
    expect(at("/akun/proyek/P-10/laporan/mingguan/2")).toBe("Laporan");
    expect(at("/akun/proyek/P-10")).toBe("Tim proyek");
    expect(at("/akun")).toBe("Proyek saya");
    expect(at("/akun/notifikasi")).toBe("Notifikasi");
    expect(at("/akun/proyek/TIDAK-ADA/rab")).toBe("");
  });
  it("peran di kaki menu mengikuti proyek", () => {
    expect(roleText(false, account.projects[0] ?? null)).toBe(
      "Inspector (PIC)",
    );
    expect(roleText(true, null)).toBe("Administrator");
  });
});
