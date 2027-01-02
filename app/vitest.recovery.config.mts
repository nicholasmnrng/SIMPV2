import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Dijalankan lewat npm run test:recovery pada stack uji terpisah (U11).
if (process.env.SIMP_TEST_DB !== "simp-v2-uji")
  throw new Error("Jalankan uji pemulihan dengan npm run test:recovery.");

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["src/**/*.recovery.test.ts"],
    fileParallelism: false,
    testTimeout: 60_000,
  },
});
