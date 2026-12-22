import { expect, test, type Locator, type Page } from "@playwright/test";
import { shotDir } from "./shots";

/** T01C-2AB-R1: penyempurnaan Time Schedule. */
const SHOT_DIR = shotDir("T01C-2AB-R1");
const P = "draf-transmisi-pipa";
const DRAFT = `/proyek/${P}/rab`;
const ACTIVE = "/proyek/spam-zona-timur/rab";
const LOAD = "/proyek/draf-uji-320-item/rab";

const cell = (page: Page, id: string, week: number, slug = P) =>
  page.locator(`td[data-row-id="${slug}:${id}"][data-week="${week}"]`);
const row = (page: Page, id: string) =>
  page.locator(`tr[data-row="${P}:${id}"]`);
const total = (page: Page, id: string) =>
  row(page, id).locator("td:nth-last-child(2)");
const remain = (page: Page, id: string) =>
  row(page, id).locator("td[data-state]");
const grid = (page: Page) => page.getByRole("grid", { name: "Time Schedule" });
const mode = (page: Page, name: RegExp) =>
  page.getByRole("radio", { name }).first();
const saveStatus = (page: Page) => page.getByTestId("status-simpan");

async function openSchedule(page: Page, url = DRAFT) {
  await page.goto(url);
  await page.getByRole("tab", { name: "Time Schedule" }).click();
  await expect(
    page.getByRole("region", { name: "Ringkasan jadwal" }),
  ).toBeVisible();
}

async function typeIn(page: Page, target: Locator, text: string) {
  await target.click();
  await page.keyboard.type(text);
  await page.keyboard.press("Enter");
}

async function noHorizontalOverflow(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
}

/** Jumlah elemen yang terlihat penuh di viewport. */
async function fullyVisible(loc: Locator) {
  return loc.evaluateAll(
    (els) =>
      els.filter((e) => {
        const b = e.getBoundingClientRect();
        return b.height > 0 && b.top >= 0 && b.bottom <= window.innerHeight;
      }).length,
  );
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
});

