/**
 * Playwright terhadap stack uji (563xx), bukan database demonstrasi.
 * Stack harus sudah berjalan: npx supabase start --workdir .supabase-uji
 *
 * npm run test:e2e:uji [-- berkas atau opsi Playwright]
 */
import { spawnSync } from "node:child_process";
import { root, testEnvironment } from "./uji-env.mjs";

const run = spawnSync(
  process.execPath,
  ["node_modules/@playwright/test/cli.js", "test", ...process.argv.slice(2)],
  { cwd: root, stdio: "inherit", env: testEnvironment() },
);
process.exitCode = run.status ?? 1;
