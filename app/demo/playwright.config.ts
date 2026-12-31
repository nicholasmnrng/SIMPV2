import { defineConfig, devices } from "@playwright/test";

/** Data demonstrasi (npm run demo:seed): alur aplikasi pada Supabase lokal 553xx. */
const PORT = Number(process.env.DEMO_PORT ?? 3200);

export default defineConfig({
  testDir: ".",
  testMatch: "seed.spec.ts",
  outputDir: "../test-results/demo",
  workers: 1,
  reporter: [["list"]],
  timeout: 240_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "off",
    actionTimeout: 15_000,
    serviceWorkers: "block",
    // Format tanggal bawaan peramban mengikuti bahasa Indonesia.
    launchOptions: {
      args: ["--lang=id-ID"],
      env: { ...process.env, LANGUAGE: "id" } as Record<string, string>,
    },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // DEMO_TANPA_BUILD=1 memakai hasil build terakhir.
    command: `${process.env.DEMO_TANPA_BUILD ? "" : "npm run build && "}npm run start -- --port ${PORT}`,
    cwd: "..",
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 300_000,
  },
});
