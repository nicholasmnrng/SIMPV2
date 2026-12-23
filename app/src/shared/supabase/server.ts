import "server-only";
import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies } from "next/headers";
import type { Database } from "./database.types";
import { readSupabaseEnv } from "./env";

/**
 * Klien Supabase per permintaan untuk Server Component dan Server Action.
 * Sesi dibaca dan diperbarui lewat cookie; buat baru untuk setiap permintaan.
 * Null bila Supabase belum dikonfigurasi.
 */
export async function createSupabaseServerClient() {
  // Cookie dibaca lebih dulu agar halaman selalu dirender per permintaan,
  // termasuk saat env belum diisi pada waktu build.
  const store = await cookies();
  const env = readSupabaseEnv();
  if (!env) return null;
  // Klien Auth membaca jam (Date.now) saat memuat sesi. io() menahan langkah
  // ini di luar prerender (cacheComponents); saat permintaan langsung selesai.
  await io();
  return createServerClient<Database>(env.url, env.anonKey, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (toSet) => {
        try {
          for (const { name, value, options } of toSet)
            store.set(name, value, options);
        } catch {
          // Server Component tidak dapat menulis cookie; proxy.ts memperbarui sesi.
        }
      },
    },
  });
}
