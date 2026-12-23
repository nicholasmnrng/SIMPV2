import { describe, expect, it } from "vitest";
import { readSupabaseEnv } from "@/shared/supabase/env";
import { parseCredentials } from "./credentials";
import { isActiveOn, todayInZone } from "./membership";

describe("parseCredentials", () => {
  it("menerima email dan kata sandi, email dinormalkan", () => {
    expect(
      parseCredentials({ email: "  TL@Contoh.ID ", password: "rahasia123" }),
    ).toEqual({
      ok: true,
      value: { email: "tl@contoh.id", password: "rahasia123" },
    });
  });

  it("menolak input bukan string dan kosong dengan pesan per isian", () => {
    expect(parseCredentials({ email: null, password: 42 })).toEqual({
      ok: false,
      email: "",
      errors: { email: "Isi email.", password: "Isi kata sandi." },
    });
  });

  it("menolak format email salah dan kata sandi terlalu panjang", () => {
    const r = parseCredentials({ email: "tl@", password: "x".repeat(129) });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.email).toBe("Format email tidak valid.");
      expect(r.errors.password).toBe("Kata sandi terlalu panjang.");
      expect(r.email).toBe("tl@");
    }
  });

  it("kata sandi tidak dipangkas", () => {
    const r = parseCredentials({ email: "a@b.id", password: " spasi " });
    expect(r.ok && r.value.password).toBe(" spasi ");
  });
});

describe("periode keanggotaan", () => {
  it("inklusif pada tanggal awal dan akhir; tanpa akhir = terbuka", () => {
    const m = { active_from: "2026-12-01", active_until: "2026-12-31" };
    expect(isActiveOn(m, "2026-11-30")).toBe(false);
    expect(isActiveOn(m, "2026-12-01")).toBe(true);
    expect(isActiveOn(m, "2026-12-31")).toBe(true);
    expect(isActiveOn(m, "2027-01-01")).toBe(false);
    expect(
      isActiveOn(
        { active_from: "2026-12-01", active_until: null },
        "2030-01-01",
      ),
    ).toBe(true);
  });

  it("tanggal hari ini mengikuti zona proyek", () => {
    // 23 Des 2026 17:30 UTC = 24 Des 00:30 WIB, tetapi masih 23 Des di UTC.
    const now = new Date("2026-12-23T17:30:00Z");
    expect(todayInZone("Asia/Jakarta", now)).toBe("2026-12-24");
    expect(todayInZone("Asia/Jayapura", now)).toBe("2026-12-24");
    expect(todayInZone("UTC", now)).toBe("2026-12-23");
  });
});

describe("readSupabaseEnv", () => {
  it("null bila belum diisi atau URL tidak sah", () => {
    expect(readSupabaseEnv({})).toBeNull();
    expect(
      readSupabaseEnv({
        NEXT_PUBLIC_SUPABASE_URL: "bukan url",
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "k",
      }),
    ).toBeNull();
    expect(
      readSupabaseEnv({
        NEXT_PUBLIC_SUPABASE_URL: "ftp://127.0.0.1",
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "k",
      }),
    ).toBeNull();
  });

  it("hanya membaca URL dan kunci publik", () => {
    expect(
      readSupabaseEnv({
        NEXT_PUBLIC_SUPABASE_URL: " http://127.0.0.1:54321 ",
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon",
        SUPABASE_SERVICE_ROLE_KEY: "rahasia",
      }),
    ).toEqual({ url: "http://127.0.0.1:54321", anonKey: "anon" });
  });
});
