import { expect, test, type Locator, type Page } from "@playwright/test";
import { shotDir } from "./shots";

/** T01C-1-R1: rincian nilai kontrak, kontrak aktif, validasi dan responsif. */
const SHOT_DIR = shotDir("T01C-1-R1");
const DRAFT = "/proyek/draf-transmisi-pipa/rab";
const P = "draf-transmisi-pipa";
const STORE = "simp.sim.rab.v1";

const cell = (page: Page, id: string, field: string) =>
  page.locator(`[data-row-id="${P}:${id}"][data-field="${field}"]`);
const row = (page: Page, id: string) =>
  page.locator(`tr[data-row="${P}:${id}"]`);
const stat = (page: Page, label: string) =>
  page
    .getByRole("region", { name: "Ringkasan RAB" })
    .locator("div")
    .filter({ hasText: label })
    .locator("dd");
const contractStat = (page: Page) =>
  page.getByRole("button", { name: "Nilai kontrak, lihat rincian" });
const line = (scope: Locator, key: string) =>
  scope.locator(`[data-line="${key}"]`);
const errorButton = (page: Page) =>
  page.getByRole("button", { name: /isian perlu diperbaiki/ });
const search = (page: Page) =>
  page.getByRole("searchbox", { name: "Cari kode atau uraian" });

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

