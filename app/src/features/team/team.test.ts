import { describe, expect, it } from "vitest";
import { parseNewAccount } from "@/features/identity/account-input";
import { membershipState } from "@/features/identity/membership";
import { isIsoDate } from "@/shared/form-state";
import { messageForDbError } from "./db-errors";
import { describeEvent, formatEventTime } from "./history";
import {
  parseEndMember,
  parseNewMember,
  parseNewProject,
  parsePicTransfer,
  parseStatusChange,
  statusNeedsReason,
  TEAM_LEADER_ROLES,
} from "./input";
import { expectedPicFor } from "./pic";

const P = "11111111-1111-4111-8111-111111111111";
const U = "22222222-2222-4222-8222-222222222222";
const OP = "33333333-3333-4333-8333-333333333333";

describe("tanggal dan keadaan penugasan", () => {
  it("isIsoDate hanya menerima tanggal kalender yang ada", () => {
    expect(isIsoDate("2026-12-31")).toBe(true);
    expect(isIsoDate("2027-02-29")).toBe(false);
    expect(isIsoDate("2026-13-01")).toBe(false);
    expect(isIsoDate("31/12/2026")).toBe(false);
    expect(isIsoDate(null)).toBe(false);
  });

  it("membershipState: akan mulai, aktif (inklusif) dan berakhir", () => {
    const m = { active_from: "2026-12-10", active_until: "2026-12-20" };
    expect(membershipState(m, "2026-12-09")).toBe("mendatang");
    expect(membershipState(m, "2026-12-10")).toBe("aktif");
    expect(membershipState(m, "2026-12-20")).toBe("aktif");
    expect(membershipState(m, "2026-12-21")).toBe("berakhir");
  });
});

describe("parseNewProject", () => {
  it("kode dinormalkan ke huruf besar; zona dari daftar", () => {
    expect(
      parseNewProject({
        code: " spam-tmr-27 ",
        name: " SPAM Timur ",
        timezone: "Asia/Makassar",
      }),
    ).toEqual({
      ok: true,
      value: {
        code: "SPAM-TMR-27",
        name: "SPAM Timur",
        timezone: "Asia/Makassar",
      },
    });
  });

  it("menolak kode tidak sah, nama kosong dan zona di luar WIB/WITA/WIT", () => {
    const r = parseNewProject({ code: "-X", name: "", timezone: "UTC" });
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(Object.keys(r.errors).sort()).toEqual([
        "code",
        "name",
        "timezone",
      ]);
  });
});

describe("parseNewMember", () => {
  const base = {
    projectId: P,
    userId: U,
    role: "inspector",
    activeFrom: "2026-12-23",
    activeUntil: "",
  };

  it("tanpa tanggal akhir = penugasan terbuka", () => {
    const r = parseNewMember(base);
    expect(r.ok && r.value.activeUntil).toBeNull();
  });

  it("Team Leader tidak dapat memilih peran Owner atau Team Leader", () => {
    const r = parseNewMember({ ...base, role: "owner" }, TEAM_LEADER_ROLES);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.role).toBe("Pilih peran.");
  });

  it("tanggal akhir sebelum mulai ditolak", () => {
    const r = parseNewMember({ ...base, activeUntil: "2026-12-22" });
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(r.errors.activeUntil).toBe(
        "Tanggal akhir tidak boleh sebelum tanggal mulai.",
      );
  });

  it("id bukan uuid ditolak", () => {
    const r = parseNewMember({ ...base, userId: "1 or 1=1" });
    expect(!r.ok && r.errors.userId).toBe("Pilih orang yang ditugaskan.");
  });
});

describe("parseEndMember", () => {
  it("memerlukan id penugasan dan tanggal terakhir", () => {
    expect(parseEndMember({ memberId: P, activeUntil: "2026-12-23" }).ok).toBe(
      true,
    );
    const r = parseEndMember({ memberId: "x", activeUntil: "" });
    expect(r.ok).toBe(false);
  });
});

