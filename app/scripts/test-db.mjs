/**
 * Tes database pada stack Supabase uji `simp-v2-uji` (port 563xx) yang terpisah
 * dari stack demonstrasi `simp-v2` (553xx). Database demonstrasi dan .env.local
 * tidak pernah dipakai.
 *
 * npm run test:db [-- berkas]        migrasi baru diterapkan, tanpa reset
 * npm run test:db:reset [-- berkas]  database uji dibangun ulang dari nol
 */
import { execFileSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import {
  API_URL,
  PROJECT,
  root,
  status,
  supabase,
  testEnvironment,
  WORKDIR,
} from "./uji-env.mjs";

const args = process.argv.slice(2);
const reset = args.includes("--reset");
const tests = args.filter((a) => a !== "--reset");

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
  const env = testEnvironment();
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
      env,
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