test.describe("R1 desktop 1366", () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  test("R1-01/02: ruang kerja, ringkasan padat, tanpa informasi berulang", async ({
    page,
  }) => {
    await openSchedule(page);
    const summary = page.getByRole("region", { name: "Ringkasan jadwal" });
    await expect(summary).toContainText("150 hari");
    await expect(summary).toContainText("16 Jul – 12 Des 2026");
    await expect(summary).toContainText("22 minggu");
    await expect(page.getByTestId("total-terjadwal")).toHaveText("74,9708%");
    await expect(page.getByTestId("kesiapan")).toHaveText(
      "Belum siap diaktivasi",
    );
    // Jumlah belum lengkap hanya di indikator toolbar (tidak diulang).
    await expect(page.getByText(/28 dari 38/)).toHaveCount(0);
    await expect(page.getByText(/28 pekerjaan belum dijadwalkan/)).toHaveCount(
      0,
    );
    await expect(
      page.getByRole("button", { name: /28 belum lengkap/ }),
    ).toBeVisible();
    // Petunjuk keyboard tidak permanen; tersedia di bantuan.
    await expect(page.getByText(/Ctrl\+Z\/Ctrl\+Y/)).toHaveCount(0);
    await noHorizontalOverflow(page);
    expect(
      await fullyVisible(grid(page).locator("tbody tr")),
    ).toBeGreaterThanOrEqual(8);
    await page.screenshot({ path: `${SHOT_DIR}/ts-r1-draf-1366.png` });
    // Alasan kesiapan tetap tersedia lewat badge.
    await page.getByTestId("kesiapan").click();
    await expect(
      page.getByRole("list", { name: "Alasan belum siap" }),
    ).toContainText("28 pekerjaan belum dijadwalkan lengkap");
    await page.keyboard.press("Escape");
    await page
      .getByRole("button", { name: "Bantuan penggunaan tabel" })
      .click();
    await expect(page.getByText("Ctrl+Z / Ctrl+Y")).toBeVisible();
    await page.keyboard.press("Escape");

    // Ringkas: identitas proyek, versi dan status tetap terlihat.
    await page
      .getByRole("button", { name: "Ringkas informasi jadwal" })
      .click();
    await expect(summary).toContainText(
      "150 hari • 16 Jul – 12 Des 2026 • 22 minggu • Terjadwal 74,9708%",
    );
    await expect(page.getByText("Draf kontrak awal")).toBeVisible();
    await expect(page.getByText("Draf • dapat diubah")).toBeVisible();
    expect(
      await fullyVisible(grid(page).locator("tbody tr")),
    ).toBeGreaterThanOrEqual(9);
    await page.screenshot({ path: `${SHOT_DIR}/ts-r1-ringkas-1366.png` });
    await page
      .getByRole("button", { name: "Tampilkan ringkasan jadwal" })
      .click();

    await page.getByRole("button", { name: "Layar penuh" }).click();
    await page.screenshot({ path: `${SHOT_DIR}/ts-r1-fullscreen-1366.png` });
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("button", { name: "Layar penuh" }),
    ).toBeVisible();

    await cell(page, "II.2", 18).click();
    await page.screenshot({ path: `${SHOT_DIR}/ts-r1-bobot-1366.png` });
    await mode(page, /Progres Item/).click();
    await expect(cell(page, "II.2", 18)).toHaveText("20,00");
    await page.screenshot({ path: `${SHOT_DIR}/ts-r1-progres-1366.png` });
  });

  test("R1-06: isian tidak sah — total/sisa/kelompok/rekap ditandai, navigasi kesalahan", async ({
    page,
  }) => {
    await openSchedule(page);
    await mode(page, /Progres Item/).click();
    await typeIn(page, cell(page, "IV.B.1", 3), "50");
    await typeIn(page, cell(page, "IV.B.1", 4), "abc");
    await expect(cell(page, "IV.B.1", 4)).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    await expect(total(page, "IV.B.1")).toHaveText("\u2014");
    await expect(remain(page, "IV.B.1")).toHaveAttribute(
      "data-computable",
      "false",
    );
    await expect(remain(page, "IV.B.1")).toContainText("\u2014");
    // Kelompok yang memuat isian tidak sah tidak menampilkan hasil final.
    await expect(cell(page, "IV.B", 4)).toHaveText("\u2014");
    await expect(total(page, "IV.B")).toHaveText("\u2014");
    await expect(page.getByTestId("total-terjadwal")).toContainText(
      "sementara",
    );
    await expect(
      page.locator('tr[data-recap="plan"] td[data-week="4"]'),
    ).toContainText("*");
    await expect(
      page.getByRole("button", { name: "Simpan draf" }),
    ).toBeDisabled();
    await expect(page.getByTestId("kesiapan")).toHaveText(
      "Belum siap diaktivasi",
    );
    await page.screenshot({ path: `${SHOT_DIR}/ts-r1-invalid-1366.png` });

    // Pergantian mode tidak menghilangkan atau mengesahkan input tidak sah.
    await mode(page, /Bobot Proyek/).click();
    await expect(cell(page, "IV.B.1", 4)).toContainText("abc");
    await expect(cell(page, "IV.B.1", 4)).toHaveAttribute(
      "aria-invalid",
      "true",
    );

    // Navigasi: membuka kelompok tertutup dan mengatasi filter pencarian.
    await page.getByRole("button", { name: "Tutup semua kelompok" }).click();
    await page
      .getByRole("searchbox", { name: "Cari pekerjaan" })
      .fill("Galian");
    await page.getByRole("button", { name: /1 kesalahan/ }).click();
    await expect(
      page.getByRole("searchbox", { name: "Cari pekerjaan" }),
    ).toHaveValue("");
    await expect(grid(page)).toHaveAttribute("aria-activedescendant", /-w4$/);
    const sc = await page.locator("[data-ts-scroller]").boundingBox();
    const box = await cell(page, "IV.B.1", 4).boundingBox();
    expect(
      box && sc && box.x >= sc.x && box.x + box.width <= sc.x + sc.width,
    ).toBe(true);
    await page.keyboard.press("Delete");
    await expect(page.getByRole("button", { name: /kesalahan/ })).toHaveCount(
      0,
    );
    await mode(page, /Progres Item/).click();
    await expect(total(page, "IV.B.1")).toHaveText("50,00");
    await expect(remain(page, "IV.B.1")).toContainText("50,00");
  });

  test("R1-06: berlebih menampilkan total 120% dan lebih 20%", async ({
    page,
  }) => {
    await openSchedule(page);
    await mode(page, /Progres Item/).click();
    await typeIn(page, cell(page, "IV.B.1", 3), "50");
    await typeIn(page, cell(page, "IV.B.1", 4), "70");
    await expect(total(page, "IV.B.1")).toHaveText("120,00");
    await expect(remain(page, "IV.B.1")).toContainText("Lebih 20,00");
    await expect(page.getByTestId("total-terjadwal")).toContainText(
      "1 pekerjaan berlebih",
    );
    await expect(
      page.getByRole("button", { name: "Simpan draf" }),
    ).toBeDisabled();
    await page.screenshot({ path: `${SHOT_DIR}/ts-r1-berlebih-1366.png` });
  });

  test("R1-07: pratinjau distribusi baru, ulang, mode bobot; satu undo", async ({
    page,
  }) => {
    await openSchedule(page);
    await mode(page, /Progres Item/).click();
    await cell(page, "IV.B.1", 3).click();
    await cell(page, "IV.B.2", 6).click({ modifiers: ["Shift"] });
    const bar = page.getByRole("toolbar", { name: "Tindakan seleksi" });
    await expect(bar).toContainText("2 pekerjaan × 4 minggu dipilih");
    await bar.getByRole("button", { name: "Distribusi Merata" }).click();
    const dialog = page.getByRole("dialog");
    const info = dialog.getByLabel("Ringkasan distribusi");
    await expect(info).toContainText("2 dipilih");
    await expect(info).toContainText("Minggu 3–6 (4)");
    await expect(info).toContainText("27 Jul – 23 Agu 2026");
    await expect(info).toContainText("Progres Item (%)");
    await expect(dialog.getByLabel("Pratinjau distribusi")).toContainText(
      "Sisa belum terjadwal 100,00% → 25,00% × 4 minggu",
    );
    await page.screenshot({ path: `${SHOT_DIR}/ts-r1-distribusi-1366.png` });
    await dialog.getByRole("button", { name: "Distribusikan" }).click();
    await expect(cell(page, "IV.B.2", 6)).toHaveText("25,00");

    // Distribusi ulang rentang yang sudah terisi.
    await cell(page, "IV.B.1", 3).click();
    await cell(page, "IV.B.1", 5).click({ modifiers: ["Shift"] });
    await bar.getByRole("button", { name: "Distribusi Merata" }).click();
    const preview = dialog.getByLabel("Pratinjau distribusi");
    await expect(preview).toContainText(
      "Alokasi yang dibagi ulang 75,00% → 25,00% × 3 minggu",
    );
    await expect(preview).toContainText(
      "Alokasi di luar rentang dipertahankan 25,00%",
    );
    await expect(preview).toContainText("menggantikan 3 sel terisi");
    await expect(
      dialog.getByRole("button", { name: "Timpa dan distribusikan" }),
    ).toBeVisible();
    await page.screenshot({ path: `${SHOT_DIR}/ts-r1-redistribusi-1366.png` });
    await dialog.getByRole("button", { name: "Batal" }).click();

    // Mode bobot: pratinjau dalam kontribusi bobot proyek, bukan 100% item.
    await mode(page, /Bobot Proyek/).click();
    const weight = await row(page, "IV.B.3").locator("td").nth(2).innerText();
    await page.getByRole("button", { name: "Distribusi", exact: true }).click();
    await dialog.getByLabel("Pekerjaan").selectOption(`${P}:IV.B.3`);
    await dialog.getByLabel("Minggu mulai").selectOption("10");
    await dialog.getByLabel("Minggu akhir").selectOption("13");
    await expect(dialog.getByLabel("Ringkasan distribusi")).toContainText(
      "Bobot Proyek (%)",
    );
    await expect(dialog.getByLabel("Pratinjau distribusi")).toContainText(
      `Sisa belum terjadwal ${weight}%`,
    );
    await expect(dialog.getByLabel("Pratinjau distribusi")).not.toContainText(
      "100,00%",
    );
    await dialog.getByRole("button", { name: "Distribusikan" }).click();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(cell(page, "IV.B.3", 10)).toHaveText("");
    await page.getByRole("button", { name: "Undo" }).click();
    for (const w of [3, 6])
      await expect(cell(page, "IV.B.2", w)).toHaveText("");
    await page.getByRole("button", { name: "Redo" }).click();
    await expect(cell(page, "IV.B.2", 3)).not.toHaveText("");
  });

  test("R1-05: sinkronisasi RAB dapat ditinjau, disimpan dan tetap setelah reload", async ({
    page,
  }) => {
    await openSchedule(page);
    await mode(page, /Progres Item/).click();
    await typeIn(page, cell(page, "IV.B.5", 1), "100");
    await page.getByRole("button", { name: "Simpan draf" }).click();
    await expect(saveStatus(page)).toHaveText("Semua perubahan tersimpan");
    // Perubahan lokal belum disimpan saat RAB juga berubah.
    await typeIn(page, cell(page, "IV.B.6", 2), "40");

    await page.getByRole("tab", { name: "RAB", exact: true }).click();
    const vol = page.locator(
      `[data-row-id="${P}:IV.B.5"][data-field="volume"]`,
    );
    await vol.fill("30");
    await vol.press("Enter");
    await page
      .getByRole("button", { name: /Simpan/ })
      .first()
      .click();
    await page.getByRole("tab", { name: "Time Schedule" }).click();

    const banner = page.getByTestId("banner-sinkron");
    await expect(banner).toContainText("RAB berubah sejak jadwal terakhir");
    await expect(banner).toContainText("1 nilai pekerjaan berubah");
    await expect(banner).toContainText("bobot ikut berubah");
    await expect(page.getByTestId("kesiapan")).toHaveText("Perlu ditinjau");
    // Perubahan lokal tidak hilang.
    await expect(cell(page, "IV.B.6", 2)).toHaveText("40,00");
    await expect(cell(page, "IV.B.5", 1)).toHaveText("100,00");
    // Batalkan hanya mengembalikan isian jadwal; sinkronisasi tetap tertunda.
    await page.getByRole("button", { name: "Batalkan" }).click();
    await expect(cell(page, "IV.B.6", 2)).toHaveText("");
    await expect(saveStatus(page)).toHaveText(
      "Hasil sinkronisasi RAB belum disimpan",
    );
    await expect(page.getByRole("status").last()).toContainText(
      "RAB tidak diubah",
    );
    // Tanpa mengedit sel, simpan tetap aktif untuk hasil sinkronisasi.
    await expect(
      page.getByRole("button", { name: "Simpan draf" }),
    ).toBeEnabled();
    await page.screenshot({ path: `${SHOT_DIR}/ts-r1-sinkron-1366.png` });

    await banner.getByRole("button", { name: "Lihat perubahan" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByLabel("Jenis perubahan")).toContainText(
      "Nilai berubah: 1",
    );
    await expect(dialog.getByLabel("Jenis perubahan")).toContainText(
      "Bobot ikut berubah",
    );
    const changed = dialog.locator('[data-change="nilai"]');
    await expect(changed).toContainText("IV.B.5");
    await expect(changed).toContainText("Flange baja DN 800");
    await expect(changed).toContainText("Rp110.640.000,00 → Rp138.300.000,00");
    await expect(changed).toContainText("Proporsi jadwal dipertahankan");
    await page.screenshot({ path: `${SHOT_DIR}/ts-r1-perubahan-rab-1366.png` });
    await dialog.getByRole("button", { name: "Tutup" }).click();

    await page.getByRole("button", { name: "Simpan draf" }).click();
    await expect(banner).toHaveCount(0);
    await expect(saveStatus(page)).toHaveText("Semua perubahan tersimpan");
    await expect(page.getByRole("status").last()).toContainText(
      "beserta hasil sinkronisasi RAB",
    );
    await page.screenshot({
      path: `${SHOT_DIR}/ts-r1-sinkron-selesai-1366.png`,
    });

    // Reload dan pindah proyek: referensi tersimpan, tidak muncul lagi.
    await page.reload();
    await page.getByRole("tab", { name: "Time Schedule" }).click();
    await expect(page.getByTestId("banner-sinkron")).toHaveCount(0);
    await mode(page, /Progres Item/).click();
    await expect(cell(page, "IV.B.5", 1)).toHaveText("100,00");
    await page.goto(LOAD);
    await page.getByRole("tab", { name: "Time Schedule" }).click();
    await expect(page.getByTestId("banner-sinkron")).toHaveCount(0);
    await openSchedule(page);
    await expect(page.getByTestId("banner-sinkron")).toHaveCount(0);
    await expect(saveStatus(page)).toHaveText("Semua perubahan tersimpan");
  });

  test("Rekap lima baris: aktif dengan realisasi/deviasi, tidak berubah oleh filter", async ({
    page,
  }) => {
    await openSchedule(page, ACTIVE);
    for (const k of ["plan", "plan-cum", "real", "real-cum", "dev"])
      await expect(page.locator(`tr[data-recap="${k}"]`)).toHaveCount(1);
    const cum = page.locator('tr[data-recap="plan-cum"] td[data-week="10"]');
    const before = await cum.innerText();
    await expect(
      page.locator('tr[data-recap="real-cum"] td[data-week="1"]'),
    ).not.toHaveText("\u2014");
    // closedWeek 23: minggu 24 belum disahkan.
    await expect(
      page.locator('tr[data-recap="real-cum"] td[data-week="24"]'),
    ).toHaveText("\u2014");
    await expect(
      page.locator('tr[data-recap="dev"] td[data-week="24"]'),
    ).toHaveText("\u2014");
    await expect(
      page.locator('tr[data-recap="dev"] td[data-week="10"]'),
    ).toHaveText(/^[+\u2212]?\d/);
    await mode(page, /Progres Item/).click();
    await page
      .getByRole("searchbox", { name: "Cari pekerjaan" })
      .fill("Galian");
    await expect(cum).toHaveText(before);
    await page.getByRole("searchbox", { name: "Cari pekerjaan" }).fill("");
    await page.getByRole("button", { name: "Tutup semua kelompok" }).click();
    await expect(cum).toHaveText(before);
    await page
      .getByRole("button", { name: "Ringkas informasi jadwal" })
      .click();
    const sc = page.locator("[data-ts-scroller]");
    await sc.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
      el.scrollLeft = 76 * 14;
    });
    await page.locator('tr[data-recap="dev"]').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOT_DIR}/ts-r1-rekap-aktif-1366.png` });
  });

  test("Rekap draf: realisasi belum ada, deviasi —", async ({ page }) => {
    await openSchedule(page);
    await expect(page.locator('tr[data-recap="real"]')).toContainText(
      "Belum ada hasil ukur mingguan yang disahkan",
    );
    await expect(
      page.locator('tr[data-recap="dev"] td[data-week="1"]'),
    ).toHaveText("\u2014");
    await expect(
      page.locator('tr[data-recap="plan-cum"] td[data-week="22"]'),
    ).toHaveText("74,9708");
    await page
      .getByRole("button", { name: "Ringkas informasi jadwal" })
      .click();
    await page.getByRole("button", { name: "Tutup semua kelompok" }).click();
    await page.locator('tr[data-recap="dev"]').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOT_DIR}/ts-r1-rekap-draf-1366.png` });
  });

  test("Kontrak aktif terkunci dan ringkas", async ({ page }) => {
    await openSchedule(page, ACTIVE);
    await expect(page.getByTestId("kesiapan")).toHaveText(
      "Jadwal aktif • terkunci",
    );
    await expect(
      page.getByRole("button", { name: "Buka CCO & Addendum" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Simpan draf" })).toHaveCount(
      0,
    );
    await expect(
      page.getByRole("toolbar", { name: "Tindakan seleksi" }),
    ).toHaveCount(0);
    await expect(page.getByTestId("banner-sinkron")).toHaveCount(0);
    await noHorizontalOverflow(page);
    await page.screenshot({ path: `${SHOT_DIR}/ts-r1-aktif-1366.png` });
  });

  test("Uji 320 pekerjaan × 58 minggu: interaksi dan waktu respons", async ({
    page,
  }, info) => {
    await page.goto(LOAD);
    let t = Date.now();
    await page.getByRole("tab", { name: "Time Schedule" }).click();
    await expect(grid(page).locator('tbody tr[data-kind="item"]')).toHaveCount(
      320,
    );
    const openMs = Date.now() - t;
    const sc = page.locator("[data-ts-scroller]");
    await sc.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
      el.scrollLeft = el.scrollWidth;
    });
    await expect(page.locator('tr[data-recap="dev"]')).toBeAttached();
    await sc.evaluate((el) => {
      el.scrollTop = 0;
      el.scrollLeft = 0;
    });
    const first = page.locator('tbody tr[data-kind="item"]').first();
    const id = (await first.getAttribute("data-row"))!;
    const c = (w: number) =>
      page.locator(`td[data-row-id="${id}"][data-week="${w}"]`);
    await mode(page, /Progres Item/).click();
    t = Date.now();
    await typeIn(page, c(1), "10");
    await expect(c(1)).toHaveText("10,00");
    const inputMs = Date.now() - t;
    // Tempel 2×3 dari Excel.
    await c(2).click();
    await grid(page).evaluate((el) => {
      const dt = new DataTransfer();
      dt.setData("text/plain", "5\t5\t5\n6\t6\t6");
      el.dispatchEvent(
        new ClipboardEvent("paste", {
          clipboardData: dt,
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    await expect(c(4)).toHaveText("5,00");
    // Distribusi massal 20 pekerjaan × 10 minggu.
    const rows = page.locator('tbody tr[data-kind="item"]');
    const id20 = (await rows.nth(19).getAttribute("data-row"))!;
    await page.locator(`td[data-row-id="${id}"][data-week="11"]`).click();
    await page
      .locator(`td[data-row-id="${id20}"][data-week="20"]`)
      .click({ modifiers: ["Shift"] });
    t = Date.now();
    await page
      .getByRole("toolbar", { name: "Tindakan seleksi" })
      .getByRole("button", { name: "Distribusi Merata" })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /istribusikan/ })
      .click();
    await expect(
      page.locator(`td[data-row-id="${id20}"][data-week="20"]`),
    ).not.toHaveText("");
    const distMs = Date.now() - t;
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(
      page.locator(`td[data-row-id="${id20}"][data-week="20"]`),
    ).toHaveText("");
    await page.getByRole("button", { name: "Redo" }).click();
    await expect(
      page.locator(`td[data-row-id="${id20}"][data-week="20"]`),
    ).not.toHaveText("");
    // Baris lain tidak berubah.
    await expect(rows.nth(20).locator('td[data-filled="true"]')).toHaveCount(0);
    t = Date.now();
    await page
      .getByRole("searchbox", { name: "Cari pekerjaan" })
      .fill("8.4.10");
    await expect(rows).toHaveCount(1);
    const searchMs = Date.now() - t;
    await page.getByRole("searchbox", { name: "Cari pekerjaan" }).fill("");
    await page.getByRole("button", { name: "Tutup semua kelompok" }).click();
    await expect(rows).toHaveCount(0);
    await page.getByRole("button", { name: "Buka semua kelompok" }).click();
    await expect(rows).toHaveCount(320);
    await page.getByRole("button", { name: "Simpan draf" }).click();
    await page.reload();
    await page.getByRole("tab", { name: "Time Schedule" }).click();
    await mode(page, /Progres Item/).click();
    await expect(c(1)).toHaveText("10,00");
    await expect(c(4)).toHaveText("5,00");
    await page.locator(`td[data-row-id="${id}"][data-week="3"]`).click();
    await page.screenshot({ path: `${SHOT_DIR}/ts-r1-uji-320-1366.png` });
    const m = { openMs, inputMs, distMs, searchMs };
    info.annotations.push({ type: "perf-320", description: JSON.stringify(m) });
    console.log("PERF-320", JSON.stringify(m));
    expect(openMs).toBeLessThan(8000);
    expect(inputMs).toBeLessThan(3000);
  });
});

test.describe("R1 tablet 768", () => {
  test.use({ viewport: { width: 768, height: 1024 } });

  test("R1-08: toolbar ringkas, sticky, sel aktif terlihat penuh setelah navigasi", async ({
    page,
  }) => {
    await openSchedule(page);
    await noHorizontalOverflow(page);
    // Toolbar maksimal dua baris.
    const toolbarH = await page
      .getByRole("region", { name: "Tabel jadwal" })
      .evaluate((el) => {
        const g = el.querySelector("[data-ts-scroller]")!;
        return g.getBoundingClientRect().top - el.getBoundingClientRect().top;
      });
    expect(toolbarH).toBeLessThanOrEqual(110);
    await page.screenshot({ path: `${SHOT_DIR}/ts-r1-tablet-768.png` });
    await cell(page, "II.1", 1).click();
    for (let i = 0; i < 11; i++) await page.keyboard.press("ArrowRight");
    await expect(grid(page)).toHaveAttribute("aria-activedescendant", /-w12$/);
    const desc = await row(page, "II.1").locator("td").nth(1).boundingBox();
    const sc = await page.locator("[data-ts-scroller]").boundingBox();
    const act = await cell(page, "II.1", 12).boundingBox();
    expect(act!.x).toBeGreaterThanOrEqual(desc!.x + desc!.width - 1);
    expect(act!.x + act!.width).toBeLessThanOrEqual(sc!.x + sc!.width + 1);
    await expect(page.locator("[data-ts-scroller]")).toHaveAttribute(
      "data-edge-left",
      "true",
    );
    await page.screenshot({ path: `${SHOT_DIR}/ts-r1-tablet-scroll-768.png` });
    // Seleksi Shift+klik tetap tepat setelah bar seleksi berubah.
    await cell(page, "IV.B.1", 12).click();
    await cell(page, "IV.B.2", 13).click({ modifiers: ["Shift"] });
    await expect(
      page.getByRole("toolbar", { name: "Tindakan seleksi" }),
    ).toContainText("2 pekerjaan × 2 minggu");
  });
});

for (const vp of [
  { name: "360", width: 360, height: 780 },
  { name: "390", width: 390, height: 844 },
] as const) {
  test.describe(`R1 HP ${vp.name}`, () => {
    test.use({
      viewport: { width: vp.width, height: vp.height },
      hasTouch: true,
    });

    test("R1-03: layar awal tanpa ruang kosong, daftar terlihat", async ({
      page,
    }) => {
      await openSchedule(page);
      await noHorizontalOverflow(page);
      const s = page.getByRole("region", { name: "Ringkasan jadwal" });
      const box = (t: string) =>
        s
          .locator("dt", { hasText: t })
          .locator("xpath=ancestor::div[parent::dl]")
          .boundingBox();
      const dur = (await box("Durasi kontrak"))!;
      const wk = (await box("Jumlah minggu"))!;
      const per = (await box("Periode pelaksanaan"))!;
      const tot = (await box("Total bobot terjadwal"))!;
      const dl = (await s.locator("dl").boundingBox())!;
      // Baris 1: durasi + minggu berdampingan, penuh selebar ringkasan.
      expect(Math.abs(dur.y - wk.y)).toBeLessThan(2);
      expect(dur.width + wk.width).toBeGreaterThan(dl.width - 4);
      // Baris 2 dan 3 selebar penuh.
      expect(per.width).toBeGreaterThan(dl.width - 4);
      expect(tot.width).toBeGreaterThan(dl.width - 4);
      expect(
        await fullyVisible(
          page.getByRole("list", { name: "Daftar jadwal" }).locator("li"),
        ),
      ).toBeGreaterThanOrEqual(2);
      await expect(page.getByText(/Shift\+klik|Ctrl\+Z/)).toHaveCount(0);
      await page.screenshot({ path: `${SHOT_DIR}/ts-r1-hp-${vp.name}.png` });
    });
  });
}

test.describe("R1 HP 390 detail", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("R1-04: dropdown minggu, rentang tanggal, redistribusi, input tidak sah, bar simpan", async ({
    page,
  }) => {
    await openSchedule(page);
    const list = page.getByRole("list", { name: "Daftar jadwal" });
    await list
      .getByRole("button", { name: /IV\.B\.1 / })
      .scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOT_DIR}/ts-r1-hp-daftar-390.png` });
    await list.getByRole("button", { name: /IV\.B\.1 / }).click();
    const sheet = page.getByRole("dialog");
    await sheet.getByRole("radio", { name: /Progres Item/ }).click();
    await sheet.locator("#m-dist-from").selectOption("3");
    await sheet.locator("#m-dist-to").selectOption("5");
    await expect(sheet.locator("#m-dist-from option:checked")).toHaveText(
      "Minggu 3",
    );
    await expect(sheet.getByTestId("m-dist-from-tgl")).toHaveText(
      "27 Jul – 2 Agu 2026",
    );
    await expect(sheet.getByTestId("m-dist-to-tgl")).toHaveText(
      "10–16 Agu 2026",
    );
    await sheet.locator("#m-dist-to").selectOption("22");
    await expect(sheet.getByTestId("m-dist-to-tgl")).toHaveText(
      "7–12 Des 2026 (parsial, 6 hari)",
    );
    await sheet.locator("#m-dist-to").selectOption("5");
    await expect(sheet.getByTestId("pratinjau-hp")).toContainText(
      "Sisa belum terjadwal 100,00% → \u2248 33,3333% × 3 minggu",
    );
    await noHorizontalOverflow(page);
    await page.screenshot({ path: `${SHOT_DIR}/ts-r1-hp-detail-390.png` });
    await sheet.getByRole("button", { name: "Distribusikan" }).click();
    await expect(sheet.getByTestId("status-item")).toContainText(
      "Lengkap 100,00% progres item",
    );
    // Redistribusi item yang sudah lengkap: bukan "sisa".
    await sheet.locator("#m-dist-to").selectOption("4");
    const pv = sheet.getByTestId("pratinjau-hp");
    await expect(pv).toContainText("Alokasi yang dibagi ulang 66,6667%");
    await expect(pv).toContainText("Menggantikan 2 sel terisi");
    await expect(pv).toContainText("Alokasi di luar rentang dipertahankan");
    await expect(sheet.getByTestId("status-item")).toContainText("Lengkap");
    await expect(
      sheet.getByRole("button", { name: "Timpa dan distribusikan" }),
    ).toBeVisible();
    await page.screenshot({
      path: `${SHOT_DIR}/ts-r1-hp-redistribusi-390.png`,
    });

    // Mode bobot: istilah mengikuti mode.
    await sheet.getByRole("radio", { name: /Bobot Proyek/ }).click();
    await expect(sheet.getByTestId("status-item")).toContainText(
      "bobot proyek",
    );

    // Input tidak sah.
    await sheet.locator("#m-w-6").fill("abc");
    await sheet.locator("#m-w-6").press("Enter");
    await expect(sheet.getByTestId("status-item")).toContainText(
      "Isian tidak sah di minggu 6",
    );
    await sheet.getByRole("button", { name: "Selesai" }).click();
    await expect(sheet).toHaveCount(0);
    const bar = page.getByRole("region", { name: "Simpan jadwal" });
    await expect(bar).toContainText("1 kesalahan • tidak dapat disimpan");
    await expect(
      bar.getByRole("button", { name: "Simpan draf" }),
    ).toBeDisabled();
    // Indikator kesalahan membuka kembali lembar dan memfokus minggu bermasalah.
    await page.getByRole("button", { name: /1 kesalahan/ }).click();
    await expect(page.getByRole("dialog").locator("#m-w-6")).toBeFocused();
    await page.screenshot({ path: `${SHOT_DIR}/ts-r1-hp-invalid-390.png` });
    await page.getByRole("dialog").locator("#m-w-6").fill("");
    await page.getByRole("dialog").locator("#m-w-6").press("Enter");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Selesai" })
      .click();

    // Bar simpan bawah tidak menutupi pekerjaan terakhir.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const last = await list.locator("li").last().boundingBox();
    const barBox = await bar.boundingBox();
    expect(last!.y + last!.height).toBeLessThanOrEqual(barBox!.y + 1);
    // Undo/redo melalui menu: undo mengembalikan isian tidak sah.
    await page.getByRole("button", { name: "Tindakan lainnya" }).click();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(bar).toContainText("1 kesalahan");
    await page.getByRole("button", { name: "Redo" }).click();
    await page.keyboard.press("Escape");
    await expect(bar).not.toContainText("kesalahan");
    await bar.getByRole("button", { name: "Simpan draf" }).click();
    await expect(bar).toHaveCount(0);
  });

  test("Zoom 200% (683×384 CSS px): fungsi utama tetap dapat diakses", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 683, height: 384 });
    await openSchedule(page);
    await noHorizontalOverflow(page);
    await page
      .getByRole("list", { name: "Daftar jadwal" })
      .getByRole("button", { name: /^I\.1 / })
      .click();
    await expect(page.getByRole("dialog").locator("#m-w-1")).toBeVisible();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Selesai" })
      .click();
    await page.getByRole("button", { name: "Tindakan lainnya" }).click();
    await expect(
      page.getByRole("button", { name: "Tutup semua kelompok" }),
    ).toBeVisible();
  });
});

test.describe("RAB 360 (bukti review RAB)", () => {
  test.use({ viewport: { width: 360, height: 780 }, hasTouch: true });
  test("RAB draf 360 tanpa overflow", async ({ page }) => {
    await page.goto(DRAFT);
    await expect(page.getByRole("list", { name: "Daftar RAB" })).toBeVisible();
    await noHorizontalOverflow(page);
    await page.screenshot({ path: `${SHOT_DIR}/rab-r1-360.png` });
  });
});