describe("parsePicTransfer (AK-01)", () => {
  const base = {
    projectId: P,
    newUserId: U,
    start: "2026-12-23",
    reason: "  Cuti panjang ",
    expectedMemberId: "",
    operationId: OP,
    keepPrevious: "on",
  };

  it("alasan dipangkas; tanpa PIC sebelumnya expected = null", () => {
    expect(parsePicTransfer(base)).toEqual({
      ok: true,
      value: {
        projectId: P,
        newUserId: U,
        start: "2026-12-23",
        reason: "Cuti panjang",
        expectedMemberId: null,
        operationId: OP,
        keepPrevious: true,
      },
    });
  });

  it("kotak PIC lama tidak dicentang = tidak melanjutkan", () => {
    const r = parsePicTransfer({ ...base, keepPrevious: null });
    expect(r.ok && r.value.keepPrevious).toBe(false);
  });

  it("menolak alasan kosong, tanggal salah dan ID operasi hilang", () => {
    const r = parsePicTransfer({
      ...base,
      reason: " ",
      start: "2026-02-30",
      operationId: "",
    });
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(Object.keys(r.errors).sort()).toEqual([
        "operationId",
        "reason",
        "start",
      ]);
  });

  it("expectedPicFor memilih PIC yang berlaku pada tanggal mulai", () => {
    const periods = [
      { id: "lama", active_from: "2026-11-01", active_until: "2026-12-31" },
      { id: "baru", active_from: "2027-01-01", active_until: null },
    ];
    expect(expectedPicFor("2026-12-23", periods)).toBe("lama");
    expect(expectedPicFor("2027-01-05", periods)).toBe("baru");
    expect(expectedPicFor("2026-10-01", periods)).toBeNull();
  });
});

describe("status proyek", () => {
  const input = (status: string, reason = "") => ({
    projectId: P,
    status,
    reason,
    operationId: OP,
  });

  it("arsip dan pemulihan wajib beralasan; aktivasi tidak", () => {
    expect(statusNeedsReason("aktif", "arsip")).toBe(true);
    expect(statusNeedsReason("arsip", "aktif")).toBe(true);
    expect(statusNeedsReason("draf", "aktif")).toBe(false);
    expect(parseStatusChange(input("aktif"), "draf").ok).toBe(true);
    const r = parseStatusChange(input("arsip"), "aktif");
    expect(!r.ok && r.errors.reason).toBe("Isi alasan perubahan status.");
    expect(parseStatusChange(input("arsip", "Selesai"), "aktif").ok).toBe(true);
  });

  it("aktif tidak dapat kembali ke draf", () => {
    const r = parseStatusChange(input("draf", "x"), "aktif");
    expect(!r.ok && r.errors.status).toBe("Perubahan status tidak diizinkan.");
  });
});

describe("messageForDbError", () => {
  it("pesan fungsi SIMP diteruskan, pesan bawaan diganti", () => {
    const fb = "Coba lagi.";
    expect(
      messageForDbError(
        {
          code: "40001",
          message: "Data tim telah berubah. Muat ulang halaman.",
        },
        fb,
      ),
    ).toContain("Muat ulang");
    expect(
      messageForDbError(
        { code: "55000", message: "Proyek diarsipkan hanya dapat dibaca." },
        fb,
      ),
    ).toBe("Proyek diarsipkan hanya dapat dibaca.");
    expect(
      messageForDbError(
        {
          code: "23514",
          message:
            'new row for relation "project_members" violates check constraint "member_period_valid"',
        },
        fb,
      ),
    ).not.toContain("constraint");
    expect(messageForDbError({ code: "42501" }, fb)).toBe(
      "Anda tidak berhak melakukan tindakan ini.",
    );
    expect(messageForDbError({ code: "XX000", message: "internal" }, fb)).toBe(
      fb,
    );
  });
});

