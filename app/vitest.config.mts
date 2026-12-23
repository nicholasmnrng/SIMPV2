import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    // Tes database (*.db.test.ts) berjalan lewat npm run test:db.
    exclude: ["e2e/**", "node_modules/**", "src/**/*.db.test.ts"],
  },
});
