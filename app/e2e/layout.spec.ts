import { shotDir } from "./shots";
import { expect, test, type Locator, type Page } from "@playwright/test";

/**
 * T01B-R1: verifikasi header sticky, navigasi bawah dan action bar pada
 * scroll nyata (bukan screenshot full-page).
 */
const SLUG = "spam-zona-timur";
const HOME = `/proyek/${SLUG}/inspector`;
const FORM = `${HOME}/laporan/2026-12-22`;
const SHOT_DIR = shotDir("T01B-R1");

const box = async (l: Locator) => {
  const b = await l.boundingBox();
  if (!b) throw new Error("elemen tidak tampil");
  return { top: b.y, bottom: b.y + b.height };
};

/** Batas area konten yang tidak tertutup elemen sticky/fixed. */
async function safeArea(page: Page) {
  const header = await box(page.locator("header").first());
  const vh = page.viewportSize()!.height;
  const nav = page.getByRole("navigation", { name: "Navigasi utama" });
  const bar = page.getByRole("region", { name: "Aksi laporan" });
  let bottom = vh;
  if (await nav.isVisible()) bottom = Math.min(bottom, (await box(nav)).top);
  if (await bar.isVisible()) bottom = Math.min(bottom, (await box(bar)).top);
  return { top: header.bottom, bottom };
}

async function expectUncovered(page: Page, l: Locator) {
  const area = await safeArea(page);
  const b = await box(l);
  expect(b.top).toBeGreaterThanOrEqual(area.top - 1);
  expect(b.bottom).toBeLessThanOrEqual(area.bottom + 1);
}

async function scrollToEnd(page: Page) {
  // Gulir bertahap dengan roda (scroll nyata), bukan lompat via script.
  await expect(async () => {
    await page.mouse.wheel(0, 4000);
    await page.waitForTimeout(150);
    expect(
      await page.evaluate(
        () =>
          window.scrollY + window.innerHeight >=
          document.documentElement.scrollHeight - 2,
      ),
    ).toBe(true);
  }).toPass({ timeout: 15000 });
  await page.waitForFunction(
    () =>
      Math.abs(
        window.scrollY +
          window.innerHeight -
          document.documentElement.scrollHeight,
      ) < 2,
  );
}

async function createWorkingDraft(page: Page) {
  await page.goto(HOME);
  await page.getByRole("button", { name: "Buat laporan hari ini" }).click();
  await expect(page).toHaveURL(new RegExp(`${FORM}$`));
  await page.locator('label[for="kondisi-ada-kegiatan"]').click();
  await page.locator("#kegiatan-tambah").click();
  await page.getByRole("combobox", { name: "Cari pekerjaan" }).fill("pipa");
  await page.locator('[cmdk-item]:not([aria-disabled="true"])').first().click();
  // Popover mengembalikan fokus ke pemicu; tunggu sebelum menggulir.
  await expect(page.locator("#kegiatan-tambah")).toBeFocused();
  await page.locator("#kegiatan-tambah").blur();
  await page.waitForTimeout(300);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
});

for (const vp of [
  { name: "360", width: 360, height: 800 },
  { name: "390", width: 390, height: 844 },
]) {
  test.describe(`sticky ${vp.name}px`, () => {
    test.use({
      viewport: { width: vp.width, height: vp.height },
      hasTouch: true,
      isMobile: true,
    });

    test("beranda: konten terakhir tidak tertutup navigasi bawah", async ({
      page,
    }) => {
      await page.goto(HOME);
      await expect(
        page.getByRole("navigation", { name: "Navigasi utama" }),
      ).toBeVisible();
      await scrollToEnd(page);
      const lastPhoto = page
        .getByRole("region", { name: "Dokumentasi terbaru" })
        .getByRole("listitem")
        .last();
      await expectUncovered(page, lastPhoto);
      // Header tetap di atas saat digulir.
      expect((await box(page.locator("header").first())).top).toBe(0);
      await page.screenshot({
        path: `${SHOT_DIR}/sticky-beranda-akhir-${vp.name}.png`,
      });
    });

    test("form: bagian terakhir, fokus keyboard dan keyboard HP", async ({
      page,
    }) => {
      await createWorkingDraft(page);
      const bar = page.getByRole("region", { name: "Aksi laporan" });

      // Bagian terakhir dapat dijangkau di atas action bar.
      await scrollToEnd(page);
      await expect(bar).toBeVisible();
      await expectUncovered(page, page.locator("#catatan"));
      await page.screenshot({
        path: `${SHOT_DIR}/sticky-form-akhir-${vp.name}.png`,
      });

      // Fokus via Tab ke isian berikutnya selalu terlihat (tidak di bawah header/bar).
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.locator('input[id$="-volume"]').first().focus();
      for (let i = 0; i < 6; i++) {
        await page.keyboard.press("Tab");
        await page.waitForTimeout(350); // action bar menyesuaikan setelah jeda
        const focused = page.locator(":focus");
        if (await focused.isVisible()) await expectUncovered(page, focused);
      }

      // Keyboard HP: viewport memendek; action bar disembunyikan, input tetap terlihat.
      const volume = page.locator('input[id$="-volume"]').first();
      await volume.tap();
      await page.setViewportSize({
        width: vp.width,
        height: Math.round(vp.height * 0.55),
      });
      await volume.evaluate((el) => el.scrollIntoView({ block: "nearest" }));
      await expect(bar).toBeHidden();
      await expectUncovered(page, volume);
      await page.screenshot({
        path: `${SHOT_DIR}/keyboard-terbuka-${vp.name}.png`,
      });

      // Keyboard ditutup: bar kembali dan tidak menutupi isian.
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await volume.evaluate((el) => (el as HTMLElement).blur());
      await expect(bar).toBeVisible();
      await scrollToEnd(page);
      await expectUncovered(page, page.locator("#catatan"));
    });
  });
}
