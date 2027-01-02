import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    // Tes database berjalan lewat npm run test:db dan npm run test:recovery.
    exclude: [
      "e2e/**",
      "node_modules/**",
      "src/**/*.db.test.ts",
      "src/**/*.recovery.test.ts",
    ],
  },
});
