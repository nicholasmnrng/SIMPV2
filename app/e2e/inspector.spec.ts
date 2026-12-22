import { shotDir } from "./shots";
import { expect, test, type Page } from "@playwright/test";

const SHOT_DIR = shotDir("T01B");
const SLUG = "spam-zona-timur";
const HOME = `/proyek/${SLUG}/inspector`;
const TODAY_FORM = `${HOME}/laporan/2026-12-22`;
const REVISION_FORM = `${HOME}/laporan/2026-12-21`;

/** PNG 1×1 valid agar pembuatan thumbnail di browser berhasil. */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

const VIEWPORTS = [
  { name: "360", width: 360, height: 800, mobile: true },
  { name: "390", width: 390, height: 844, mobile: true },
  { name: "768", width: 768, height: 1024, mobile: false },
  { name: "1366", width: 1366, height: 768, mobile: false },
] as const;

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

/** Tutup keyboard HP (blur) agar action bar tampil lagi. */
async function blur(page: Page) {
  await page.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur(),
  );
}

const choose = (page: Page, id: string) =>
  page.locator(`label[for="${id}"]`).click();

async function addFirstItem(page: Page) {
  await page.locator("#kegiatan-tambah").click();
  await page.getByRole("combobox", { name: "Cari pekerjaan" }).fill("pipa");
  const option = page
    .locator('[cmdk-item]:not([aria-disabled="true"])')
    .first();
  await expect(option).toBeVisible();
  await option.click();
}

