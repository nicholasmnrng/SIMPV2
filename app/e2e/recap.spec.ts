import { loadEnvConfig } from "@next/env";
import { type Browser, expect, type Page, test } from "@playwright/test";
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

/** T11: rekap mingguan dan bulanan, batas bulan dan koreksi setelah terbit (U07). */
loadEnvConfig(process.cwd());
const SHOT_DIR = shotDir("T11");
const tag = runTag();
const mail = (who: string) => `${who}.${tag.toLowerCase()}@uji.simp.local`;
const CODE = `E2E-B-${tag}`;
const BASE = `/akun/proyek/${CODE}`;
const MONTHS = `${BASE}/laporan/bulanan`;
const { start, requiredDays } = testCalendar();

let db: Db;
let users: string[] = [];
let projectId = "";
let dig = "";
let pipe = "";

test.describe.configure({ mode: "serial" });
test.setTimeout(90_000);

/** Volume tiap minggu; minggu 5 melintasi akhir bulan kontrak 1. */
const week = (n: number, second = "60") =>
  [
    [
      { id: dig, daily: "250" },
      { id: pipe, daily: "100" },
    ],
    [{ id: pipe, daily: second }],
    [],
    [{ id: dig, daily: "50" }],
    [
      {
        id: pipe,
        daily: "400",
        measured: "390",
        reason: "Ukur bersama",
        allocations: [
          { month: 1, volume: "250" },
          { month: 2, volume: "140" },
        ],
      },
    ],
  ][n - 1] ?? [];

test.beforeAll(async () => {
  test.setTimeout(120_000);
  const admin = serviceClient();
  const seeded = await seedActiveProject(admin, {
    code: CODE,
    name: "Pembangunan Jaringan Pipa Distribusi Utama Perumahan Sejahtera",
    start,
    mail,
    people: {
      tl: { name: "Rina Team Leader", role: "team_leader" },
      ani: { name: "Ani Inspector", role: "inspector", pic: true },
      oka: { name: "Oka Owner", role: "owner" },
    },
    items: [
      {
        code: "1",
        description: "Galian tanah biasa sampai kedalaman 2 m",
        unit: "m³",
        volume: 500,
        unit_price: 100_000,
      },
      {
        code: "2",
        description: "Pemasangan pipa HDPE PN 10 diameter 160 mm",
        unit: "m",
        volume: 1000,
        unit_price: 50_000,
      },
      {
        code: "3",
        description: "Pengujian tekanan",
        unit: "ls",
        volume: 1,
        unit_price: 0,
      },
    ],
    targets: { 1: 40, 2: 10, 4: 10, 5: 5, 8: 35 },
  });
  ({ projectId } = seeded);
  [dig = "", pipe = ""] = seeded.itemIds;
  users = Object.values(seeded.userIds);
  db = await signedInClient(mail("tl"));
  for (const n of [1, 2, 3, 4, 5])
    for (const [i, day] of requiredDays(n).entries())
      await approveDay(
        db,
        projectId,
        day,
        i === 0 ? Object.fromEntries(week(n).map((x) => [x.id, x.daily])) : {},
      );
  for (const n of [1, 2, 3, 4]) await sealWeek(db, projectId, n, week(n));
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

async function shots(page: Page, name: string, widths = [360, 390, 768, 1366]) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: width < 768 ? 800 : 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      ),
    ).toBeLessThanOrEqual(0);
    await page.waitForTimeout(150);
    await page.screenshot({
      path: `${SHOT_DIR}/${name}-${width}.png`,
      fullPage: true,
    });
  }
  await page.setViewportSize({ width: 1366, height: 768 });
}

const summary = (page: Page) =>
  page.getByRole("region", { name: "Ringkasan rekap" });
const row = (page: Page, name: string) =>
  page
    .getByRole("table", { name: "Volume per pekerjaan" })
    .getByRole("row", { name });

test("bulan ditahan sampai minggu lintas batas disahkan, lalu diterbitkan", async ({
  browser,
}) => {
  const page = await session(browser, "tl");
  await page.goto(`${BASE}/laporan`);
  await page
    .getByRole("navigation", { name: "Jenis laporan" })
    .getByRole("link", { name: "Bulanan" })
    .click();
  await expect(page).toHaveURL(new RegExp(`${MONTHS}$`));
  await page.getByRole("link", { name: /^Bulan 1 •/ }).click();
  await expect(page.getByText("Pratinjau • belum terbit")).toBeVisible();
  await expect(page.getByText("Minggu 5 belum disahkan.")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Terbitkan Rekap Bulan 1" }),
  ).toHaveCount(0);
  await shots(page, "bulan-ditahan", [360, 1366]);

  await sealWeek(db, projectId, 5, week(5));
  await page.reload();
  // Galian 300/500 dan pipa 410/1.000 m: 30% + 20,5%.
  await expect(summary(page)).toContainText("50,50%");
  await expect(summary(page)).toContainText("berakhir di tengah minggu");
  await expect(row(page, "Pemasangan pipa")).toContainText("410");
  await shots(page, "bulan-pratinjau", [360, 1366]);
  await page.getByRole("button", { name: "Terbitkan Rekap Bulan 1" }).click();
  await expect(page.getByText("Terbit", { exact: true })).toBeVisible();
  await expect(summary(page)).toContainText("Progres resmi");
  await shots(page, "bulan-terbit");

  // T12: nilai kontrak uji tidak sama dengan RAB, jadi dokumennya ditahan (EX-02).
  await expect(page.getByRole("region", { name: "Dokumen" })).toContainText(
    "dari hasil hitung RAB dan pajak",
  );
  const file = await page.request.get(`${BASE}/dokumen/bulanan/1?format=xlsx`);
  const cells = [
    ...readXlsx(await file.body())
      .sheet("B1")
      .rows.values(),
  ]
    .flatMap((r) => [...r.values()])
    .map((v) => (v.kind === "number" ? Number(v.raw) : NaN));
  expect(cells.some((v) => Math.abs(v - 50.5) < 1e-9)).toBe(true);
});

