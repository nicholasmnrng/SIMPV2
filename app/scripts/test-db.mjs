/**
 * Tes database pada stack Supabase uji `simp-v2-uji` (port 563xx) yang terpisah
 * dari stack demonstrasi `simp-v2` (553xx). Database demonstrasi dan .env.local
 * tidak pernah dipakai.
 *
 * npm run test:db [-- berkas]        migrasi baru diterapkan, tanpa reset
 * npm run test:db:reset [-- berkas]  database uji dibangun ulang dari nol
 */
import { execFileSync, execSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { fileURLToPath } from "node:url";

const PROJECT = "simp-v2-uji";
const API_URL = "http://127.0.0.1:56321";
const WORKDIR = ".supabase-uji";
// Huruf drive kapital: Vitest di Windows gagal memuat tes dari `c:\`.
const root = realpathSync
  .native(fileURLToPath(new URL("..", import.meta.url)))
  .replace(/^[a-z]:/, (d) => d.toUpperCase());

const args = process.argv.slice(2);
const reset = args.includes("--reset");
const tests = args.filter((a) => a !== "--reset");

const supabase = (command, stdio = "inherit") =>
  execSync(`npx supabase ${command} --workdir ${WORKDIR}`, {
    cwd: root,
    stdio,
    encoding: "utf8",
  });

/** Salinan konfigurasi dan migrasi aplikasi dengan nama dan port sendiri. */
function prepare() {
  const target = `${root}/${WORKDIR}/supabase`;
  const source = readFileSync(`${root}/supabase/config.jsonc`, "utf8");
  const config = source
    .replace('"project_id": "simp-v2"', `"project_id": "${PROJECT}"`)
    .replace(/\b553(\d\d)\b/g, "563$1")
    .replace('"inspector_port": 8093', '"inspector_port": 8094');
  if (!config.includes(`"${PROJECT}"`) || !config.includes('"port": 56321'))
    throw new Error("Konfigurasi stack uji tidak sesuai. Tes dibatalkan.");
  rmSync(`${target}/migrations`, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  cpSync(`${root}/supabase/migrations`, `${target}/migrations`, {
    recursive: true,
  });
  writeFileSync(`${target}/config.jsonc`, config);
}

function status() {
  try {
    const out = supabase("status -o json", ["ignore", "pipe", "ignore"]);
    return JSON.parse(out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1));
  } catch {
    return null;
  }
}

prepare();
const running = status()?.API_URL === API_URL;
let failed = false;
try {
  // Hanya layanan yang dipakai tes, agar hemat memori di samping stack lain.
  if (!running)
    supabase(
      "start -x studio,postgres-meta,realtime,imgproxy,mailpit,edge-runtime,logflare,vector,supavisor",
      ["ignore", "ignore", "inherit"],
    );
  const env = status();
  if (env?.API_URL !== API_URL)
    throw new Error("Stack uji tidak aktif di port 56321. Tes dibatalkan.");
  supabase(reset ? "db reset" : "migration up");
  execFileSync(
    process.execPath,
    [
      "node_modules/vitest/vitest.mjs",
      "run",
      "--config",
      "vitest.db.config.mts",
      ...tests,
    ],
    {
      cwd: root,
      stdio: "inherit",
      env: {
        ...process.env,
        SIMP_TEST_DB: PROJECT,
        NEXT_PUBLIC_SUPABASE_URL: env.API_URL,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: env.ANON_KEY,
        SUPABASE_SERVICE_ROLE_KEY: env.SERVICE_ROLE_KEY,
      },
    },
  );
} catch (e) {
  failed = true;
  if (!(e instanceof Error && "status" in e)) console.error(e);
} finally {
  // Data uji tetap tersimpan di volume Docker stack uji.
  if (!running) supabase("stop", "ignore");
}
process.exitCode = failed ? 1 : 0;
