import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Dijalankan lewat npm run test:db, yang mengisi URL dan kunci stack uji terpisah.
// Tanpa itu tes berhenti agar tidak pernah menulis ke database demonstrasi.
if (process.env.SIMP_TEST_DB !== "simp-v2-uji")
  throw new Error("Jalankan tes database dengan npm run test:db.");

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["src/**/*.db.test.ts"],
    // Satu database bersama: berkas dijalankan berurutan.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});