test.describe("1366 px", () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  test("rincian nilai kontrak: sama, lebih kecil, lebih besar", async ({
    page,
  }) => {
    const cases = [
      ["spam-zona-timur", "Rp6.115.944.600,00", "Rp0,00", "Sama dengan"],
      [
        "lab-terpadu-blok-c",
        "Rp2.159.588.000,00",
        "\u2212Rp250,00",
        "lebih kecil",
      ],
      [
        "jalan-mekarwangi-ruas-3",
        "Rp2.043.100.000,00",
        "+Rp34.000,00",
        "lebih besar",
      ],
    ] as const;
    for (const [slug, official, diff, note] of cases) {
      await page.goto(`/proyek/${slug}/rab`);
      // Keterangan pajak utuh, tidak terpotong.
      const hint = contractStat(page).getByText(/Termasuk PPN 11%/);
      await expect(hint).toBeVisible();
      expect(
        await hint.evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
      await expect(contractStat(page)).toContainText(official);
      await contractStat(page).click();
      const pop = page.getByRole("dialog");
      await expect(pop.getByText("Rincian nilai kontrak")).toBeVisible();
      await expect(line(pop, "work")).toContainText("Nilai pekerjaan");
      await expect(line(pop, "tax")).toContainText("PPN 11%");
      await expect(line(pop, "total")).toContainText("Total hasil perhitungan");
      await expect(line(pop, "official")).toContainText(official);
      await expect(line(pop, "difference")).toContainText(diff);
      await expect(line(pop, "difference")).toContainText(note);
      if (slug === "lab-terpadu-blok-c")
        await page.screenshot({ path: `${SHOT_DIR}/rincian-kontrak-1366.png` });
      await page.keyboard.press("Escape");
      // Footer tabel memakai rincian yang sama, tanpa baris pembulatan.
      await expect(page.locator("tfoot")).not.toContainText("Pembulatan");
      await expect(
        page.locator('tfoot [data-line="difference"] td').nth(2),
      ).toHaveText(diff.replace("Rp", ""));
    }
  });

  test("kontrak aktif: tanpa tombol dan kolom Tindakan, fitur baca tetap", async ({
    page,
  }) => {
    await page.goto("/proyek/spam-zona-timur/rab");
    for (const b of ["Import Excel", "Tambah kelompok", "Tambah pekerjaan"])
      await expect(page.getByRole("button", { name: b })).toHaveCount(0);
    await expect(
      page.getByRole("columnheader", { name: "Tindakan" }),
    ).toHaveCount(0);
    await expect(
      page.getByText(/RAB kontrak aktif hanya dapat dibaca/),
    ).toBeVisible();
    await page.getByRole("button", { name: "Buka CCO & Addendum" }).click();
    await expect(
      page.getByRole("tab", { name: "CCO & Addendum" }),
    ).toHaveAttribute("aria-selected", "true");
    await page.getByRole("tab", { name: "RAB" }).click();
    await page.getByRole("button", { name: "Tutup semua kelompok" }).click();
    await expect(page.locator('tbody tr[data-kind="item"]')).toHaveCount(0);
    await page.getByRole("button", { name: "Buka semua kelompok" }).click();
    await search(page).fill("I");
    await expect(page.locator("tbody tr").first()).toBeVisible();
    await search(page).fill("");
    await page.getByRole("button", { name: "Layar penuh" }).click();
    await page.screenshot({ path: `${SHOT_DIR}/rab-aktif-1366.png` });
    await page.keyboard.press("Escape");
  });

  test("draf: nilai kontrak resmi belum ditetapkan, bukan nol", async ({
    page,
  }) => {
    await page.goto(DRAFT);
    await expect(contractStat(page)).toContainText("Belum ditetapkan");
    await contractStat(page).click();
    const pop = page.getByRole("dialog");
    await expect(line(pop, "official")).toContainText("Belum ditetapkan");
    await expect(line(pop, "difference")).toContainText("\u2014");
    await expect(line(pop, "difference")).not.toContainText("0,00");
    await expect(line(pop, "total")).toContainText("Rp18.718.023.610,41");
    await page.screenshot({ path: `${SHOT_DIR}/rincian-draf-1366.png` });
  });

  test("input tidak sah: —, ringkasan sementara, bobot belum valid, simpan diblokir", async ({
    page,
  }) => {
    await page.goto(DRAFT);
    await cell(page, "I.1", "volume").fill("");
    await expect(row(page, "I.1").locator("td").nth(4)).toHaveText("\u2014");
    await expect(row(page, "I").locator("td").nth(4)).toHaveText("\u2014");
    await expect(stat(page, "Total bobot").first()).toHaveText("\u2014");
    await expect(stat(page, "Total bobot").nth(1)).toContainText("Belum valid");
    await expect(stat(page, "Nilai pekerjaan").nth(1)).toContainText(
      "Sementara • 1 item",
    );
    await expect(page.locator('tfoot [data-line="work"]')).toContainText(
      "Sementara",
    );
    await expect(page.getByText("Wajib diisi.")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Simpan", exact: true }),
    ).toBeDisabled();
    expect(
      await page.evaluate((k) => localStorage.getItem(k), STORE),
    ).toBeNull();
    await page.screenshot({ path: `${SHOT_DIR}/validasi-sementara-1366.png` });

    // Nol diperbolehkan: dihitung, bukan "—".
    await cell(page, "I.1", "volume").fill("0");
    await expect(row(page, "I.1").locator("td").nth(4)).toHaveText("0,00");
    await expect(stat(page, "Total bobot").first()).toHaveText("100,00%");
    await page.getByRole("button", { name: "Simpan", exact: true }).click();
    await expect(page.getByText(/Draf tersimpan pukul/)).toBeVisible();
  });

  test("indikator kesalahan membuka kelompok tertutup dan menembus pencarian", async ({
    page,
  }) => {
    await page.goto(DRAFT);
    await cell(page, "IV.A.1", "volume").fill("x");
    await cell(page, "I.2", "unit").fill("");
    await page.getByRole("button", { name: "Tutup IV", exact: true }).click();
    await page.getByRole("button", { name: "Tutup I", exact: true }).click();
    await expect(errorButton(page)).toHaveText(/2 isian/);
    // Berikutnya setelah sel terakhir yang disentuh (I.2): IV.A.1 di kelompok tertutup.
    await errorButton(page).click();
    await expect(cell(page, "IV.A.1", "volume")).toBeFocused();
    // Hanya leluhur yang dibutuhkan dibuka: kelompok I tetap tertutup.
    await expect(row(page, "I.2")).toHaveCount(0);
    await page.screenshot({ path: `${SHOT_DIR}/navigasi-kesalahan-1366.png` });
    // Berputar ke sel pertama.
    await errorButton(page).click();
    await expect(cell(page, "I.2", "unit")).toBeFocused();

    // Pencarian aktif yang tidak memuat sel: dikosongkan agar sel ditemukan.
    await search(page).fill("Papan nama");
    await errorButton(page).click();
    await expect(search(page)).toHaveValue("");
    await expect(cell(page, "IV.A.1", "volume")).toBeFocused();
    await expect(
      page.getByText(
        "Pencarian dikosongkan untuk menampilkan isian bermasalah.",
      ),
    ).toBeVisible();
    // Pencarian yang memuat sel: dipertahankan.
    await search(page).fill("Mobilisasi");
    await errorButton(page).click();
    await expect(search(page)).toHaveValue("Mobilisasi");
    await expect(cell(page, "I.2", "unit")).toBeFocused();
  });

  test("validasi setelah paste multi-sel, pencarian dan collapse", async ({
    page,
  }) => {
    await page.goto(DRAFT);
    await paste(cell(page, "II.1", "volume"), "abc\t45.000\n-3\t210.000\n");
    await expect(
      page.getByText("4 sel ditempel dari clipboard."),
    ).toBeVisible();
    await expect(errorButton(page)).toHaveText(/2 isian/);
    await expect(cell(page, "II.1", "volume")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    await expect(cell(page, "II.2", "volume")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    await expect(row(page, "II").locator("td").nth(4)).toHaveText("\u2014");
    await search(page).fill("Timbunan");
    await expect(errorButton(page)).toHaveText(/2 isian/);
    await expect(cell(page, "II.2", "volume")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    await search(page).fill("");
    await page.getByRole("button", { name: "Tutup II", exact: true }).click();
    await expect(errorButton(page)).toHaveText(/2 isian/);
    // Sel aktif II.1 → berikutnya II.2 (kelompok II dibuka), lalu berputar ke II.1.
    await errorButton(page).click();
    await expect(cell(page, "II.2", "volume")).toBeFocused();
    await errorButton(page).click();
    await expect(cell(page, "II.1", "volume")).toBeFocused();
    await expect(
      page.getByRole("button", { name: "Simpan", exact: true }),
    ).toBeDisabled();
  });

  test("detail proyek dashboard memakai nilai kontrak resmi yang sama", async ({
    page,
  }) => {
    await page.goto("/proyek/lab-terpadu-blok-c");
    await page.getByRole("button", { name: "Detail proyek" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Nilai kontrak")).toBeVisible();
    await expect(dialog.getByText("Belum ditetapkan")).toHaveCount(0);
  });
});

test.describe("tablet 768 px", () => {
  test.use({ viewport: { width: 768, height: 1024 } });

  test("scroll horizontal nyata: Kode+Uraian sticky ramping, sel fokus terlihat", async ({
    page,
  }) => {
    await page.goto(DRAFT);
    const scroller = page.locator("[data-rab-scroller]");
    const dims = await scroller.evaluate((el) => ({
      scroll: el.scrollWidth,
      client: el.clientWidth,
    }));
    expect(dims.scroll).toBeGreaterThan(dims.client); // benar-benar menggulir
    const stickyRight = async () =>
      (await page
        .getByRole("columnheader", { name: "Uraian Pekerjaan" })
        .boundingBox())!;
    const sb = await stickyRight();
    const box = (await scroller.boundingBox())!;
    // Kolom identitas tidak lebih dari ~40% lebar area tabel.
    expect(sb.x + sb.width - box.x).toBeLessThanOrEqual(box.width * 0.4);

    const codeX = async () =>
      (await cell(page, "II.1", "code").boundingBox())!.x;
    const x0 = await codeX();
    await scroller.evaluate((el) => el.scrollTo(el.scrollWidth, 0));
    expect(await scroller.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
    expect(await codeX()).toBe(x0);
    await page.screenshot({ path: `${SHOT_DIR}/tablet-scroll-768.png` });

    // Fokus keyboard ke Satuan saat tergulir penuh: sel muncul di kanan kolom sticky.
    await cell(page, "II.1", "description").focus();
    await page.keyboard.press("Tab");
    const unit = cell(page, "II.1", "unit");
    await expect(unit).toBeFocused();
    const ub = (await unit.boundingBox())!;
    const sb2 = await stickyRight();
    expect(ub.x).toBeGreaterThanOrEqual(sb2.x + sb2.width - 1);
    expect(ub.x + ub.width).toBeLessThanOrEqual(box.x + box.width + 1);
    // Fokus ke baris jauh di bawah: digulir vertikal di bawah header sticky.
    await cell(page, "V.1", "unitPrice").focus();
    const pb = (await cell(page, "V.1", "unitPrice").boundingBox())!;
    const head = (await page.locator("thead").boundingBox())!;
    expect(pb.y).toBeGreaterThanOrEqual(head.y + head.height - 1);
    expect(pb.y + pb.height).toBeLessThanOrEqual(box.y + box.height + 1);
  });
});

test.describe("HP 390 px", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("tanpa petunjuk keyboard, rincian kontrak lewat sheet", async ({
    page,
  }) => {
    await page.goto(DRAFT);
    await expect(page.getByText(/Enter: baris berikutnya/)).toHaveCount(0);
    await expect(page.getByText(/baris ditampilkan/)).toBeVisible();
    await page.goto("/proyek/lab-terpadu-blok-c/rab");
    await contractStat(page).click();
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByText("Rincian nilai kontrak")).toBeVisible();
    await expect(line(sheet, "difference")).toContainText("\u2212Rp250,00");
    await page.screenshot({ path: `${SHOT_DIR}/rincian-kontrak-390.png` });
  });

  test("detail item tidak sah tidak dapat tersimpan", async ({ page }) => {
    await page.goto(DRAFT);
    await page.getByRole("button", { name: /^I\.2 Mobilisasi/ }).click();
    const sheet = page.getByRole("dialog");
    await sheet.getByLabel("Volume").fill("");
    await expect(sheet.getByText("Wajib diisi.")).toBeVisible();
    await expect(sheet.getByRole("alert")).toContainText(
      "Draf tidak dapat disimpan",
    );
    await expect(sheet.getByText("Jumlah harga").locator("..")).toContainText(
      "\u2014",
    );
    await page.screenshot({ path: `${SHOT_DIR}/detail-invalid-390.png` });
    await sheet.getByRole("button", { name: "Selesai" }).click();
    await expect(
      page.getByRole("button", { name: "Simpan", exact: true }),
    ).toBeDisabled();
    expect(
      await page.evaluate((k) => localStorage.getItem(k), STORE),
    ).toBeNull();
    // Indikator kesalahan membuka kembali detail item bermasalah.
    await errorButton(page).click();
    await expect(page.getByRole("dialog").getByLabel("Volume")).toHaveValue("");
  });
});