test("angka minggu dan bulan sama dengan dashboard", async ({ browser }) => {
  const page = await session(browser, "tl");
  await page.goto(`${BASE}/dashboard`);
  const official = page.getByRole("region", { name: "Ringkasan progres" });
  await expect(official).toContainText("57,50%");
  await expect(official).toContainText("65,00%");
  await expect(official).toContainText("−7,50 poin");

  await page.goto(`${BASE}/laporan/mingguan/5`);
  await page.getByRole("link", { name: "Buka rekap minggu" }).click();
  await expect(page).toHaveURL(/mingguan\/5\/rekap$/);
  for (const text of ["57,50%", "+19,50 poin", "65,00%", "−7,50 poin"])
    await expect(summary(page)).toContainText(text);
  await shots(page, "minggu-rekap");

  // Bulan 2 hanya memuat bagian 140 m; kumulatif sama dengan dashboard.
  await page.goto(`${MONTHS}/2`);
  await expect(summary(page)).toContainText("57,50%");
  await expect(summary(page)).toContainText("+7,00 poin");
  await expect(summary(page)).toContainText("−7,50 poin");
  await shots(page, "bulan-berjalan", [360, 1366]);
  await expect(row(page, "Pemasangan pipa")).toContainText("140");
});

test("Inspector membaca tanpa menerbitkan", async ({ browser }) => {
  const page = await session(browser, "ani");
  await page.goto(MONTHS);
  await expect(
    page.getByRole("link", { name: /^Bulan 1 .*Terbit$/ }),
  ).toBeVisible();
  await page.goto(`${MONTHS}/2`);
  await expect(page.getByText("Belum dapat diterbitkan")).toBeVisible();
  await expect(page.getByRole("button", { name: /Terbitkan/ })).toHaveCount(0);
});

test("koreksi setelah terbit: ditinjau, versi pengganti, versi lama tetap", async ({
  browser,
}) => {
  const page = await session(browser, "tl");
  await approveDay(db, projectId, requiredDays(2)[0] ?? "", { [pipe]: "40" });
  await page.goto(`${MONTHS}/1`);
  await expect(page.getByText("Perlu Ditinjau").first()).toBeVisible();
  await expect(summary(page)).toContainText("50,50%");
  await page.getByRole("link", { name: "Periksa versi pengganti" }).click();
  await expect(
    page.getByText("Minggu 2 perlu ditinjau dan disahkan ulang."),
  ).toBeVisible();

  for (const n of [2, 3, 4, 5])
    await sealWeek(db, projectId, n, week(n, "40"), "Koreksi volume pipa");
  await page.reload();
  await expect(page.getByText("Kumulatif berubah dari 50,50%")).toContainText(
    "menjadi 49,50%",
  );
  await page.getByRole("button", { name: "Terbitkan Versi 2" }).click();
  await expect(
    page.getByText("Tulis alasan 3 sampai 500 karakter."),
  ).toBeVisible();
  await shots(page, "bulan-pengganti", [360, 1366]);
  await page
    .getByLabel("Alasan versi pengganti")
    .fill("Koreksi volume pipa minggu 2");
  await page.getByRole("button", { name: "Terbitkan Versi 2" }).click();
  await expect(page).toHaveURL(new RegExp(`${MONTHS}/1$`));
  await expect(summary(page)).toContainText("49,50%");
  await expect(
    page.getByText("Alasan: Koreksi volume pipa minggu 2"),
  ).toBeVisible();
  await shots(page, "bulan-versi-2", [360, 1366]);

  await page.getByRole("link", { name: "Versi 1", exact: true }).click();
  await expect(page.getByText("Versi 1 • Sudah diganti")).toBeVisible();
  await expect(summary(page)).toContainText("50,50%");
  await page.goto(`${BASE}/laporan/mingguan/5/rekap?versi=1`);
  await expect(summary(page)).toContainText("57,50%");
  await page.goto(`${BASE}/laporan/mingguan/5/rekap`);
  await expect(summary(page)).toContainText("56,50%");
});

test("Owner: hanya minggu disahkan dan bulan terbit, tanpa alasan koreksi", async ({
  browser,
}) => {
  const page = await session(browser, "oka");
  await page.goto(MONTHS);
  await expect(page.getByRole("link", { name: /^Bulan / })).toHaveCount(1);
  await shots(page, "owner-bulanan", [360, 1366]);
  await page.getByRole("link", { name: /^Bulan 1 •/ }).click();
  await expect(summary(page)).toContainText("49,50%");
  await expect(page.getByText("Koreksi volume pipa")).toHaveCount(0);
  await page.goto(`${MONTHS}/2`);
  await expect(page.getByText("Rekap bulan ini belum terbit.")).toBeVisible();
  await page.goto(`${BASE}/laporan/mingguan`);
  await expect(page.getByRole("link", { name: /^Minggu / })).toHaveCount(5);
  await page.getByRole("link", { name: /^Minggu 5 •/ }).click();
  await expect(summary(page)).toContainText("56,50%");
  await page.goto(`${BASE}/laporan/mingguan/5`);
  await expect(summary(page)).toContainText("56,50%");
});
