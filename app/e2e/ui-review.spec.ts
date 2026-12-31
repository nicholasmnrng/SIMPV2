import { loadEnvConfig } from "@next/env";
import { type Browser, expect, type Page, test } from "@playwright/test";
import {
  addMember,
  approveDay,
  cleanup,
  removeProjectFiles,
  runTag,
  sealWeek,
  seedActiveProject,
  serviceClient,
  signedInClient,
  TEST_PASSWORD,
  testCalendar,
} from "../src/shared/supabase/test-support";
import { shotDir } from "./shots";

/** T14: antarmuka seragam untuk semua peran dan pergantian proyek (U10, UX-04). */
loadEnvConfig(process.cwd());
const SHOT_DIR = shotDir("T14");
const tag = runTag();
const mail = (who: string) => `${who}.${tag.toLowerCase()}@uji.simp.local`;
const CODE = `E2E-U-${tag}`;
const OTHER = `E2E-V-${tag}`;
const NAME =
  "Pembangunan Jaringan Pipa Distribusi Utama Perumahan Sejahtera Tahap II";
const OTHER_NAME = "Drainase Uji Kedua";
const { start, requiredDays, today } = testCalendar();
const projects: string[] = [];
const users: string[] = [];

test.describe.configure({ mode: "serial" });
test.setTimeout(90_000);

const items = [
  {
    code: "1",
    description: "Pemasangan pipa HDPE PN 10 diameter 160 mm",
    unit: "m",
    volume: 1250.5,
    unit_price: 50_000,
  },
];

test.beforeAll(async () => {
  const admin = serviceClient();
  const main = await seedActiveProject(admin, {
    code: CODE,
    name: NAME,
    start,
    mail,
    people: {
      tl: { name: "Rina Team Leader", role: "team_leader" },
      ani: { name: "Ani Inspector", role: "inspector", pic: true },
      eko: { name: "Eko Engineer", role: "engineer" },
      oka: { name: "Oka Owner", role: "owner" },
    },
    items,
  });
  projects.push(main.projectId);
  users.push(...Object.values(main.userIds));
  const other = await seedActiveProject(admin, {
    code: OTHER,
    name: OTHER_NAME,
    start,
    mail: (who) => mail(`dua-${who}`),
    people: { budi: { name: "Budi PIC", role: "inspector", pic: true } },
    items,
  });
  projects.push(other.projectId);
  users.push(...Object.values(other.userIds));
  await addMember(admin, {
    project_id: other.projectId,
    user_id: main.userIds.tl ?? "",
    role: "team_leader",
    active_from: start,
  });
  const tl = await signedInClient(mail("tl"));
  const pipe = main.itemIds[0] ?? "";
  for (const [i, day] of requiredDays(1).entries())
    await approveDay(tl, main.projectId, day, i === 0 ? { [pipe]: "100" } : {});
  await sealWeek(tl, main.projectId, 1, [{ id: pipe, daily: "100" }]);
});

test.afterAll(async () => {
  const admin = serviceClient();
  for (const p of projects) await removeProjectFiles(admin, p);
  await cleanup(admin, projects, users);
});

