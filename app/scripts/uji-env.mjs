/**
 * Alamat dan kunci stack Supabase uji `simp-v2-uji` (563xx) untuk skrip tes.
 * Database demonstrasi (553xx) dan .env.local tidak pernah dipakai.
 */
import { execSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const PROJECT = "simp-v2-uji";
export const API_URL = "http://127.0.0.1:56321";
export const WORKDIR = ".supabase-uji";

// Huruf drive kapital: Vitest di Windows gagal memuat tes dari `c:\`.
export const root = realpathSync
  .native(fileURLToPath(new URL("..", import.meta.url)))
  .replace(/^[a-z]:/, (d) => d.toUpperCase());

export const supabase = (command, stdio = "inherit") =>
  execSync(`npx supabase ${command} --workdir ${WORKDIR}`, {
    cwd: root,
    stdio,
    encoding: "utf8",
  });

/** null = stack uji tidak berjalan. */
export function status() {
  try {
    const out = supabase("status -o json", ["ignore", "pipe", "ignore"]);
    return JSON.parse(out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1));
  } catch {
    return null;
  }
}

/** Environment untuk proses tes; berhenti bila bukan stack uji. */
export function testEnvironment() {
  const env = status();
  if (env?.API_URL !== API_URL)
    throw new Error("Stack uji tidak aktif di port 56321. Tes dibatalkan.");
  return {
    ...process.env,
    SIMP_TEST_DB: PROJECT,
    NEXT_PUBLIC_SUPABASE_URL: env.API_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: env.ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: env.SERVICE_ROLE_KEY,
  };
}
