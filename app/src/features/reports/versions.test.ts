import { describe, expect, it } from "vitest";
import { currentVersion, type ReportVersion, versionState } from "./versions";

const v = (no: number, patch: Partial<ReportVersion> = {}): ReportVersion => ({
  id: `v${no}`,
  no,
  status: "disetujui",
  closedAs: null,
  closedReason: null,
  inUse: false,
  reason: null,
  submittedAt: null,
  submittedBy: null,
  decidedAt: null,
  decidedBy: null,
  selfApprovalReason: null,
  ...patch,
});

describe("versi laporan (LH-11)", () => {
  it("revisi terbuka didahulukan dari versi disetujui", () => {
    expect(currentVersion([v(0), v(1, { status: "draf" })])?.no).toBe(1);
  });

  it("versi dikembalikan dan dibatalkan dilewati", () => {
    const list = [
      v(3, { status: "perlu-revisi", closedAs: "dibatalkan" }),
      v(2, { status: "perlu-revisi", closedAs: "dikembalikan" }),
      v(1),
      v(0),
    ];
    expect(currentVersion(list)?.no).toBe(1);
    expect(currentVersion([])).toBeUndefined();
  });

  it("membedakan versi yang dipakai rekap dari yang sudah diganti", () => {
    expect(versionState(v(1, { inUse: true }))).toContain("dipakai di rekap");
    expect(versionState(v(0))).toContain("sudah diganti");
  });
});
