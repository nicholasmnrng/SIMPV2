import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);
const baseURL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./test-results",
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL,
    locale: "id-ID",
    timezoneId: "Asia/Jakarta",
    trace: "retain-on-failure",
    // Service worker hanya aktif di pwa.spec.ts.
    serviceWorkers: "block",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // Build produksi segar lalu next start: menjamin kode terbaru yang diuji.
    // E2E_TANPA_BUILD=1 memakai build yang baru saja dibuat dari kode yang sama.
    // Set E2E_DEV=1 untuk menguji dev server bila tidak ada dev server lain aktif.
    command: process.env.E2E_DEV
      ? `npm run dev -- --port ${PORT}`
      : `${process.env.E2E_TANPA_BUILD ? "" : "npm run build && "}npm run start -- --port ${PORT}`,
    url: baseURL,
    // Selalu menyalakan server baru dari folder ini agar yang diuji adalah kode terbaru.
    reuseExistingServer: false,
    timeout: 300_000,
  },
});
