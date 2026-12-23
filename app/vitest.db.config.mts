import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

// Tes database memakai Supabase lokal (npx supabase start). URL dan kunci lokal
// dibaca dari .env.local (diabaikan Git). loadEnv dari Vite dipakai karena
// pemuat env Next sengaja melewati .env.local saat NODE_ENV=test.
const root = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["src/**/*.db.test.ts"],
    env: loadEnv("", root, ["NEXT_PUBLIC_SUPABASE_", "SUPABASE_"]),
    // Satu database bersama: berkas dijalankan berurutan.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});
