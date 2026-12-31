import { loadEnvConfig } from "@next/env";
import { type Browser, expect, type Page, test } from "@playwright/test";
import {
  addMember,
  approveDay,
  cleanup,
  createProject,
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
import { shotDir } from "./shots";

/** T10: masuk → Proyek Saya → dashboard sesuai peran, angka dan akses (PRD 11, U10). */
loadEnvConfig(process.cwd());
const SHOT_DIR = shotDir("T10");
const tag = runTag();
const mail = (who: string) => `${who}.${tag.toLowerCase()}@uji.simp.local`;
const CODE = `E2E-D-${tag}`;
const EMPTY = `E2E-K-${tag}`;
const DRAFT = `E2E-R-${tag}`;
const NAME =
  "Pembangunan Jaringan Pipa Distribusi Utama Perumahan Sejahtera Tahap II";
const { start, requiredDays, today } = testCalendar();
const home = (code: string) => `/akun/proyek/${code}/dashboard`;

let db: Db;
let users: string[] = [];
const projects: string[] = [];
let pipe = "";
let dig = "";
let projectId = "";

test.describe.configure({ mode: "serial" });
test.setTimeout(60_000);

const items = [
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
    targets: { 1: 50, 2: 10, 3: 20, 4: 10, 6: 10 },
  });
  projectId = main.projectId;
  [dig = "", pipe = ""] = main.itemIds;
  const other = await seedActiveProject(admin, {
    code: EMPTY,
    name: "Gedung Uji Tanpa Laporan",
    start: today,
    mail: (who) => mail(`kosong-${who}`),
    people: { pic: { name: "Budi PIC", role: "inspector", pic: true } },
    items,
  });
  const draft = await createProject(admin, DRAFT, "Jalan Uji Draf");
  projects.push(projectId, other.projectId, draft);
  users = [...Object.values(main.userIds), ...Object.values(other.userIds)];
  for (const project_id of [other.projectId, draft])
    for (const [who, role] of [
      ["tl", "team_leader"],
      ["oka", "owner"],
    ] as const)
      await addMember(admin, {
        project_id,
        user_id: main.userIds[who] ?? "",
        role,
        active_from: start,
      });

  db = await signedInClient(mail("tl"));
  const [first = "", ...rest] = requiredDays(1);
  await approveDay(db, projectId, first, { [dig]: "250", [pipe]: "400" });
  for (const d of rest) await approveDay(db, projectId, d);
  await sealWeek(db, projectId, 1, [
    { id: dig, daily: "250" },
    { id: pipe, daily: "400", measured: "390", reason: "Ukur bersama" },
  ]);
  await approveDay(db, projectId, requiredDays(2)[0] ?? "", { [pipe]: "30" });
});

test.afterAll(async () => {
  const admin = serviceClient();
  for (const p of projects) await removeProjectFiles(admin, p);
  await cleanup(admin, projects, users);
});

async function session(
  browser: Browser,
  who: string,
  viewport = { width: 1366, height: 768 },
): Promise<Page> {
  const context = await browser.newContext({
    viewport,
    locale: "id-ID",
    timezoneId: "Asia/Jakarta",
  });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page).toHaveURL(/\/masuk$/);
  await page.getByLabel("Email").fill(mail(who));
  await page.getByLabel("Kata sandi").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Masuk" }).click();
  await expect(page).toHaveURL(/\/akun$/);
  return page;
}

const shots = async (
  page: Page,
  name: string,
  widths = [360, 390, 768, 1366],
) => {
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
};
const summary = (page: Page) =>
  page.getByRole("region", { name: "Ringkasan progres" });

test("Team Leader: Proyek Saya → dashboard, angka sama dengan Mingguan dan jadwal", async ({
  browser,
}) => {
  const page = await session(browser, "tl");
  await page.goto("/");
  await expect(page).toHaveURL(/\/akun$/);
  await page.getByRole("link", { name: NAME }).click();
  await expect(page).toHaveURL(new RegExp(`${home(CODE)}$`));
  await expect(page.getByText("Data simulasi")).toHaveCount(0);

  // 250/500 × 50% + 390/1000 × 50% = 44,5%; sementara + 30 m = 46%.
  const kpi = summary(page);
  await expect(kpi).toContainText("44,50%");
  await expect(kpi).toContainText("46,00%");
  await expect(kpi).toContainText("Target 50,00%");
  await expect(kpi).toContainText("−5,50 poin");
  await page.getByRole("button", { name: "Tabel" }).click();
  const row = page.getByRole("row").filter({ hasText: /^1/ }).first();
  await expect(row).toContainText("44,50%");
  await expect(row).toContainText("50,00%");
  await expect(row).toContainText("−5,50");
  await page.getByRole("button", { name: "Kumulatif" }).click();
  await expect(
    page.getByRole("region", { name: "Pekerjaan terlambat" }),
  ).toContainText("Pemasangan pipa");
  const queue = page.getByRole("region", { name: "Periksa laporan" });
  await expect(queue).toContainText("Mingguan 2");
  await expect(
    page.getByRole("region", { name: "Dokumentasi terbaru" }).locator("img"),
  ).toHaveCount(3);
  await shots(page, "team-leader");

  await queue.getByRole("link", { name: "Mingguan 2" }).click();
  await expect(page).toHaveURL(/\/laporan\/mingguan\/2$/);
  await page.goto(`/akun/proyek/${CODE}/laporan/mingguan`);
  const weekly = page.getByRole("region", { name: "Progres proyek" });
  await expect(weekly).toContainText("44,50%");
  await expect(weekly).toContainText("46,00%");
  await expect(weekly).toContainText("−5,50 poin");
  await page.context().close();
});