async function session(
  browser: Browser,
  who: string,
  width = 360,
): Promise<Page> {
  const touch = width < 1000;
  const context = await browser.newContext({
    viewport: { width, height: touch ? 800 : 768 },
    hasTouch: touch,
    isMobile: touch,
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

/** Menu proyek: sidebar di laptop, laci yang dibuka lebih dulu di HP. */
const sections = (page: Page) =>
  page.getByRole("navigation", { name: "Menu proyek" });
const openMenu = (page: Page) =>
  page.getByRole("button", { name: "Buka menu" }).click();
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

/** Sasaran sentuh kurang dari 44 px; kotak centang diwakili labelnya. */
const smallTargets = (page: Page) =>
  page.evaluate(() =>
    [
      ...document.querySelectorAll(
        "a[href], button, select, textarea, input:not([type=checkbox], [type=radio], [type=hidden]), label:has(input[type=checkbox])",
      ),
    ]
      .filter((e) => !e.closest(".sr-only, [aria-hidden=true]"))
      .map((e) => ({ e, box: e.getBoundingClientRect() }))
      .filter(({ box }) => box.width > 1 && box.height > 1 && box.height < 43.5)
      .map(({ e, box }) => `${e.textContent?.trim()} (${box.height} px)`),
  );

const INTERNAL = [
  "Dashboard",
  "Identitas kontrak",
  "RAB",
  "Jadwal",
  "CCO & Addendum",
  "Laporan",
  "Dokumen",
];
const ROLES = [
  {
    who: "tl",
    tabs: [...INTERNAL, "Tim proyek"],
    paths: {
      "": "Tim proyek",
      "/dashboard": "Dashboard",
      "/kontrak": "Identitas kontrak",
      "/rab": "RAB",
      "/jadwal": "Jadwal",
      "/cco": "CCO & Addendum",
      "/laporan": "Laporan",
      "/laporan/mingguan": "Laporan",
      "/laporan/bulanan": "Laporan",
      "/dokumen": "Dokumen",
    },
  },
  {
    who: "ani",
    tabs: INTERNAL,
    paths: { "/dashboard": "Dashboard", "/laporan/bulanan": "Laporan" },
  },
  {
    who: "eko",
    tabs: INTERNAL,
    paths: { "/dashboard": "Dashboard", "/dokumen": "Dokumen" },
  },
  {
    who: "oka",
    tabs: ["Ringkasan resmi", "Laporan", "Dokumen"],
    paths: {
      "/dashboard": "Ringkasan resmi",
      "/laporan": "Laporan",
      "/laporan/mingguan": "Laporan",
      "/laporan/bulanan": "Laporan",
      "/dokumen": "Dokumen",
    },
  },
];

for (const { who, tabs, paths } of ROLES)
  test(`UX-04: kepala halaman, bagian aktif dan sasaran sentuh sama di HP (${who})`, async ({
    browser,
  }) => {
    const page = await session(browser, who);
    for (const [path, active] of Object.entries(paths)) {
      await page.goto(`/akun/proyek/${CODE}${path}`);
      await expect(page.getByRole("banner")).toContainText(active);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(NAME);
      await expect(
        page.getByRole("link", { name: "Proyek saya", exact: true }),
      ).toBeVisible();
      await expect(page.getByText(/^Memuat/)).toHaveCount(0);
      expect(await smallTargets(page), path).toEqual([]);
      expect(await overflow(page)).toBeLessThanOrEqual(0);

      await openMenu(page);
      const nav = sections(page);
      await expect(nav.getByRole("link")).toHaveText(tabs);
      const current = nav.locator("[aria-current=page]");
      await expect(current).toHaveText(active);
      await expect(current).toBeInViewport({ ratio: 0.99 });
      expect(await smallTargets(page), `menu ${path}`).toEqual([]);
      await page.keyboard.press("Escape");
      await expect(nav).toBeHidden();
    }
    await page.context().close();
  });

test("UX-03: halaman yang tidak boleh dibuka tetap punya jalan kembali", async ({
  browser,
}) => {
  const page = await session(browser, "oka");
  await page.goto(`/akun/proyek/${CODE}/rab`);
  await expect(page.getByText("Kontrak tidak tersedia")).toBeVisible();
  await page.screenshot({ path: `${SHOT_DIR}/akses-owner-360.png` });
  await page.getByRole("link", { name: "Proyek saya" }).click();
  await expect(page).toHaveURL(/\/akun$/);
  await page.context().close();
});

test("U10: isian tidak berpindah proyek saat berganti proyek", async ({
  browser,
}) => {
  const page = await session(browser, "tl");
  // Halaman sebelumnya disimpan tersembunyi oleh Next; hanya yang tampil diuji.
  const notes = page.locator("#catatan:visible");
  const open = async (name: string, code: string) => {
    await page.getByRole("link", { name }).click();
    await openMenu(page);
    await sections(page)
      .getByRole("link", { name: "Laporan", exact: true })
      .click();
    await page.getByRole("button", { name: "Laporan Hari Ini" }).click();
    await expect(page).toHaveURL(
      new RegExp(`/akun/proyek/${code}/laporan/${today}$`),
    );
    await expect(
      page.getByRole("region", { name: "Aksi laporan" }),
    ).toContainText(/Tersimpan pukul/, { timeout: 15_000 });
    if (!(await notes.isVisible()))
      await page.getByRole("button", { name: /^Catatan/ }).click();
  };
  const leave = async () => {
    await page.getByRole("link", { name: "Laporan harian" }).first().click();
    await page.getByRole("link", { name: "Proyek saya", exact: true }).click();
    await expect(page).toHaveURL(/\/akun$/);
  };
  await open(NAME, CODE);
  await notes.fill("Catatan milik proyek pertama");
  await leave();
  await open(OTHER_NAME, OTHER);
  await expect(notes).toHaveValue("");
  await notes.fill("Catatan milik proyek kedua");
  await leave();
  await open(NAME, CODE);
  await expect(notes).toHaveValue("Catatan milik proyek pertama");
  await page.context().close();
});

test("UX-04: laptop 1366 px dan zoom 200% tanpa luapan", async ({
  browser,
}) => {
  const page = await session(browser, "tl", 1366);
  for (const path of ["/dashboard", "/jadwal", "/laporan/mingguan/1", ""]) {
    await page.goto(`/akun/proyek/${CODE}${path}`);
    // 683 × 384 sama dengan ruang tampil 1366 × 768 pada zoom 200%.
    for (const [width, height] of [
      [1366, 768],
      [683, 384],
    ] as const) {
      await page.setViewportSize({ width, height });
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    }
  }
  await page.context().close();
});

test("T14-R1: sidebar 232 px, dapat diciutkan dan pilihannya diingat", async ({
  browser,
}) => {
  const page = await session(browser, "tl", 1366);
  await page.goto(`/akun/proyek/${CODE}/jadwal`);
  const sidebar = page.getByRole("complementary");
  const width = async () => (await sidebar.boundingBox())?.width;
  const nav = sections(page);
  await expect(nav.locator("[aria-current=page]")).toHaveText("Jadwal");
  await expect(
    page.getByRole("navigation", { name: "Bagian proyek" }),
  ).toHaveCount(0);
  expect(await width()).toBe(232);

  const toggle = page.getByRole("button", { name: "Ciutkan menu" });
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await toggle.press("Enter");
  await expect.poll(width).toBe(64);
  await page.reload();
  await expect.poll(width).toBe(64);
  // Diciutkan: nama menu tetap ada untuk pembaca layar dan tooltip.
  const rab = nav.getByRole("link", { name: "RAB", exact: true });
  await rab.focus();
  await expect(page.getByRole("tooltip")).toHaveText("RAB");
  await rab.press("Enter");
  await expect(page).toHaveURL(/\/rab$/);
  await expect(nav.locator("[aria-current=page]")).toHaveText("RAB");

  // Layar penuh menutupi sidebar.
  await page.getByRole("button", { name: "Lebarkan menu" }).click();
  await expect.poll(width).toBe(232);
  await page.getByRole("button", { name: "Layar penuh" }).first().click();
  const covered = await page.evaluate(
    () => !document.elementFromPoint(20, 200)?.closest("aside"),
  );
  expect(covered).toBe(true);
  await page.keyboard.press("Escape");
  await page.context().close();
});

test("T14-R1: halaman masuk tanpa sidebar", async ({ page }) => {
  await page.goto("/masuk");
  await expect(page.getByRole("button", { name: "Masuk" })).toBeVisible();
  await expect(page.getByRole("complementary")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /menu/i })).toHaveCount(0);
});