/** Isi laporan hari ini sampai lengkap (tanpa material dan masalah). */
async function fillCompleteReport(page: Page) {
  await choose(page, "kondisi-ada-kegiatan");
  await addFirstItem(page);
  const volume = page.locator('input[id$="-volume"]').first();
  await volume.fill("2");
  await blur(page);
  await page.locator('input[type="file"][capture]').first().setInputFiles({
    name: "galian.png",
    mimeType: "image/png",
    buffer: PNG,
  });
  await expect(
    page.getByRole("button", { name: /Lihat foto galian\.png$/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Tambah Tukang" }).click();
  await page
    .getByRole("button", { name: "Tambah Pekerja", exact: true })
    .click();
  await page.locator("#jam-mulai").fill("07:30");
  await page.locator("#jam-selesai").fill("16:00");
  for (const p of ["pagi", "siang", "sore"])
    await choose(page, `cuaca-${p}-baik`);
  await choose(page, "material-tidak");
  await choose(page, "masalah-tidak");
  await blur(page);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
});

for (const vp of VIEWPORTS) {
  test.describe(`Inspector ${vp.name}px`, () => {
    test.use({
      viewport: { width: vp.width, height: vp.height },
      hasTouch: vp.mobile,
    });

    test("dashboard Inspector dan form pekerjaan", async ({ page }) => {
      await page.goto(HOME);
      const today = page.getByRole("region", { name: "Laporan hari ini" });
      await expect(today.getByText("Belum dibuat")).toBeVisible();
      await expect(page.getByText("Hari ke-170 • Minggu ke-25")).toBeVisible();
      await expect(page.getByText("Perbaiki LH-169")).toBeVisible();
      await expect(
        page.getByRole("region", { name: "Laporan terbaru" }).getByRole("link"),
      ).toHaveCount(5); // 4 laporan + tautan "Semua laporan"
      // Tidak memuat KPI Team Leader.
      await expect(
        page.getByRole("region", { name: "Ringkasan progres" }),
      ).toHaveCount(0);
      const nav = page.getByRole("navigation", { name: "Navigasi utama" });
      if (vp.width < 1024) {
        await expect(nav.getByRole("link")).toHaveCount(4);
        await expect(
          nav.getByRole("link", { name: "Beranda" }),
        ).toHaveAttribute("aria-current", "page");
      } else {
        await expect(nav).toBeHidden();
      }
      await expectNoHorizontalOverflow(page);
      await page.screenshot({
        path: `${SHOT_DIR}/inspector-dashboard-${vp.name}.png`,
        fullPage: true,
      });

      await today
        .getByRole("button", { name: "Buat laporan hari ini" })
        .click();
      await expect(page).toHaveURL(new RegExp(`${TODAY_FORM}$`));
      await expect(
        page.getByRole("heading", { name: "Laporan LH-170" }),
      ).toBeVisible();
      await expect(
        page.getByRole("navigation", { name: "Navigasi utama" }),
      ).toHaveCount(0);

      await choose(page, "kondisi-ada-kegiatan");
      await addFirstItem(page);
      const volume = page.locator('input[id$="-volume"]').first();
      await volume.fill("999999");
      await expect(
        page.getByText(/Volume melebihi sisa/).first(),
      ).toBeVisible();
      await volume.fill("1,5");
      await expect(page.getByText(/Volume melebihi sisa/)).toHaveCount(0);
      // Input mobile minimal 16 px.
      expect(await volume.evaluate((el) => getComputedStyle(el).fontSize)).toBe(
        "16px",
      );
      await blur(page);
      await expect(
        page.getByRole("region", { name: "Aksi laporan" }),
      ).toBeVisible();
      await expectNoHorizontalOverflow(page);
      await page.locator("#bagian-kegiatan").screenshot({
        path: `${SHOT_DIR}/form-pekerjaan-${vp.name}.png`,
      });

      await page.getByRole("button", { name: "Tambah Tukang" }).click();
      await page.getByRole("button", { name: "Tambah Tukang" }).click();
      await page.getByRole("button", { name: "Tambah Mandor" }).click();
      await expect(page.locator("#bagian-tenaga p[aria-live]")).toHaveText(
        "Total 3 orang",
      );
      await page.locator("#bagian-tenaga").screenshot({
        path: `${SHOT_DIR}/tenaga-kerja-${vp.name}.png`,
      });
    });
  });
}

test.describe("alur laporan (390 px)", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("simpan draf, muat ulang dan validasi saat kirim", async ({ page }) => {
    await page.goto(HOME);
    await page.getByRole("button", { name: "Buat laporan hari ini" }).click();
    await expect(page).toHaveURL(new RegExp(`${TODAY_FORM}$`));

    // Kirim kosong: validasi lengkap, fokus ke isian pertama yang salah.
    await page.getByRole("button", { name: "Preview Laporan" }).click();
    await expect(
      page.getByText(/isian perlu dilengkapi sebelum dikirim/),
    ).toBeVisible();
    await page.getByRole("button", { name: "Kirim laporan" }).click();
    await expect(
      page.getByText("Pilih kondisi kegiatan hari ini."),
    ).toBeVisible();
    await expect(page.locator("#kondisi-ada-kegiatan")).toBeFocused();

    // Draf parsial tersimpan otomatis.
    await choose(page, "kondisi-ada-kegiatan");
    await addFirstItem(page);
    await page.locator('input[id$="-volume"]').first().fill("3");
    await page.locator("#catatan").fill("Galian dimulai dari RW 05");
    await blur(page);
    await expect(page.getByText(/Tersimpan di perangkat pukul/)).toBeVisible();

    await page.reload();
    await expect(page.locator('input[id$="-volume"]').first()).toHaveValue("3");
    await expect(page.locator("#catatan")).toHaveValue(
      "Galian dimulai dari RW 05",
    );

    // Volume positif tanpa foto ditolak.
    await page.getByRole("button", { name: "Preview Laporan" }).click();
    await expect(page.getByText(/tambahkan minimal satu foto/)).toBeVisible();

    // Beranda menampilkan status draf.
    await page.goto(HOME);
    await expect(
      page.getByRole("button", { name: "Lanjutkan draf" }),
    ).toBeVisible();
  });

  test("foto: unggah gagal, coba lagi, pratinjau dan hapus", async ({
    page,
  }) => {
    await page.goto(HOME);
    await page.getByRole("button", { name: "Buat laporan hari ini" }).click();
    await choose(page, "kondisi-ada-kegiatan");
    await addFirstItem(page);
    const files = page.locator('input[type="file"][multiple]').first();
    await files.setInputFiles([
      { name: "foto-gagal.png", mimeType: "image/png", buffer: PNG },
      { name: "meteran.png", mimeType: "image/png", buffer: PNG },
    ]);
    await expect(page.getByText("Mengunggah foto…")).toBeVisible();
    await expect(
      page.getByText("Foto gagal diunggah. Ketuk Coba lagi."),
    ).toBeVisible();
    await page.getByRole("button", { name: "Coba lagi" }).click();
    await expect(
      page.getByText("Foto gagal diunggah. Ketuk Coba lagi."),
    ).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Lihat foto/ })).toHaveCount(
      2,
    );

    await page.getByRole("button", { name: "Lihat foto meteran.png" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Hapus foto" }).click();
    await expect(page.getByRole("button", { name: /^Lihat foto/ })).toHaveCount(
      1,
    );
  });

  test("kirim, minta revisi, kirim ulang dan setujui", async ({ page }) => {
    await page.goto(HOME);
    await page.getByRole("button", { name: "Buat laporan hari ini" }).click();
    await fillCompleteReport(page);
    await page.getByRole("button", { name: "Preview Laporan" }).click();
    await expect(
      page.getByRole("heading", { name: "Preview Laporan" }),
    ).toBeVisible();
    await expect(page.getByText(/isian perlu dilengkapi/)).toHaveCount(0);
    await page.screenshot({
      path: `${SHOT_DIR}/preview-laporan-390.png`,
      fullPage: true,
    });
    await page.getByRole("button", { name: "Kirim laporan" }).click();
    await expect(
      page.getByText(/Menunggu persetujuan Team Leader/),
    ).toBeVisible();

    // Ganti peran ke Team Leader: antrean memuat laporan baru.
    await page.goto(HOME);
    await page.getByRole("combobox", { name: "Peran simulasi" }).click();
    await page.getByRole("option", { name: "Team Leader" }).click();
    await expect(page).toHaveURL(new RegExp(`/proyek/${SLUG}$`));
    const queue = page.getByRole("region", { name: "Periksa laporan" });
    await expect(
      queue.getByRole("link", { name: "Harian LH-170" }),
    ).toBeVisible();
    await queue.getByRole("link", { name: "Harian LH-170" }).click();

    await page.getByRole("button", { name: "Minta revisi" }).click();
    await page.getByRole("button", { name: "Kirim permintaan" }).click();
    await expect(page.getByText("Alasan revisi wajib diisi.")).toBeVisible();
    await page.locator("#alasan-revisi").fill("Tambahkan foto meteran galian.");
    await page.getByRole("button", { name: "Kirim permintaan" }).click();
    await expect(page.getByText("Dikembalikan ke Inspector.")).toBeVisible();

    // Inspector memperbaiki dan mengirim ulang.
    await page.goto(HOME);
    await expect(
      page.getByRole("button", { name: "Perbaiki laporan" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Perbaiki laporan" }).click();
    await expect(page).toHaveURL(new RegExp(`${TODAY_FORM}$`));
    await expect(page.getByText("Perlu revisi dari Team Leader")).toBeVisible();
    await expect(
      page.getByRole("alert").getByText("Tambahkan foto meteran galian."),
    ).toBeVisible();
    await page.screenshot({ path: `${SHOT_DIR}/kondisi-revisi-390.png` });
    await page.getByRole("button", { name: "Preview Laporan" }).click();
    await page.getByRole("button", { name: "Kirim ulang" }).click();
    await expect(
      page.getByText(/Menunggu persetujuan Team Leader/),
    ).toBeVisible();

    await page.goto(`/proyek/${SLUG}`);
    await expect(queue.getByText("Revisi masuk")).toBeVisible();
    await queue.getByRole("link", { name: "Harian LH-170" }).click();
    await page.getByRole("button", { name: "Setujui" }).click();
    await expect(page.getByText("Disetujui").first()).toBeVisible();
    await page.goto(HOME);
    await expect(
      page
        .getByRole("region", { name: "Laporan hari ini" })
        .getByText("Sudah disetujui Team Leader."),
    ).toBeVisible();
  });
});

test.describe("revisi dan salin data (1366 px)", () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  test("laporan perlu revisi dari data awal dapat dikirim ulang", async ({
    page,
  }) => {
    await page.goto(REVISION_FORM);
    await expect(page.getByText("Perlu revisi dari Team Leader")).toBeVisible();
    await expect(
      page.getByRole("table", { name: "Kegiatan dan volume pekerjaan" }),
    ).toBeVisible();
    await page.screenshot({
      path: `${SHOT_DIR}/kondisi-revisi-1366.png`,
      fullPage: true,
    });
    await page.getByRole("button", { name: "Preview Laporan" }).click();
    await page.screenshot({
      path: `${SHOT_DIR}/preview-laporan-1366.png`,
      fullPage: true,
    });
    await page.getByRole("button", { name: "Kirim ulang" }).click();
    await expect(
      page.getByText(/Menunggu persetujuan Team Leader/),
    ).toBeVisible();

    await page.goto(`/proyek/${SLUG}`);
    const queue = page.getByRole("region", { name: "Periksa laporan" });
    await expect(
      queue.getByRole("link", { name: "Harian LH-169" }),
    ).toBeVisible();
    await expect(queue.getByText("Revisi masuk")).toBeVisible();
  });

  test("salin data kemarin tanpa volume dan foto", async ({ page }) => {
    await page.goto(HOME);
    await page.getByRole("button", { name: "Buat laporan hari ini" }).click();
    await page.getByRole("button", { name: "Salin data kemarin" }).click();
    const dialog = page.getByRole("dialog");
    await expect(
      dialog.getByText(/Volume, foto dan status laporan tidak ikut disalin/),
    ).toBeVisible();
    await dialog.getByRole("button", { name: "Salin", exact: true }).click();
    const volumes = page.locator('input[id$="-volume"]');
    expect(await volumes.count()).toBeGreaterThan(0);
    for (const v of await volumes.all()) await expect(v).toHaveValue("");
    await expect(page.getByRole("button", { name: /^Lihat foto/ })).toHaveCount(
      0,
    );
    await expect(page.locator("#jam-mulai")).toHaveValue("07:30");
  });
});
