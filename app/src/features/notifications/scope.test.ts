import { describe, expect, it } from "vitest";
import type { AccountProject } from "@/features/identity/account";
import { notificationScope } from "./scope";

type Role = AccountProject["roles"][number];
const as = (roles: Role[], status: AccountProject["status"] = "aktif") =>
  notificationScope({ status, roles });

describe("LH-12: notifikasi sesuai peran", () => {
  it("PIC: laporan dan revisi, bukan antrean persetujuan", () => {
    expect(as([{ role: "inspector", isPic: true }])).toEqual({
      toFill: true,
      toRevise: true,
      toApprove: false,
    });
  });
  it("Team Leader: antrean persetujuan saja", () => {
    expect(as([{ role: "team_leader", isPic: false }])).toEqual({
      toFill: false,
      toRevise: false,
      toApprove: true,
    });
  });
  it("Owner, Engineer, Inspector bukan PIC dan tanpa peran: tidak ada", () => {
    for (const role of ["owner", "engineer", "inspector"] as const)
      expect(as([{ role, isPic: false }])).toBeNull();
    expect(as([])).toBeNull();
  });
  it("proyek draf atau arsip tidak mengirim notifikasi", () => {
    expect(as([{ role: "inspector", isPic: true }], "arsip")).toBeNull();
    expect(as([{ role: "inspector", isPic: true }], "draf")).toBeNull();
  });
});
