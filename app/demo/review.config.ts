import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

/** Screenshot review dari data demonstrasi; hanya membaca. */
export default defineConfig(base, { testMatch: "review.spec.ts" });
