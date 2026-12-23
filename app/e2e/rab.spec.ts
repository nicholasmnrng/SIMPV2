import { expect, test, type Locator, type Page } from "@playwright/test";
import { shotDir } from "./shots";

const SHOT_DIR = shotDir("T01C-1");
const ACTIVE = "/proyek/spam-zona-timur/rab";
const DRAFT = "/proyek/draf-transmisi-pipa/rab";
const LOAD = "/proyek/draf-uji-320-item/rab";
const P = "draf-transmisi-pipa";

const cell = (page: Page, id: string, field: string) =>
  page.locator(`[data-row-id="${P}:${id}"][data-field="${field}"]`);
const row = (page: Page, id: string) =>
  page.locator(`tr[data-row="${P}:${id}"]`);
const stat = (page: Page, label: string) =>
  page
    .getByRole("region", { name: "Ringkasan RAB" })
    .locator("div")
    .filter({ hasText: label })
    .locator("dd")
    .first();

async function noHorizontalOverflow(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
}

async function paste(target: Locator, text: string) {
  await target.focus();
  await target.evaluate((el, t) => {
    const dt = new DataTransfer();
    dt.setData("text/plain", t);
    el.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData: dt,
        bubbles: true,
        cancelable: true,
      }),
    );
  }, text);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
});

const VIEWPORTS = [
  { name: "390", width: 390, height: 844, mobile: true },
  { name: "768", width: 768, height: 1024, mobile: false },
  { name: "1366", width: 1366, height: 768, mobile: false },
  { name: "1920", width: 1920, height: 1080, mobile: false },
] as const;

for (const vp of VIEWPORTS) {
  test.describe(`RAB ${vp.name}px`, () => {
    test.use({
      viewport: { width: vp.width, height: vp.height },
      hasTouch: vp.mobile,
    });

    test("kontrak aktif hanya baca dengan tiga tab", async ({ page }) => {
      await page.goto(ACTIVE);
      await expect(page.getByRole("tab")).toHaveText([
        "RAB",
        "Time Schedule",
        "CCO & Addendum",
      ]);
      await expect(page.getByRole("tab", { name: "RAB" })).toHaveAttribute(
        "aria-selected",
        "true",
      );
      await expect(page.getByText("Aktif • hanya baca")).toBeVisible();
      await expect(
        page.getByText(/RAB kontrak aktif hanya dapat dibaca/),
      ).toBeVisible();
      // T01C-1-R1: kontrak aktif tanpa tindakan ubah, tombol disembunyikan di semua ukuran.
      for (const b of ["Import Excel", "Tambah kelompok", "Tambah pekerjaan"])
        await expect(page.getByRole("button", { name: b })).toHaveCount(0);
      await expect(stat(page, "Total bobot")).toHaveText("100,00%");
      await expect(page.locator('[data-field="volume"]')).toHaveCount(0); // tidak ada input
      if (vp.mobile) {
        await page
          .getByRole("list", { name: "Daftar RAB" })
          .getByRole("button")
          .nth(1)
          .click();
        await expect(
          page.getByRole("dialog").getByText("Kontrak aktif • hanya baca"),
        ).toBeVisible();
        await page.getByRole("button", { name: "Selesai" }).click();
      } else {
        await expect(page.getByRole("table")).toBeVisible();
      }
      await noHorizontalOverflow(page);
      await page.screenshot({ path: `${SHOT_DIR}/rab-aktif-${vp.name}.png` });

      // T01C-2: Time Schedule tersedia. T01: tab CCO berisi contoh hanya baca.
      await page.getByRole("tab", { name: "Time Schedule" }).click();
      await expect(page.getByText("Jadwal aktif • terkunci")).toBeVisible();
      await page.getByRole("tab", { name: "CCO & Addendum" }).click();
      await expect(
        page.getByRole("region", { name: "Ringkasan kontrak aktif" }),
      ).toBeVisible();
      await expect(page.getByText("Contoh hanya baca")).toBeVisible();
    });

    test("draf 38 item: ringkasan, hierarki dan pencarian", async ({
      page,
    }) => {
      await page.goto(DRAFT);
      await expect(stat(page, "Jumlah item")).toHaveText("38");
      await expect(stat(page, "Total bobot")).toHaveText("100,00%");
      await page
        .getByRole("searchbox", { name: "Cari kode atau uraian" })
        .fill("IV.B.9");
      if (vp.mobile) {
        await expect(
          page.getByRole("list", { name: "Daftar RAB" }).getByRole("listitem"),
        ).toHaveCount(3);
        await page.getByRole("button", { name: /IV\.B\.9 Air valve/ }).click();
        await page.getByLabel("Volume").fill("5");
        await page.getByRole("button", { name: "Selesai" }).click();
        await expect(
          page.getByText("Ada perubahan belum disimpan"),
        ).toBeVisible();
      } else {
        await expect(page.locator("tbody tr")).toHaveCount(3); // IV, IV.B, IV.B.9
      }
      await noHorizontalOverflow(page);
      await page
        .getByRole("searchbox", { name: "Cari kode atau uraian" })
        .fill("");
      await page.screenshot({
        path: `${SHOT_DIR}/rab-draf-${vp.name}.png`,
        fullPage: vp.mobile,
      });
    });
  });
}

