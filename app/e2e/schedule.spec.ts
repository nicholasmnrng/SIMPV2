import { expect, test, type Locator, type Page } from "@playwright/test";
import { shotDir } from "./shots";

const SHOT_DIR = shotDir("T01C-2AB");
const P = "draf-transmisi-pipa";
const DRAFT = `/proyek/${P}/rab`;
const ACTIVE = "/proyek/spam-zona-timur/rab";
const LOAD = "/proyek/draf-uji-320-item/rab";

const cell = (page: Page, id: string, week: number) =>
  page.locator(`td[data-row-id="${P}:${id}"][data-week="${week}"]`);
const remain = (page: Page, id: string) =>
  page.locator(`tr[data-row="${P}:${id}"] td[data-state]`);
const grid = (page: Page) => page.getByRole("grid", { name: "Time Schedule" });
const mode = (page: Page, name: RegExp) =>
  page.getByRole("radio", { name }).first();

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

async function pasteInto(page: Page, text: string) {
  await grid(page).evaluate((el, t) => {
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

async function noHorizontalOverflow(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
});

test.describe("Time Schedule desktop 1366", () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  test("kalender kontrak, ringkasan dan rekap", async ({ page }) => {
    await openSchedule(page);
    const summary = page.getByRole("region", { name: "Ringkasan jadwal" });
    await expect(summary).toContainText("150 hari");
    await expect(summary).toContainText("22 minggu");
    await expect(summary).toContainText("16 Jul – 12 Des 2026");
    await expect(page.getByTestId("kesiapan")).toContainText(
      "Belum siap diaktivasi",
    );
    const head = grid(page).locator("thead");
    await expect(head.getByText("Mg 1", { exact: true })).toBeVisible();
    await expect(head.getByText("Mg 22", { exact: true })).toHaveCount(1);
    await expect(head.getByText("16\u201319 Jul")).toBeVisible();
    await expect(head.getByText("7\u201312 Des")).toHaveCount(1);
    for (const b of ["Bulan I", "Bulan V"])
      await expect(head.getByText(b, { exact: true })).toHaveCount(1);
    // Mobilisasi 50% Mg 1 dan 50% Mg 22 dalam progres item.
    await mode(page, /Progres Item/).click();
    await expect(cell(page, "I.2", 1)).toHaveText("50,00");
    await expect(cell(page, "I.2", 22)).toHaveText("50,00");
    await expect(cell(page, "I.1", 1)).toHaveText("100,00");
    await expect(remain(page, "II.2")).toContainText("40,00");
    await expect(page.locator('tr[data-recap="real"]')).toContainText(
      "Belum ada hasil ukur mingguan yang disahkan",
    );
    await page.screenshot({ path: `${SHOT_DIR}/ts-draf-progres-1366.png` });
    await mode(page, /Bobot Proyek/).click();
    // Bobot proyek: isian I.1 Mg 1 sama dengan bobot RAB I.1.
    const weight = await page
      .locator(`tr[data-row="${P}:I.1"] td`)
      .nth(2)
      .innerText();
    await expect(cell(page, "I.1", 1)).toHaveText(weight);
    await page.screenshot({ path: `${SHOT_DIR}/ts-draf-1366.png` });
  });

  test("input manual, mode, validasi dan simpan", async ({ page }) => {
    await openSchedule(page);
    await mode(page, /Progres Item/).click();
    await typeIn(page, cell(page, "IV.B.1", 3), "50");
    await expect(cell(page, "IV.B.1", 3)).toHaveText("50,00");
    await expect(remain(page, "IV.B.1")).toContainText("50,00");
    await expect(page.getByTestId("status-simpan")).toHaveText(
      "Ada perubahan belum disimpan",
    );

    // Isian tidak sah: dipertahankan, ditandai, simpan diblokir.
    await typeIn(page, cell(page, "IV.B.1", 4), "abc");
    await expect(cell(page, "IV.B.1", 4)).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    await expect(
      page.getByRole("button", { name: "Simpan draf" }),
    ).toBeDisabled();
    await page.getByRole("button", { name: /1 kesalahan/ }).click();
    await expect(grid(page)).toHaveAttribute("aria-activedescendant", /-w4$/);
    await page.screenshot({ path: `${SHOT_DIR}/ts-error-1366.png` });
    await page.keyboard.press("Delete");
    await expect(page.getByRole("button", { name: /kesalahan/ })).toHaveCount(
      0,
    );

    // Berlebih juga memblokir simpan.
    await typeIn(page, cell(page, "IV.B.1", 5), "70");
    await expect(remain(page, "IV.B.1")).toHaveAttribute(
      "data-state",
      "berlebih",
    );
    await expect(
      page.getByRole("button", { name: "Simpan draf" }),
    ).toBeDisabled();
    await page.screenshot({ path: `${SHOT_DIR}/ts-berlebih-1366.png` });
    await typeIn(page, cell(page, "IV.B.1", 5), "50");
    await expect(remain(page, "IV.B.1")).toHaveText("Lengkap");

    // Mode bobot menampilkan nilai yang sama dalam satuan bobot proyek.
    await mode(page, /Bobot Proyek/).click();
    const weight = await page
      .locator(`tr[data-row="${P}:IV.B.1"] td`)
      .nth(2)
      .innerText();
    expect(weight).not.toBe("\u2014");
    await expect(cell(page, "IV.B.1", 3)).not.toHaveText("50,00");

    await page.getByRole("button", { name: "Simpan draf" }).click();
    await expect(page.getByRole("status").last()).toContainText(
      "Draf jadwal tersimpan",
    );
    await page.reload();
    await page.getByRole("tab", { name: "Time Schedule" }).click();
    await mode(page, /Progres Item/).click();
    await expect(cell(page, "IV.B.1", 3)).toHaveText("50,00");
    await expect(cell(page, "IV.B.1", 5)).toHaveText("50,00");
    await expect(page.getByTestId("status-simpan")).toHaveText(
      "Semua perubahan tersimpan",
    );
  });

  test("keyboard, undo dan redo", async ({ page }) => {
    await openSchedule(page);
    await mode(page, /Progres Item/).click();
    await cell(page, "IV.B.2", 1).click();
    await page.keyboard.type("10");
    await page.keyboard.press("Tab");
    await expect(grid(page)).toHaveAttribute("aria-activedescendant", /-w2$/);
    await page.keyboard.type("20");
    await page.keyboard.press("Enter");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("F2");
    await page.keyboard.press("Escape");
    await expect(cell(page, "IV.B.2", 1)).toHaveText("10,00");
    await expect(cell(page, "IV.B.2", 2)).toHaveText("20,00");
    await page.keyboard.press("Control+z");
    await expect(cell(page, "IV.B.2", 2)).toHaveText("");
    await page.keyboard.press("Control+y");
    await expect(cell(page, "IV.B.2", 2)).toHaveText("20,00");
    await page.getByRole("button", { name: "Undo" }).click();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(cell(page, "IV.B.2", 1)).toHaveText("");
    await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
  });

  test("seleksi rentang, distribusi merata dan satu langkah undo", async ({
    page,
  }) => {
    await openSchedule(page);
    await mode(page, /Progres Item/).click();
    await cell(page, "IV.B.1", 3).click();
    await cell(page, "IV.B.2", 6).click({ modifiers: ["Shift"] });
    const bar = page.getByRole("toolbar", { name: "Tindakan seleksi" });
    await expect(bar).toContainText("2 pekerjaan × 4 minggu dipilih");
    await page.screenshot({ path: `${SHOT_DIR}/ts-seleksi-1366.png` });
    await bar.getByRole("button", { name: "Distribusi Merata" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Distribusi merata")).toBeVisible();
    await page.screenshot({ path: `${SHOT_DIR}/ts-distribusi-1366.png` });
    await dialog.getByRole("button", { name: /^Distribusikan/ }).click();
    for (const id of ["IV.B.1", "IV.B.2"])
      for (const w of [3, 4, 5, 6])
        await expect(cell(page, id, w)).toHaveText("25,00");
    await expect(remain(page, "IV.B.1")).toHaveText("Lengkap");

    // Seleksi berisi data: distribusi ulang meminta konfirmasi timpa.
    await cell(page, "IV.B.1", 3).click();
    await cell(page, "IV.B.1", 7).click({ modifiers: ["Shift"] });
    await bar.getByRole("button", { name: "Distribusi Merata" }).click();
    await expect(
      dialog.getByRole("button", { name: "Timpa dan distribusikan" }),
    ).toBeVisible();
    await dialog
      .getByRole("button", { name: "Timpa dan distribusikan" })
      .click();
    await expect(cell(page, "IV.B.1", 7)).toHaveText("20,00");

    await page.getByRole("button", { name: "Undo" }).click();
    await expect(cell(page, "IV.B.1", 7)).toHaveText("");
    await page.getByRole("button", { name: "Undo" }).click();
    for (const w of [3, 6])
      await expect(cell(page, "IV.B.2", w)).toHaveText("");

    // Metode B: dialog dari toolbar memilih pekerjaan dan minggu.
    await page.getByRole("button", { name: "Distribusi", exact: true }).click();
    await dialog.getByLabel("Pekerjaan").selectOption(`${P}:IV.B.3`);
    await dialog.getByLabel("Minggu mulai").selectOption("10");
    await dialog.getByLabel("Minggu akhir").selectOption("13");
    await dialog.getByRole("button", { name: /^Distribusikan/ }).click();
    await expect(cell(page, "IV.B.3", 10)).toHaveText("25,00");
    await expect(cell(page, "IV.B.3", 13)).toHaveText("25,00");
  });

  test("salin dan tempel dari Excel", async ({ page }) => {
    await openSchedule(page);
    await mode(page, /Progres Item/).click();
    await cell(page, "IV.B.1", 1).click();
    await pasteInto(page, "10\t20\r\n30\t40\r\n");
    await expect(cell(page, "IV.B.1", 2)).toHaveText("20,00");
    await expect(cell(page, "IV.B.2", 1)).toHaveText("30,00");
    // Satu undo membatalkan seluruh tempelan.
    await page.keyboard.press("Control+z");
    await expect(cell(page, "IV.B.1", 1)).toHaveText("");
    await expect(cell(page, "IV.B.2", 2)).toHaveText("");

    // Melewati batas minggu: seluruh tempelan ditolak.
    await cell(page, "IV.B.1", 22).click();
    await pasteInto(page, "10\t20");
    await expect(page.getByRole("status").last()).toContainText(
      "Tempelan ditolak",
    );
    await expect(cell(page, "IV.B.1", 22)).toHaveText("");

    // Baris kelompok dilewati.
    await cell(page, "IV.A.9", 1).click();
    await pasteInto(page, "5\n7");
    await expect(page.getByRole("status").last()).toContainText(
      "baris kelompok dilewati",
    );

    // Salin memakai nilai yang tersimpan.
    await cell(page, "I.2", 1).click();
    const copied = await grid(page).evaluate((el) => {
      const dt = new DataTransfer();
      el.dispatchEvent(
        new ClipboardEvent("copy", {
          clipboardData: dt,
          bubbles: true,
          cancelable: true,
        }),
      );
      return dt.getData("text/plain");
    });
    expect(copied.trim()).toMatch(/^50(,0+)?$/);
  });

  test("pencarian, buka-tutup kelompok dan layar penuh", async ({ page }) => {
    await openSchedule(page);
    await page.getByRole("searchbox", { name: "Cari pekerjaan" }).fill("Elbow");
    await expect(grid(page).locator('tbody tr[data-kind="item"]')).toHaveCount(
      5,
    );
    await page.getByRole("searchbox", { name: "Cari pekerjaan" }).fill("");
    await page.getByRole("button", { name: "Tutup semua kelompok" }).click();
    await expect(grid(page).locator('tbody tr[data-kind="item"]')).toHaveCount(
      0,
    );
    await page.getByRole("button", { name: "Buka semua kelompok" }).click();
    await expect(grid(page).locator('tbody tr[data-kind="item"]')).toHaveCount(
      38,
    );
    await page.getByRole("button", { name: "Layar penuh" }).click();
    const box = await page
      .getByRole("region", { name: "Tabel jadwal" })
      .boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(1360);
    await page.screenshot({ path: `${SHOT_DIR}/ts-layar-penuh-1366.png` });
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("button", { name: "Layar penuh" }),
    ).toBeVisible();
  });

  test("perubahan belum disimpan bertahan saat pindah tab dan diperingatkan", async ({
    page,
  }) => {
    await openSchedule(page);
    await mode(page, /Progres Item/).click();
    await typeIn(page, cell(page, "IV.B.4", 2), "30");
    await page.getByRole("tab", { name: "RAB", exact: true }).click();
    await page.getByRole("tab", { name: "Time Schedule" }).click();
    await expect(mode(page, /Progres Item/)).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect(cell(page, "IV.B.4", 2)).toHaveText("30,00");
    await expect(page.getByTestId("status-simpan")).toHaveText(
      "Ada perubahan belum disimpan",
    );
    const dialog = page.waitForEvent("dialog");
    await page.close({ runBeforeUnload: true });
    const d = await dialog;
    expect(d.type()).toBe("beforeunload");
    await d.dismiss();
  });

  test("sinkronisasi RAB: perubahan nilai ditandai", async ({ page }) => {
    await openSchedule(page);
    await mode(page, /Progres Item/).click();
    await typeIn(page, cell(page, "IV.B.5", 1), "100");
    await page.getByRole("button", { name: "Simpan draf" }).click();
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
    await expect(page.getByTestId("banner-sinkron")).toContainText(
      "1 nilai pekerjaan berubah",
    );
    // Proporsi item dipertahankan.
    await mode(page, /Progres Item/).click();
    await expect(cell(page, "IV.B.5", 1)).toHaveText("100,00");
    await page.screenshot({ path: `${SHOT_DIR}/ts-sinkron-rab-1366.png` });
  });

  test("kontrak aktif hanya baca, realisasi resmi dan deviasi", async ({
    page,
  }) => {
    await openSchedule(page, ACTIVE);
    await expect(page.getByText("Jadwal aktif • terkunci")).toBeVisible();
    for (const b of ["Simpan draf", "Undo", "Distribusi"])
      await expect(
        page.getByRole("button", { name: b, exact: true }),
      ).toHaveCount(0);
    await expect(grid(page)).toHaveAttribute("aria-readonly", "true");
    const first = grid(page).locator('td[data-filled="true"]').first();
    const before = await first.innerText();
    await first.dblclick();
    await page.keyboard.type("9");
    await expect(grid(page).locator("input")).toHaveCount(0);
    await expect(first).toHaveText(before);
    const realCum = page.locator('tr[data-recap="real-cum"] td');
    await expect(realCum.nth(1)).not.toHaveText("\u2014");
    // Minggu 30 belum disahkan (closedWeek 23).
    await expect(realCum.nth(30)).toHaveText("\u2014");
    await expect(page.locator('tr[data-recap="dev"]')).toBeVisible();
    await page.screenshot({ path: `${SHOT_DIR}/ts-aktif-1366.png` });
    await page.getByRole("button", { name: "Buka CCO & Addendum" }).click();
    await expect(
      page.getByRole("tab", { name: "CCO & Addendum" }),
    ).toHaveAttribute("aria-selected", "true");
  });

  test("uji beban 320 item", async ({ page }) => {
    await openSchedule(page, LOAD);
    await expect(grid(page).locator('tbody tr[data-kind="item"]')).toHaveCount(
      320,
    );
    await expect(page.getByTestId("kesiapan")).toContainText(
      "Belum siap diaktivasi",
    );
    const t0 = Date.now();
    await page
      .locator('tbody tr[data-kind="item"] td[data-week="1"]')
      .first()
      .click();
    await page.keyboard.type("10");
    await page.keyboard.press("Enter");
    await expect(
      page.locator('tbody tr[data-kind="item"] td[data-week="1"]').first(),
    ).not.toHaveText("");
    expect(Date.now() - t0).toBeLessThan(5000);
    await page.screenshot({ path: `${SHOT_DIR}/ts-uji-320-1366.png` });
  });
});

test.describe("Time Schedule tablet 768", () => {
  test.use({ viewport: { width: 768, height: 1024 } });

  test("tabel dengan kolom sticky tanpa overflow halaman", async ({ page }) => {
    await openSchedule(page);
    await expect(grid(page)).toBeVisible();
    await noHorizontalOverflow(page);
    const scroller = page.locator("[data-ts-scroller]");
    await scroller.evaluate((el) => (el.scrollLeft = 600));
    await expect(scroller).toHaveAttribute("data-edge-left", "true");
    const code = grid(page).locator("tbody tr").first().locator("td").first();
    const box = await code.boundingBox();
    expect(box?.x ?? 99).toBeLessThan(40);
    await page.screenshot({ path: `${SHOT_DIR}/ts-draf-768.png` });
  });

  test("kontrak aktif 768", async ({ page }) => {
    await openSchedule(page, ACTIVE);
    await expect(page.getByText("Jadwal aktif • terkunci")).toBeVisible();
    await noHorizontalOverflow(page);
    await page.screenshot({ path: `${SHOT_DIR}/ts-aktif-768.png` });
  });
});

for (const vp of [
  { name: "390", width: 390, height: 844 },
  { name: "360", width: 360, height: 780 },
] as const) {
  test.describe(`Time Schedule HP ${vp.name}`, () => {
    test.use({
      viewport: { width: vp.width, height: vp.height },
      hasTouch: true,
    });

    test("daftar, lembar detail, input dan distribusi", async ({ page }) => {
      await openSchedule(page);
      const list = page.getByRole("list", { name: "Daftar jadwal" });
      await expect(list).toBeVisible();
      await expect(grid(page)).toHaveCount(0);
      await noHorizontalOverflow(page);
      await page.screenshot({
        path: `${SHOT_DIR}/ts-hp-daftar-${vp.name}.png`,
        fullPage: false,
      });
      await list.getByRole("button", { name: /IV\.B\.1 / }).click();
      const sheet = page.getByRole("dialog");
      await sheet.getByRole("radio", { name: /Progres Item/ }).click();
      await sheet.locator("#m-w-2").fill("40");
      await sheet.locator("#m-w-2").press("Enter");
      await expect(sheet.getByTestId("status-item")).toContainText(
        "Sisa belum terjadwal 60,00%",
      );
      await sheet.locator("#m-dist-from").selectOption("3");
      await sheet.locator("#m-dist-to").selectOption("5");
      await sheet.getByRole("button", { name: "Distribusikan" }).click();
      await expect(sheet.getByTestId("status-item")).toContainText("Lengkap");
      await expect(sheet.locator("#m-w-3")).toHaveValue("20,00");
      await noHorizontalOverflow(page);
      if (vp.name === "390")
        await page.screenshot({ path: `${SHOT_DIR}/ts-hp-detail-390.png` });
      await sheet.getByRole("button", { name: "Selesai" }).click();
      await expect(page.getByTestId("status-simpan")).toHaveText(
        "Ada perubahan belum disimpan",
      );
      await page.getByRole("button", { name: "Simpan draf" }).click();
      await expect(
        page.getByRole("region", { name: "Simpan jadwal" }),
      ).toHaveCount(0);
      await expect(page.getByRole("status").last()).toContainText(
        "Draf jadwal tersimpan",
      );
    });
  });
}
