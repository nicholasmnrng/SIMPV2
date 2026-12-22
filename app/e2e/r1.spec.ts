import { shotDir } from "./shots";
import { expect, test, type Page } from "@playwright/test";

/** T01B-R1: perubahan terarah. Screenshot hanya bagian yang berubah. */
const SLUG = "spam-zona-timur";
const HOME = `/proyek/${SLUG}/inspector`;
const SHOT_DIR = shotDir("T01B-R1");

async function newDraftWithItem(page: Page) {
  await page.goto(HOME);
  await page.getByRole("button", { name: "Buat laporan hari ini" }).click();
  await page.locator('label[for="kondisi-ada-kegiatan"]').click();
}

async function addItem(page: Page, search: string) {
  await page.locator("#kegiatan-tambah").click();
  await page.getByRole("combobox", { name: "Cari pekerjaan" }).fill(search);
  await page.locator('[cmdk-item]:not([aria-disabled="true"])').first().click();
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
});

test.describe("HP 390", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("jabatan sesuai template Excel", async ({ page }) => {
    await newDraftWithItem(page);
    const section = page.locator("#bagian-tenaga");
    for (const label of [
      "Manajemen Proyek",
      "Manager Lapangan",
      "Staff Administrasi",
      "Drafter",
      "Surveyor",
      "Operator",
      "Pelaksana",
      "Mandor",
      "Tukang",
      "Pekerja",
      "Flagman",
    ]) {
      await expect(
        section.getByRole("textbox", { name: label, exact: true }),
      ).toBeVisible();
    }
    await page.getByRole("button", { name: "Tambah Flagman" }).click();
    await page.getByRole("button", { name: "Tambah Drafter" }).click();
    await expect(section.getByText("Manajemen (1 orang)")).toBeVisible();
    await section.screenshot({ path: `${SHOT_DIR}/tenaga-kerja-390.png` });
  });

  test("sisa setelah hari ini menjumlahkan input item yang sama; dicatat oleh otomatis", async ({
    page,
  }) => {
    // Mode kolaborasi: anggota tim masuk sebagai pengguna aktif.
    await page.goto(`${HOME}/profil`);
    await page.locator('label[for="pengguna-aktif-Sari Wulandari"]').click();
    await newDraftWithItem(page);
    await addItem(page, "D.1");
    await addItem(page, "D.1");
    await expect(page.locator("#bagian-kegiatan select")).toHaveCount(0); // tanpa dropdown rutin
    await expect(page.getByText("Dicatat oleh Sari Wulandari")).toHaveCount(2);

    const volumes = page.locator('input[id$="-volume"]');
    const sisa = page.locator('p[id$="-volume-sisa"]');
    // Kontrak 4.800 − sampai kemarin 2.680,52 = 2.119,48.
    await expect(page.getByText("Sampai kemarin").first()).toBeVisible();
    await volumes.nth(0).fill("100,25");
    await volumes.nth(1).fill("19,23");
    await expect(sisa.nth(0)).toHaveText("Sisa setelah hari ini 2.000\u00a0m");
    await expect(sisa.nth(1)).toHaveText("Sisa setelah hari ini 2.000\u00a0m");
    await volumes.nth(1).fill("2019,24");
    await expect(sisa.nth(0)).toHaveText(
      "Sisa setelah hari ini \u22120,01\u00a0m",
    );
    // Kedua input ditandai karena total melebihi sisa.
    await expect(page.getByText(/Volume melebihi sisa/)).toHaveCount(2);
    await volumes.nth(1).fill("19,23");
    await page.evaluate(() =>
      (document.activeElement as HTMLElement | null)?.blur(),
    );
    await page
      .locator("#bagian-kegiatan li")
      .first()
      .screenshot({
        path: `${SHOT_DIR}/pekerjaan-sisa-live-390.png`,
      });
  });
});

test.describe("laptop 1366", () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  test("istilah dan prasyarat mingguan di dashboard Team Leader", async ({
    page,
  }) => {
    await page.goto(`/proyek/${SLUG}`);
    const summary = page.getByRole("region", { name: "Ringkasan progres" });
    await expect(summary.getByText("Minggu 24 belum disahkan")).toBeVisible();
    const queue = page.getByRole("region", { name: "Periksa laporan" });
    await expect(
      queue.getByText("Prasyarat belum lengkap: harian LH-168 belum disetujui"),
    ).toBeVisible();
    await expect(
      page
        .getByRole("region", { name: "Pekerjaan terlambat" })
        .getByRole("columnheader", { name: "Dampak ke progres" }),
    ).toBeVisible();
    await queue.screenshot({ path: `${SHOT_DIR}/antrean-prasyarat-1366.png` });
    await summary.screenshot({ path: `${SHOT_DIR}/ringkasan-minggu-1366.png` });

    // Setelah LH-168 disetujui, prasyarat lengkap.
    await queue.getByRole("link", { name: "Harian LH-168" }).click();
    await page.getByRole("button", { name: "Setujui" }).click();
    await page.goto(`/proyek/${SLUG}`);
    await expect(queue.getByText(/Prasyarat belum lengkap/)).toHaveCount(0);
  });

  test("tabel pekerjaan desktop: Sampai kemarin dan sisa live", async ({
    page,
  }) => {
    await newDraftWithItem(page);
    await addItem(page, "D.1");
    const table = page.getByRole("table", {
      name: "Kegiatan dan volume pekerjaan",
    });
    await expect(
      table.getByRole("columnheader", { name: "Sampai kemarin" }),
    ).toBeVisible();
    await page.locator('input[id$="-volume"]').first().fill("19,48");
    await expect(
      table.getByText("Sisa setelah hari ini 2.100\u00a0m"),
    ).toBeVisible();
    await page.locator("#masalah-ya").check({ force: true });
    await expect(page.getByLabel("Dampak ke progres (opsional)")).toBeVisible();
    await table.screenshot({ path: `${SHOT_DIR}/pekerjaan-tabel-1366.png` });
  });
});