test.describe("draf 1366 px", () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  test("menu RAB & Jadwal aktif untuk Team Leader", async ({ page }) => {
    await page.goto("/proyek/spam-zona-timur");
    const link = page
      .getByRole("navigation", { name: "Menu proyek" })
      .getByRole("link", { name: "RAB & Jadwal" });
    await link.click();
    await expect(page).toHaveURL(/\/proyek\/spam-zona-timur\/rab$/);
    await expect(link).toHaveAttribute("aria-current", "page");
  });

  test("edit sel, Enter, validasi langsung, volume nol, simpan dan batalkan", async ({
    page,
  }) => {
    await page.goto(DRAFT);
    const vol = cell(page, "I.1", "volume");
    await vol.fill("2");
    await vol.press("Enter");
    await expect(cell(page, "I.2", "volume")).toBeFocused();
    await expect(row(page, "I.1").locator("td").nth(4)).toHaveText(
      "1.300.000,00",
    );

    // Validasi langsung pada sel.
    await cell(page, "I.2", "volume").fill("-1");
    await expect(cell(page, "I.2", "volume")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    await expect(page.getByText("Tidak boleh negatif.")).toBeVisible();
    await cell(page, "I.3", "code").fill("1");
    await expect(
      page
        .getByText("2 isian perlu diperbaiki")
        .or(page.getByText("3 isian perlu diperbaiki")),
    ).toBeVisible();
    await cell(page, "I.3", "code").focus();
    await expect(page.getByText(/Kode ganda "1"/)).toBeVisible();
    await page.screenshot({ path: `${SHOT_DIR}/validasi-sel-1366.png` });
    await cell(page, "I.3", "code").fill("3");
    await cell(page, "I.2", "volume").fill("0");
    await expect(row(page, "I.2").locator("td").nth(4)).toHaveText("0,00");
    await expect(row(page, "I.2").locator("td").nth(5)).toHaveText("0,00%");
    await expect(
      row(page, "I.2").getByLabel("Volume nol: nilai dan bobot 0."),
    ).toBeVisible();

    // Simpan, muat ulang, lalu batalkan perubahan berikutnya.
    await page.getByRole("button", { name: "Simpan", exact: true }).click();
    await expect(page.getByText(/Draf tersimpan pukul/)).toBeVisible();
    await page.reload();
    await expect(cell(page, "I.1", "volume")).toHaveValue("2");
    await cell(page, "I.1", "volume").fill("9");
    await page.getByRole("button", { name: "Batalkan" }).click();
    await expect(cell(page, "I.1", "volume")).toHaveValue("2");
    await expect(page.getByText("Semua perubahan tersimpan")).toBeVisible();
  });

  test("paste beberapa sel dari Excel menambah baris bila perlu", async ({
    page,
  }) => {
    await page.goto(DRAFT);
    await paste(
      cell(page, "II.1", "description"),
      "Galian manual\tm³\t12,5\t45.000\nUrugan pasir\tm³\t3\t210.000\nBaris tambahan\tm\t1\t1.000\n",
    );
    await expect(
      page.getByText("12 sel ditempel dari clipboard."),
    ).toBeVisible();
    await expect(cell(page, "II.1", "description")).toHaveValue(
      "Galian manual",
    );
    await expect(cell(page, "II.2", "unitPrice")).toHaveValue("210.000");
    await expect(row(page, "II.1").locator("td").nth(4)).toHaveText(
      "562.500,00",
    );
    // Baris ketiga dibuat sebagai item baru di kelompok II.
    await expect(
      page.locator('[data-field="description"][value="Baris tambahan"]'),
    ).toHaveAttribute("aria-label", "Uraian pekerjaan II.3");
  });

  test("hierarki: tambah, collapse, hapus dengan konfirmasi", async ({
    page,
  }) => {
    await page.goto(DRAFT);
    await page.getByRole("button", { name: "Tambah kelompok" }).click();
    await expect(
      page.locator('[aria-label="Uraian pekerjaan VI"]'),
    ).toBeFocused();
    await page.keyboard.type("Pekerjaan Akhir");
    await page
      .getByRole("button", { name: "Tambah pekerjaan di VI", exact: true })
      .click();
    await expect(
      page.locator('[aria-label="Uraian pekerjaan VI.1"]'),
    ).toBeFocused();

    await page.getByRole("button", { name: "Tutup IV", exact: true }).click();
    await expect(row(page, "IV.A.1")).toHaveCount(0);
    await page.getByRole("button", { name: "Buka IV", exact: true }).click();
    await expect(row(page, "IV.A.1")).toHaveCount(1);

    const before = await stat(page, "Nilai pekerjaan").textContent();
    await page.getByRole("button", { name: "Hapus IV.A", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("beserta 9 baris");
    await dialog.getByRole("button", { name: "Batal" }).click();
    await expect(row(page, "IV.A")).toHaveCount(1);
    await page.getByRole("button", { name: "Hapus IV.A", exact: true }).click();
    await dialog.getByRole("button", { name: "Hapus" }).click();
    await expect(row(page, "IV.A")).toHaveCount(0);
    await expect(stat(page, "Jumlah item")).toHaveText("30"); // 38 + VI.1 − 9
    expect(await stat(page, "Nilai pekerjaan").textContent()).not.toBe(before);
  });

  test("sticky header, kolom identitas dan layar penuh", async ({ page }) => {
    await page.goto(DRAFT);
    const scroller = page.locator("table").locator("xpath=..");
    const headTop = async () =>
      (await page.locator("thead th").first().boundingBox())!.y;
    const top0 = await headTop();
    await scroller.evaluate((el) => el.scrollBy(0, 600));
    expect(Math.abs((await headTop()) - top0)).toBeLessThan(2);
    const codeX = async () =>
      (await cell(page, "IV.A.1", "code").boundingBox())?.x;
    // Laptop kecil: tabel lebih lebar dari layar, kolom identitas tetap menempel.
    await page.setViewportSize({ width: 1100, height: 768 });
    await scroller.evaluate((el) => el.scrollTo(0, 400));
    const x0 = await codeX();
    await scroller.evaluate((el) => el.scrollBy(400, 0));
    expect(await scroller.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
    expect(await codeX()).toBe(x0);
    await page.setViewportSize({ width: 1366, height: 768 });

    await page.getByRole("button", { name: "Layar penuh" }).click();
    const region = page.getByRole("region", { name: "Tabel RAB" });
    const box = (await region.boundingBox())!;
    expect(box.y).toBe(0);
    expect(box.height).toBe(768);
    await page.screenshot({ path: `${SHOT_DIR}/layar-penuh-1366.png` });
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("button", { name: "Layar penuh" }),
    ).toBeVisible();
  });

  test("import Excel: pilih, pemetaan, validasi, konfirmasi dan penolakan", async ({
    page,
  }) => {
    await page.goto(DRAFT);
    const open = async (name: string) => {
      await page.getByRole("button", { name: "Import Excel" }).click();
      await page.locator("#rab-file").setInputFiles({
        name,
        mimeType: "application/octet-stream",
        buffer: Buffer.from("PK"),
      });
      await page.getByRole("button", { name: "Lanjut" }).click();
    };
    await open("rab-kontrak.xlsx");
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Simulasi parsing.")).toBeVisible();
    await dialog.getByLabel("Sheet").selectOption("TS");
    await expect(
      dialog.getByText(/Sheet TS hanya memuat jadwal/),
    ).toBeVisible();
    await expect(
      dialog.getByRole("button", { name: "Validasi" }),
    ).toBeDisabled();
    await dialog.getByLabel("Sheet").selectOption("M1");
    await expect(dialog.getByRole("table")).toBeVisible();
    await page.screenshot({ path: `${SHOT_DIR}/import-pemetaan-1366.png` });
    await dialog.getByRole("button", { name: "Validasi" }).click();
    await expect(
      dialog.getByText("Siap diimpor tanpa kesalahan"),
    ).toBeVisible();
    await dialog.getByRole("button", { name: "Import ke draf" }).click();
    await expect(page.getByText(/baris diimpor ke draf/)).toBeVisible();
    await expect(stat(page, "Jumlah item")).toHaveText("38");
    await expect(page.getByText("Ada perubahan belum disimpan")).toBeVisible();

    await open("rab-salah.xlsx");
    await dialog.getByRole("button", { name: "Validasi" }).click();
    await expect(
      dialog.getByText(/Import dibatalkan seluruhnya: 3 kesalahan/),
    ).toBeVisible();
    await expect(dialog.getByText("M1!G27")).toBeVisible();
    await expect(
      dialog.getByRole("button", { name: "Import ke draf" }),
    ).toBeDisabled();
    await page.screenshot({ path: `${SHOT_DIR}/import-gagal-1366.png` });
  });

  test("pergantian proyek tidak mencampur data", async ({ page }) => {
    await page.goto(DRAFT);
    await cell(page, "I.1", "volume").fill("3");
    const draftWork = await stat(page, "Nilai pekerjaan").textContent();
    await page.getByRole("combobox", { name: "Pilih proyek" }).click();
    await page.getByRole("option", { name: /Zona Timur/ }).click();
    await expect(page).toHaveURL(/spam-zona-timur\/rab$/);
    await expect(page.getByText("Aktif • hanya baca")).toBeVisible();
    expect(await stat(page, "Nilai pekerjaan").textContent()).not.toBe(
      draftWork,
    );
    // Next menyimpan halaman sebelumnya secara tersembunyi; hanya baris yang terlihat dihitung.
    await expect(
      page.locator(`[data-row^="${P}:"]`).filter({ visible: true }),
    ).toHaveCount(0);
    await expect(
      page
        .locator('tr[data-row^="spam-zona-timur:"]')
        .filter({ visible: true })
        .first(),
    ).toBeVisible();
    await page.getByRole("combobox", { name: "Pilih proyek" }).click();
    await page.getByRole("option", { name: /Ruas Utara/ }).click();
    await expect(cell(page, "I.1", "volume")).toHaveValue("3"); // perubahan belum disimpan tetap milik proyeknya
    await expect(stat(page, "Nilai pekerjaan")).toHaveText(draftWork!);
  });

  test("uji beban 320 item", async ({ page }) => {
    await page.goto(LOAD);
    await expect(stat(page, "Jumlah item")).toHaveText("320");
    await expect(page.locator('tbody tr[data-kind="item"]')).toHaveCount(320);
    const t0 = Date.now();
    await page.locator('[data-field="volume"]').first().fill("1");
    await expect(page.getByText("Ada perubahan belum disimpan")).toBeVisible();
    expect(Date.now() - t0).toBeLessThan(2000);
    await page
      .getByRole("searchbox", { name: "Cari kode atau uraian" })
      .fill("VIII.D.10");
    await expect(page.locator('tbody tr[data-kind="item"]')).toHaveCount(1);
    await page
      .getByRole("searchbox", { name: "Cari kode atau uraian" })
      .fill("");
    await page.screenshot({ path: `${SHOT_DIR}/uji-320-item-1366.png` });
  });
});

test.describe("HP 390 px", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("detail per item, validasi dan hapus lewat sheet", async ({ page }) => {
    await page.goto(DRAFT);
    await page.getByRole("button", { name: /^I\.2 Mobilisasi/ }).click();
    const sheet = page.getByRole("dialog");
    await sheet.getByLabel("Volume").fill("-2");
    await expect(sheet.getByText("Tidak boleh negatif.")).toBeVisible();
    await page.screenshot({ path: `${SHOT_DIR}/detail-item-390.png` });
    await sheet.getByLabel("Volume").fill("2");
    await sheet.getByRole("button", { name: "Hapus" }).click();
    await page
      .getByRole("dialog", { name: /Hapus I\.2/ })
      .getByRole("button", { name: "Hapus" })
      .click();
    await expect(stat(page, "Jumlah item")).toHaveText("37");
  });
});
