import { readFileSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { loadEnvConfig } from "@next/env";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { sampleHead } from "../src/features/documents/fixtures";
import type { Json } from "../src/shared/supabase/database.types";
import {
  approveDay,
  cleanup,
  type Db,
  removeProjectFiles,
  runTag,
  sealWeek,
  seedActiveProject,
  serviceClient,
  signedInClient,
  TEST_PASSWORD,
  testCalendar,
} from "../src/shared/supabase/test-support";
import { readXlsx } from "../src/shared/xlsx/read-xlsx";
import { shotDir } from "./shots";

/** K5.9: ketentuan pembulatan dicatat, lalu dokumen mingguan terbit. Data sintetis. */
loadEnvConfig(process.cwd());
const SHOT_DIR = shotDir("K5.9");
const tag = runTag();
const mail = (who: string) => `${who}.${tag.toLowerCase()}@uji.simp.local`;
const BASE = `/akun/proyek/E2E-B-${tag}`;
const { start, requiredDays } = testCalendar();
const BASIS = "Pasal 7 ayat 2 Kontrak 000/UJI/2026";

let db: Db;
let users: string[] = [];
let projectId = "";

test.describe.configure({ mode: "serial" });
test.setTimeout(90_000);

test.beforeAll(async () => {
  test.setTimeout(120_000);
  const seeded = await seedActiveProject(serviceClient(), {
    code: `E2E-B-${tag}`,
    name: "Pembangunan Jaringan Pipa Contoh",
    start,
    mail,
    people: {
      tl: { name: "Rina Team Leader", role: "team_leader" },
      ani: { name: "Ani Inspector", role: "inspector", pic: true },
    },
    // 1.000 × 50.000,35 + 11% = 55.500.388,50.
    items: [
      {
        code: "1",
        description: "Pemasangan pipa HDPE PN 10 diameter 160 mm",
        unit: "m",
        volume: 1000,
        unit_price: 50_000.35,
      },
    ],
    officialValue: 55_500_000,
  });
  ({ projectId } = seeded);
  users = Object.values(seeded.userIds);
  const pipe = seeded.itemIds[0] ?? "";
  db = await signedInClient(mail("tl"));
  for (const [i, date] of requiredDays(1).entries())
    await approveDay(db, projectId, date, i ? {} : { [pipe]: "100" });
  await sealWeek(db, projectId, 1, [{ id: pipe, daily: "100" }]);
  const { error } = await db.rpc("save_document_settings", {
    p_operation_id: randomUUID(),
    p_project: projectId,
    p_kind: "mingguan",
    p_expected_revision: 0,
    p_content: sampleHead().settings as unknown as Json,
  });
  expect(error).toBeNull();
});

test.afterAll(async () => {
  const admin = serviceClient();
  await removeProjectFiles(admin, projectId);
  await cleanup(admin, [projectId], users);
});

async function session(browser: Browser, who: string): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width: 1366, height: 768 },
    locale: "id-ID",
    timezoneId: "Asia/Jakarta",
  });
  const page = await context.newPage();
  await page.goto("/masuk");
  await page.getByLabel("Email").fill(mail(who));
  await page.getByLabel("Kata sandi").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Masuk" }).click();
  await expect(page).toHaveURL(/\/akun$/);
  return page;
}

async function shots(page: Page, name: string) {
  for (const width of [360, 1366]) {
    await page.setViewportSize({ width, height: 800 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      ),
    ).toBeLessThanOrEqual(0);
    await page.screenshot({
      path: `${SHOT_DIR}/${name}-${width}.png`,
      fullPage: true,
    });
  }
}

const values = (page: Page) =>
  page.getByRole("region", { name: "Nilai kontrak dan pembulatan" });
const panel = (page: Page) => page.getByRole("region", { name: "Dokumen" });

