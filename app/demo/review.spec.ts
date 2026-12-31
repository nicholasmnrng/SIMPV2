import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { loadEnvConfig } from "@next/env";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { pageReady } from "../e2e/shots";
import { CODE, PEOPLE, SHOWCASE, type Who } from "./data";
import { assertLocal, passwords } from "./support";

/**
 * Hasil akhir setiap peran pada SIM-PIPA-01, 1366 × 768. Hanya membuka halaman;
 * data demonstrasi tidak diubah. Jalankan:
 * npx playwright test -c demo/review.config.ts
 */
loadEnvConfig(process.cwd());
const SHOTS = "test-results/demo-akhir";
const OUT = SHOTS;
const BASE = `/akun/proyek/${CODE}`;

test.beforeAll(() => {
  assertLocal();
  mkdirSync(SHOTS, { recursive: true });
  mkdirSync(OUT, { recursive: true });
});

async function open(browser: Browser, who: Who): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width: 1366, height: 768 },
    locale: "id-ID",
    timezoneId: "Asia/Jakarta",
  });
  const page = await context.newPage();
  await page.goto("/masuk");
  await page.getByLabel("Email").fill(PEOPLE[who].email);
  await page.getByLabel("Kata sandi").fill(passwords()[who]);
  await page.getByRole("button", { name: "Masuk" }).click();
  await expect(page).toHaveURL(/\/akun$/);
  return page;
}

async function shot(page: Page, path: string, name: string) {
  await page.goto(path === "/akun" ? path : `${BASE}${path}`);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  await pageReady(page);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
  const height = await page.evaluate(
    () => document.documentElement.scrollHeight,
  );
  for (let i = 0; i < 5 && (i === 0 || i * 640 < height - 128); i++) {
    await page.evaluate((top) => window.scrollTo(0, top), i * 640);
    await page.waitForTimeout(150);
    await page.screenshot({
      path: `${SHOTS}/${name}-layar${i + 1}-1366.png`,
      animations: "disabled",
      maskColor: "#d5dbe1",
      mask: [
        page.getByText(/\S+@\S+\.\S+/),
        page.locator(`[data-project]:not([data-project="${CODE}"])`),
      ],
    });
  }
}

const VIEWS: [Who, [string, string][]][] = [
  [
    "admin",
    [
      ["/akun", "admin-daftar-proyek"],
      ["", "admin-tim"],
      ["/dashboard", "admin-dashboard"],
    ],
  ],
  [
    "tl",
    [
      ["/dashboard", "tl-dashboard"],
      ["/kontrak", "tl-kontrak"],
      ["/rab", "tl-rab"],
      ["/jadwal", "tl-jadwal"],
      ["/cco", "tl-cco"],
      [`/laporan/${SHOWCASE}`, "tl-laporan-harian"],
      ["/laporan/mingguan", "tl-mingguan"],
      ["/dokumen?jenis=mingguan", "tl-arsip"],
      ["/dokumen?jenis=jadwal", "tl-arsip-jadwal"],
    ],
  ],
  ["pic", [["/dashboard", "pic-dashboard"]]],
  [
    "ins",
    [
      ["/dashboard", "inspector-dashboard"],
      ["/laporan?bulan=2026-10", "inspector-daftar-laporan"],
      [`/laporan/${SHOWCASE}`, "inspector-laporan-harian"],
    ],
  ],
  [
    "eng",
    [
      ["/dashboard", "engineer-dashboard"],
      [`/laporan/${SHOWCASE}?versi=0`, "engineer-catatan"],
    ],
  ],
  [
    "owner",
    [
      ["/akun", "owner-daftar-proyek"],
      ["/dashboard", "owner-dashboard"],
      [`/laporan/${SHOWCASE}`, "owner-laporan-harian"],
      ["/laporan/mingguan/5/rekap", "owner-rekap-minggu-5"],
      ["/laporan/bulanan/1", "owner-rekap-bulanan"],
      ["/dokumen?jenis=mingguan", "owner-dokumen"],
      ["/dokumen?jenis=jadwal", "owner-time-schedule"],
    ],
  ],
];
for (const [who, views] of VIEWS)
  test(`tampilan ${who}`, async ({ browser }) => {
    const page = await open(browser, who);
    for (const [path, name] of views) await shot(page, path, name);
    await page.context().close();
  });

test("dashboard proyek selesai: Inspector, Engineer dan penanda Hari ini", async ({
  browser,
}) => {
  const ins = await open(browser, "ins");
  await ins.goto(`${BASE}/dashboard`);
  await expect(
    ins.getByRole("region", { name: "Status laporan harian" }),
  ).toContainText("Disetujui27");
  await expect(
    ins.getByRole("region", { name: "Laporan terakhir" }).getByRole("listitem"),
  ).toHaveCount(5);
  await expect(
    ins.getByRole("region", { name: "Dokumentasi terbaru" }).locator("img"),
  ).toHaveCount(4);
  await ins.context().close();

  const eng = await open(browser, "eng");
  await eng.goto(`${BASE}/dashboard`);
  await expect(
    eng.getByRole("region", { name: "Pemeriksaan teknis" }),
  ).toContainText("Tidak ada laporan yang menunggu pemeriksaan.");
  const curve = eng.getByRole("region", { name: "Kurva S" });
  await expect(curve).toContainText("Periode kontrak berakhir 31 Okt 2026.");
  await expect(curve.getByText("Hari ini", { exact: true })).toHaveCount(0);
  await eng
    .getByRole("region", { name: "Riwayat catatan" })
    .getByRole("link", { name: /^LH-002/ })
    .click();
  await expect(eng).toHaveURL(new RegExp(`/laporan/${SHOWCASE}\\?versi=0$`));
  // Dashboard sebelumnya tetap ada di DOM dalam keadaan tersembunyi.
  await expect(
    eng.getByRole("paragraph").filter({ hasText: `${PEOPLE.eng.name} •` }),
  ).toBeVisible();
  await expect(
    eng.getByRole("button", { name: /Setujui|Minta revisi|Sahkan/ }),
  ).toHaveCount(0);
  await eng.context().close();
});

test("PDF Time Schedule R2 dan arsip R1", async ({ browser }) => {
  const page = await open(browser, "owner");
  await page.goto(`${BASE}/dokumen?jenis=jadwal`);
  for (const no of [1, 2]) {
    const href = await page
      .getByRole("link", {
        name: new RegExp(`^Buka PDF Time Schedule s\\.d\\. Minggu 5 R${no}`),
      })
      .getAttribute("href");
    const res = await page.request.get(href ?? "");
    expect(res.status()).toBe(200);
    const body = await res.body();
    writeFileSync(`${OUT}/time-schedule-r${no}.pdf`, body);
    console.log(`R${no}`, createHash("sha256").update(body).digest("hex"));
  }
  await page.context().close();
});
