import { expect, test, type Page } from "@playwright/test";
import { shotDir } from "./shots";

/** T01: peran Owner hanya baca (PRD 03, UX-03). */
const SHOT_DIR = shotDir("T01");
const SLUG = "spam-zona-timur";
const OWNER = `/proyek/${SLUG}/owner`;

const VIEWPORTS = [
  { name: "360", width: 360, height: 800, mobile: true },
  { name: "390", width: 390, height: 844, mobile: true },
  { name: "768", width: 768, height: 1024, mobile: false },
  { name: "1366", width: 1366, height: 768, mobile: false },
] as const;

async function noHorizontalOverflow(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
}

const reports = (page: Page) =>
  page.getByRole("region", { name: "Laporan harian disetujui" });

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
});

for (const vp of VIEWPORTS) {
  test.describe(`viewport ${vp.name}px`, () => {
    test.use({
      viewport: { width: vp.width, height: vp.height },
      hasTouch: vp.mobile,
      isMobile: vp.mobile,
    });

    test("ringkasan resmi tanpa data internal", async ({ page }) => {
      await page.goto(OWNER);
      const summary = page.getByRole("region", { name: "Ringkasan progres" });
      await expect(summary.getByText("Progres resmi")).toBeVisible();
      await expect(summary.getByText("Sisa waktu pelaksanaan")).toBeVisible();
      await expect(summary.getByText("Progres sementara")).toHaveCount(0);
      await expect(summary.getByText("Perlu diperiksa")).toHaveCount(0);
      await expect(
        page.getByRole("region", { name: "Periksa laporan" }),
      ).toHaveCount(0);

      // Kurva S hanya rencana dan resmi.
      const curve = page.getByRole("region", { name: "Kurva S" });
      await expect(curve.locator("svg.recharts-surface").first()).toBeVisible();
      await expect(
        curve.getByRole("button", { name: /Sementara/ }),
      ).toHaveCount(0);
      await expect(curve.getByRole("button", { name: /Resmi/ })).toBeVisible();

      // Hanya laporan disetujui (seed: 18 dan 19 Des disetujui; 20 menunggu, 21 revisi).
      const list = reports(page).getByRole("listitem");
      await expect(list).toHaveCount(2);
      await expect(
        reports(page).getByText("Disetujui", { exact: true }),
      ).toHaveCount(2);
      await expect(
        reports(page).getByText(/Menunggu|Perlu revisi|Draf/),
      ).toHaveCount(0);

      // Tidak ada tombol ubah, kirim, setujui atau unduhan palsu.
      for (const name of [/Setujui/, /Minta revisi/, /Buat Laporan/, /Unduh/]) {
        await expect(page.getByRole("button", { name })).toHaveCount(0);
      }
      await expect(
        page.getByRole("combobox", { name: "Peran simulasi" }),
      ).toContainText("Owner");
      await noHorizontalOverflow(page);
      await page.screenshot({
        path: `${SHOT_DIR}/owner-ringkasan-${vp.name}.png`,
        fullPage: true,
      });
    });

    test("laporan disetujui dibuka hanya baca", async ({ page }) => {
      await page.goto(OWNER);
      await reports(page).getByRole("link").first().click();
      await expect(page).toHaveURL(/\/owner\/laporan\/2026-12-19$/);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(
        page.getByText("Disetujui", { exact: true }).first(),
      ).toBeVisible();
      await expect(page.getByRole("button", { name: /^Ubah/ })).toHaveCount(0);
      await expect(page.getByRole("heading", { name: "Riwayat" })).toHaveCount(
        0,
      );
      await expect(
        page.getByRole("button", { name: /Setujui|Minta revisi/ }),
      ).toHaveCount(0);
      await noHorizontalOverflow(page);
      await page.screenshot({
        path: `${SHOT_DIR}/owner-laporan-${vp.name}.png`,
      });
    });
  });
}

test.describe("batas akses Owner", () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  test("menu dan pemilih proyek hanya proyek yang ditugaskan", async ({
    page,
  }) => {
    await page.goto(OWNER);
    const nav = page.getByRole("navigation", { name: "Menu proyek" });
    await expect(nav.getByRole("link")).toHaveCount(1);
    await expect(
      nav.getByRole("link", { name: "Ringkasan resmi" }),
    ).toHaveAttribute("aria-current", "page");
    await expect(nav.getByText("RAB & Jadwal")).toHaveCount(0);

    await page.getByRole("combobox", { name: "Pilih proyek" }).click();
    await expect(page.getByRole("option")).toHaveCount(2);
    await page.getByRole("option", { name: /Laboratorium|Blok C/ }).click();
    await expect(page).toHaveURL(/\/proyek\/lab-terpadu-blok-c\/owner$/);
  });

  test("proyek tidak ditugaskan dan laporan belum disetujui tertutup", async ({
    page,
  }) => {
    await page.goto("/proyek/jalan-mekarwangi-ruas-3/owner");
    await expect(
      page.getByRole("heading", {
        name: "Proyek ini tidak ditugaskan kepada Anda",
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Ringkasan progres" }),
    ).toHaveCount(0);
    await page.screenshot({ path: `${SHOT_DIR}/owner-tanpa-akses-1366.png` });

    await page.goto("/proyek/jalan-mekarwangi-ruas-3/owner/laporan/2026-12-21");
    await expect(page).toHaveURL(/\/proyek\/jalan-mekarwangi-ruas-3\/owner$/);

    // 20 Des masih menunggu persetujuan; 21 Des perlu revisi.
    for (const date of ["2026-12-20", "2026-12-21"]) {
      await page.goto(`${OWNER}/laporan/${date}`);
      await expect(
        page.getByText("belum disetujui sehingga belum dapat dilihat"),
      ).toBeVisible();
    }
  });

  test("alur Inspector → Team Leader → Owner", async ({ page }) => {
    // Laporan 20 Des dikirim Inspector (seed) dan menunggu Team Leader.
    await page.goto(`${OWNER}`);
    await expect(reports(page).getByRole("listitem")).toHaveCount(2);

    await page.goto(`/proyek/${SLUG}/periksa/2026-12-20`);
    await page.getByRole("button", { name: "Setujui" }).click();
    await expect(
      page.getByText("Disetujui", { exact: true }).first(),
    ).toBeVisible();

    await page.getByRole("combobox", { name: "Peran simulasi" }).click();
    await page.getByRole("option", { name: "Owner" }).click();
    await expect(page).toHaveURL(new RegExp(`${OWNER}$`));
    await expect(reports(page).getByRole("listitem")).toHaveCount(3);
    await reports(page).getByRole("link").first().click();
    await expect(page).toHaveURL(/\/owner\/laporan\/2026-12-20$/);
    await expect(
      page.getByText("Disetujui", { exact: true }).first(),
    ).toBeVisible();
  });
});