describe("riwayat tim", () => {
  it("pergantian PIC memakai nama salinan saat kejadian", () => {
    const e = describeEvent({
      id: 1,
      operation: "team.pic_transfer",
      reason: "Cuti",
      occurred_at: "2026-12-23T07:05:00Z",
      changes: {
        previous_name: "Ani",
        new_name: "Budi",
        start: "2026-12-23",
        actor_name: "Rina",
      },
    });
    expect(e.summary).toBe("PIC berpindah dari Ani ke Budi mulai 23 Des 2026");
    expect(e.actor).toBe("Rina");
    expect(e.reason).toBe("Cuti");
  });

  it("isi changes yang rusak tidak memecah tampilan", () => {
    expect(
      describeEvent({
        id: 2,
        operation: "team.member_changed",
        reason: null,
        occurred_at: "2026-12-23T07:05:00Z",
        changes: null,
      }).summary,
    ).toBe("Penugasan Anggota (anggota) diubah");
    expect(
      describeEvent({
        id: 3,
        operation: "project.status",
        reason: null,
        occurred_at: "2026-12-23T07:05:00Z",
        changes: { from: "aktif", to: "arsip" },
      }).summary,
    ).toBe("Status proyek Aktif → Arsip");
  });

  it.each([
    [
      "contract.identity",
      { revision: 2 },
      "Identitas kontrak disimpan (revisi 2)",
    ],
    [
      "rab.import",
      { file_name: "RAB.xlsx", items: 8, revision: 1 },
      "RAB diimpor dari RAB.xlsx (8 pekerjaan, revisi 1)",
    ],
    [
      "schedule.save",
      { items: 8, weeks: 5, revision: 3 },
      "Jadwal disimpan (8 pekerjaan, 5 minggu, revisi 3)",
    ],
    [
      "contract.baseline",
      { version_no: 1, items: 8, weeks: 5 },
      "Kontrak awal dan jadwal dibekukan sebagai dasar (versi 1, 8 pekerjaan, 5 minggu)",
    ],
    [
      "contract.activate",
      {
        kind: "addendum",
        number: "ADD-01",
        version_no: 2,
        effective_date: "2026-12-23",
      },
      "Kontrak versi 2 diaktifkan dari addendum ADD-01, berlaku 23 Des 2026",
    ],
    [
      "contract.change_discard",
      { kind: "cco", number: "" },
      "Draf usulan CCO dibatalkan",
    ],
    [
      "recap.issue",
      { month_no: 1, version_no: 1 },
      "Rekap bulan 1 diterbitkan (versi 1)",
    ],
    [
      "document.settings",
      { kind: "jadwal", revision: 1 },
      "Kop dan penandatangan Time Schedule disimpan (revisi 1)",
    ],
    [
      "document.issue",
      { kind: "harian", period: "2026-12-23", revision_no: 1 },
      "Laporan harian 23 Des 2026 diterbitkan (revisi 1)",
    ],
    [
      "document.issue",
      { kind: "mingguan", period: "5", revision_no: 2 },
      "Laporan Minggu 5 diterbitkan (revisi 2)",
    ],
    // Data rusak atau kejadian baru: tetap menyebut bagiannya, tanpa menebak rincian.
    ["rab.save", null, "RAB disimpan"],
    ["contract.other", {}, "Perubahan pada kontrak tercatat"],
  ])(
    "kejadian %s dijelaskan dari data audit",
    (operation, changes, summary) => {
      expect(
        describeEvent({
          id: 4,
          operation,
          reason: null,
          occurred_at: "2026-12-23T07:05:00Z",
          changes,
        }).summary,
      ).toBe(summary);
    },
  );

  it("waktu kejadian mengikuti zona proyek", () => {
    expect(formatEventTime("2026-12-23T07:05:00Z", "Asia/Jakarta")).toContain(
      "14.05",
    );
    expect(formatEventTime("2026-12-23T07:05:00Z", "Asia/Jayapura")).toContain(
      "16.05",
    );
  });
});

describe("parseNewAccount", () => {
  it("email dinormalkan; kata sandi minimal 8 karakter", () => {
    expect(
      parseNewAccount({
        fullName: " Citra ",
        email: " Citra@Contoh.ID ",
        password: "12345678",
        isAdmin: null,
      }),
    ).toEqual({
      ok: true,
      value: {
        fullName: "Citra",
        email: "citra@contoh.id",
        password: "12345678",
        isAdmin: false,
      },
    });
    const r = parseNewAccount({
      fullName: "",
      email: "salah",
      password: "pendek",
      isAdmin: "on",
    });
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(Object.keys(r.errors).sort()).toEqual([
        "email",
        "fullName",
        "password",
      ]);
  });
});
