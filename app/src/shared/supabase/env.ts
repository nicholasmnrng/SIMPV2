/**
 * Konfigurasi Supabase dari environment. Hanya URL dan kunci publik (anon);
 * kunci layanan tidak pernah dibaca aplikasi (DATABASE.md: jangan kirim kunci
 * istimewa ke browser). Null bila belum dikonfigurasi, agar halaman dapat
 * menjelaskan keadaan alih-alih gagal.
 */
export interface SupabaseEnv {
  url: string;
  anonKey: string;
}

export function readSupabaseEnv(
  source: Record<string, string | undefined> = process.env,
): SupabaseEnv | null {
  const url = source.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  const anonKey = source.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? "";
  if (!url || !anonKey) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:")
      return null;
  } catch {
    return null;
  }
  return { url, anonKey };
}