test("selisih ditahan sampai ketentuan kontrak dicatat, lalu minggu terbit", async ({
  browser,
}) => {
  const page = await session(browser, "tl");
  await page.goto(`${BASE}/laporan/mingguan/1/rekap`);
  await expect(panel(page)).toContainText("belum memiliki dasar pembulatan");
  await expect(
    panel(page).getByRole("button", { name: "Terbitkan dokumen" }),
  ).toHaveCount(0);

  await page.goto(`${BASE}/kontrak`);
  const box = values(page);
  await expect(box).toContainText("Selisih tanpa dasar pembulatan");
  await expect(box).toContainText("\u2212Rp388,50");
  await box.getByText("Catat ketentuan pembulatan").click();
  // Tidak ada pilihan bawaan; isian bertahan setelah ditolak.
  await box.getByLabel("Dasar ketentuan").fill(BASIS);
  await box.getByRole("button", { name: "Simpan Ketentuan" }).click();
  await expect(box).toContainText("Pilih cara pembulatan sesuai kontrak.");
  await expect(box).toContainText("Pilih kelipatan sesuai kontrak.");
  await expect(box.getByLabel("Dasar ketentuan")).toHaveValue(BASIS);

  // Ketentuan yang tidak menghasilkan nilai resmi tetap menahan.
  await box.getByLabel("Cara pembulatan").selectOption("naik");
  await box.getByLabel("Kelipatan").selectOption("1000");
  await box.getByRole("button", { name: "Simpan Ketentuan" }).click();
  await expect(box).toContainText("menghasilkan Rp55.501.000,00");

  const edit = box.getByText("Ubah ketentuan pembulatan");
  if (!(await box.getByLabel("Cara pembulatan").isVisible()))
    await edit.click();
  await box.getByLabel("Cara pembulatan").selectOption("turun");
  await box.getByLabel("Kelipatan").selectOption("1000");
  await box.getByLabel("Dasar ketentuan").fill(BASIS);
  await box.getByLabel("Alasan perubahan").fill("Salah membaca pasal");
  await shots(page, "isian");
  await box.getByRole("button", { name: "Simpan Ketentuan" }).click();
  await expect(box).toContainText(
    `Dibulatkan ke bawah ke kelipatan Rp1.000 • ${BASIS}`,
  );
  await expect(box).toContainText("Penyesuaian pembulatan");
  await expect(box).toContainText("Riwayat ketentuan (2)");
  await page.reload();
  await shots(page, "identitas");

  await page.goto(`${BASE}/laporan/mingguan/1/rekap`);
  await panel(page).getByRole("button", { name: "Terbitkan dokumen" }).click();
  await expect(panel(page).getByText("Terbit R1")).toBeVisible();
  const grab = async (name: RegExp) => {
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      panel(page).getByRole("link", { name }).click(),
    ]);
    return readFileSync(await download.path());
  };
  const rows = [
    ...readXlsx(await grab(/^Unduh Excel/))
      .sheet("M1")
      .rows.values(),
  ].map((r) =>
    [...r.values()].map((v) =>
      v.kind === "text" ? v.text : v.kind === "number" ? v.raw : "",
    ),
  );
  const amount = (title: string) =>
    Number(
      rows
        .findLast((r) => r.some((v) => v.startsWith(title)))
        ?.find((v) => v !== "" && Number.isFinite(Number(v))),
    );
  expect(amount("JUMLAH")).toBeCloseTo(50_000_350, 6);
  expect(amount("PPN")).toBeCloseTo(5_500_038.5, 6);
  expect(amount("PENYESUAIAN PEMBULATAN")).toBeCloseTo(-388.5, 6);
  expect(amount("NILAI KONTRAK RESMI")).toBe(55_500_000);
  const pdf = panel(page).getByRole("link", { name: /PDF/ }).first();
  const file = await page.request.get((await pdf.getAttribute("href")) ?? "");
  expect(file.ok()).toBe(true);
  writeFileSync(`${SHOT_DIR}/minggu-1.pdf`, await file.body());
});

test("Inspector membaca rincian tanpa dapat mengubah ketentuan", async ({
  browser,
}) => {
  const page = await session(browser, "ani");
  await page.goto(`${BASE}/kontrak`);
  await expect(values(page)).toContainText("Penyesuaian pembulatan");
  await expect(values(page).getByText("Ubah ketentuan")).toHaveCount(0);
});