test("Inspector: satu tombol utama sesuai status hari ini", async ({
  browser,
}) => {
  const page = await session(browser, "ani", { width: 360, height: 800 });
  await page.goto(home(CODE));
  const card = page.getByRole("region", { name: "Laporan hari ini" });
  await expect(
    card.getByRole("button", { name: "Buat Laporan" }),
  ).toBeVisible();
  await expect(summary(page)).toHaveCount(0);
  await shots(page, "inspector", [360, 390, 768]);
  await page.setViewportSize({ width: 360, height: 800 });
  await card.getByRole("button", { name: "Buat Laporan" }).click();
  await expect(page).toHaveURL(new RegExp(`/laporan/${today}$`));
  await page.goto(home(CODE));
  await expect(
    card.getByRole("link", { name: "Lanjutkan Draf" }),
  ).toBeVisible();
  await page.context().close();
});

test("Engineer membaca dashboard tim tanpa tindakan pengesahan", async ({
  browser,
}) => {
  const page = await session(browser, "eko");
  await page.goto(home(CODE));
  await expect(summary(page)).toContainText("44,50%");
  await expect(page.getByRole("button", { name: /Sahkan/ })).toHaveCount(0);
  // Pengesahan mingguan bukan antrean Engineer; catatan belum ada.
  const review = page.getByRole("region", { name: "Pemeriksaan teknis" });
  await expect(review).toContainText("Tidak ada laporan yang menunggu");
  await expect(review).not.toContainText("Mingguan");
  await expect(
    page.getByRole("region", { name: "Riwayat catatan" }),
  ).toContainText("Belum ada catatan.");
  await page.context().close();
});

test("Owner: hanya hasil resmi dan laporan disetujui", async ({ browser }) => {
  const page = await session(browser, "oka");
  await page.getByRole("link", { name: NAME }).click();
  const kpi = summary(page);
  await expect(kpi).toContainText("44,50%");
  await expect(kpi).toContainText("−5,50 poin");
  await expect(page.getByText(/sementara/i)).toHaveCount(0);
  await expect(page.getByText("46,00%")).toHaveCount(0);
  await expect(page.getByText("Perlu diperiksa")).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: /RAB|Jadwal|CCO|Tim/ }),
  ).toHaveCount(0);
  await shots(page, "owner");

  const reports = page.getByRole("list", { name: "Laporan harian disetujui" });
  await reports.getByRole("link").last().click();
  await expect(
    page.getByRole("heading", { name: /^Laporan LH-/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Pekerjaan dan volume" }),
  ).toContainText("Pemasangan pipa HDPE");
  await expect(
    page.getByRole("main").getByText(/Alasan|Riwayat laporan|Catatan Engineer/),
  ).toHaveCount(0);
  await shots(page, "owner-laporan", [360, 1366]);
  // Draf, RAB dan hasil ukur internal tetap tertutup lewat alamat langsung.
  await page.goto(`/akun/proyek/${CODE}/laporan/${today}`);
  await expect(page.getByText("belum disetujui")).toBeVisible();
  for (const path of ["rab", "jadwal", "cco", "kontrak"]) {
    await page.goto(`/akun/proyek/${CODE}/${path}`);
    await expect(page.getByText("Kontrak tidak tersedia")).toBeVisible();
  }
  await page.context().close();
});

test("proyek kosong dan proyek draf", async ({ browser }) => {
  const page = await session(browser, "tl");
  await page.goto(home(EMPTY));
  await expect(
    summary(page).getByText("Belum ada", { exact: true }),
  ).toHaveCount(2);
  await expect(page.getByText("Belum ada dokumentasi.")).toBeVisible();
  await expect(page.getByText("Tidak ada masalah terbuka.")).toBeVisible();
  await expect(
    page.getByText("Dihitung setelah hasil ukur mingguan pertama disahkan."),
  ).toBeVisible();
  await shots(page, "kosong", [360, 1366]);
  await page.goto(home(DRAFT));
  await expect(
    page.getByRole("heading", { name: "Proyek belum berjalan" }),
  ).toBeVisible();
  await shots(page, "draf", [360, 1366]);
  await page.context().close();

  const owner = await session(browser, "oka");
  await owner.goto(home(EMPTY));
  await expect(
    summary(owner).getByText("Belum ada", { exact: true }),
  ).toBeVisible();
  await owner.goto(home(DRAFT));
  await expect(owner.getByText("Proyek belum berjalan.")).toBeVisible();
  await owner.goto(home("E2E-TIDAK-ADA"));
  await expect(owner.getByText("Proyek tidak ditemukan")).toBeVisible();
  await owner.context().close();
});
