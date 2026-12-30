import { expect, test, type Page } from "@playwright/test";
import { shotDir } from "./shots";

/** T01: contoh CCO & Addendum hanya baca, termasuk U08 dan perbandingan dua versi. */
const SHOT_DIR = shotDir("T01");
const U08 = "/proyek/uji-u08-pipa-transmisi/rab";
const SPAM = "/proyek/spam-zona-timur/rab";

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

async function openCco(page: Page, url: string) {
  await page.goto(url);
  await page.getByRole("tab", { name: "CCO & Addendum" }).click();
  await expect(
    page.getByRole("region", { name: "Ringkasan kontrak aktif" }),
  ).toBeVisible();
}

async function openChange(page: Page, number: string) {
  await page.getByRole("button", { name: `Buka ${number}` }).click();
  await expect(
    page.getByRole("region", { name: "Dokumen perubahan" }),
  ).toBeVisible();
}

const noEditActions = async (page: Page) => {
  for (const name of [
    "Buat perubahan",
    "Catat sebagai usulan",
    "Catat pengesahan",
    "Catat addendum dari usulan",
    "Aktifkan versi baru",
    "Simpan draf",
    "Batalkan draf",
    "Tambah pekerjaan",
  ])
    await expect(page.getByRole("button", { name })).toHaveCount(0);
};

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

    test("daftar, riwayat dan U08 dasar baru 41,67%", async ({ page }) => {
      await openCco(page, U08);
      await expect(page.getByText("Contoh hanya baca")).toBeVisible();
      const history = page.getByRole("region", { name: "Riwayat kontrak" });
      await expect(history).toContainText("Kontrak awal • v1");
      await expect(history).toContainText("Revisi jadwal 1 • v2");
      await noEditActions(page);
      await noHorizontalOverflow(page);
      await page.screenshot({
        path: `${SHOT_DIR}/cco-daftar-${vp.name}.png`,
        fullPage: true,
      });

      // U08: kontrak 1.000 → 1.200 m setelah realisasi 500 m.
      await openChange(page, "01/ADD/PPK-AB/XII/2026");
      const changed = page.getByRole("region", {
        name: "Pekerjaan yang berubah",
      });
      await expect(changed).toContainText("50,00% → 41,67%");
      await expect(
        page.getByRole("region", { name: "Syarat aktivasi" }),
      ).toBeVisible();
      await noEditActions(page);
      await expect(
        page.getByText(/Contoh hanya baca\. Pembuatan, pencatatan/),
      ).toBeVisible();
      await noHorizontalOverflow(page);
      await page.screenshot({
        path: `${SHOT_DIR}/cco-perbandingan-${vp.name}.png`,
        fullPage: true,
      });
    });
  });
}

test.describe("contoh CCO 1366", () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  test("U08 450 m ditahan: konflik 50 m, tabel tidak dapat diubah", async ({
    page,
  }) => {
    await openCco(page, U08);
    await openChange(page, "02/ADD/PPK-AB/XII/2026");
    const conflict = page.getByRole("region", { name: "Konflik realisasi" });
    await expect(conflict).toContainText(/kelebihan realisasi 50 m/);
    const checks = page.getByRole("region", { name: "Syarat aktivasi" });
    await expect(checks.locator('[data-check="konflik"]')).toHaveAttribute(
      "data-ok",
      "false",
    );
    await page.screenshot({
      path: `${SHOT_DIR}/cco-konflik-1366.png`,
      fullPage: true,
    });

    await page.getByRole("tab", { name: /^Pekerjaan/ }).click();
    const table = page.getByRole("table", { name: /Perubahan pekerjaan/ });
    await expect(table.locator('tr[data-conflict="true"]')).toHaveCount(1);
    await expect(page.getByLabel("Kurangi volume C.1")).toBeDisabled();
    await expect(page.getByRole("button", { name: /^Hapus / })).toHaveCount(0);
    await noEditActions(page);
    await noHorizontalOverflow(page);
    await page.screenshot({ path: `${SHOT_DIR}/cco-pekerjaan-1366.png` });
  });

  test("revisi jadwal: versi baru dan jadwal dasar hanya baca", async ({
    page,
  }) => {
    await openCco(page, U08);
    await openChange(page, "RJ-01/PPK-AB/XI/2026");
    await page.getByRole("tab", { name: "Jadwal" }).click();
    await expect(page.getByText("Versi tercatat • hanya baca")).toBeVisible();
    await page
      .getByRole("radio", { name: "Jadwal dasar Kontrak awal • v1" })
      .click();
    await expect(page.getByText("Versi lama • hanya baca")).toBeVisible();
    await noHorizontalOverflow(page);
    await page.screenshot({ path: `${SHOT_DIR}/cco-jadwal-dasar-1366.png` });
  });

  test("usulan CCO proyek aktif tidak mengubah kontrak aktif", async ({
    page,
  }) => {
    await openCco(page, SPAM);
    const summary = page.getByRole("region", {
      name: "Ringkasan kontrak aktif",
    });
    const before = await summary.textContent();
    await openChange(page, "CCO-01/PPK-AM/XII/2026");
    await page.getByRole("tab", { name: /^Pekerjaan/ }).click();
    await page.getByRole("radio", { name: "Biaya" }).click();
    await expect(page.getByLabel("Harga satuan baru E.1")).toBeDisabled();
    await noEditActions(page);
    await page.screenshot({ path: `${SHOT_DIR}/cco-biaya-1366.png` });
    await page.getByRole("button", { name: "Daftar perubahan" }).click();
    await expect(summary).toHaveText(before ?? "");
  });

  test("kontrak draf dan proyek tanpa perubahan", async ({ page }) => {
    await page.goto("/proyek/draf-transmisi-pipa/rab");
    await page.getByRole("tab", { name: "CCO & Addendum" }).click();
    await expect(
      page.getByText("Perubahan kontrak belum tersedia"),
    ).toBeVisible();

    await openCco(page, "/proyek/jalan-mekarwangi-ruas-3/rab");
    await expect(page.getByText("Belum ada perubahan kontrak")).toBeVisible();
    await page.screenshot({ path: `${SHOT_DIR}/cco-kosong-1366.png` });
  });
});
