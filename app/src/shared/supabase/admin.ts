import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { readSupabaseEnv } from "./env";

/**
 * Klien peran layanan untuk pengelolaan akun Auth oleh Administrator (T03).
 * Hanya dipakai di server setelah pemanggil terbukti Administrator; kunci tidak
 * berawalan NEXT_PUBLIC_ sehingga tidak pernah ikut ke browser.
 */
export function createSupabaseAdminClient(
  source: Record<string, string | undefined> = process.env,
): SupabaseClient<Database> | null {
  const env = readSupabaseEnv(source);
  const serviceKey = source.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
  if (!env || !serviceKey) return null;
  return createClient<Database>(env.url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
