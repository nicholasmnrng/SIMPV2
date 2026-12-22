import { expect, test, type Page } from "@playwright/test";
import { shotDir } from "./shots";

/** T01C-2AB-FINAL: finalisasi visual minor Time Schedule. */
const SHOT_DIR = shotDir("T01C-2AB-FINAL");
const P = "draf-transmisi-pipa";
const DRAFT = `/proyek/${P}/rab`;
const ACTIVE = "/proyek/spam-zona-timur/rab";

const cell = (page: Page, id: string, week: number, slug = P) =>
  page.locator(`td[data-row-id="${slug}:${id}"][data-week="${week}"]`);
const grid = (page: Page) => page.getByRole("grid", { name: "Time Schedule" });
const summary = (page: Page) =>
  page.getByRole("region", { name: "Ringkasan jadwal" });

async function openSchedule(page: Page, url = DRAFT) {
  await page.goto(url);
  await page.getByRole("tab", { name: "Time Schedule" }).click();
  await expect(summary(page)).toBeVisible();
}

async function noHorizontalOverflow(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
}

/** Ringkasan: label utuh satu baris, badge tidak menumpuk total/label. */
async function summaryLayout(page: Page) {
  return summary(page).evaluate((sec) => {
    const dts = [...sec.querySelectorAll("dt")];
    const label = dts.find((d) => d.textContent === "Total bobot terjadwal")!;
    const total = sec.querySelector('[data-testid="total-terjadwal"]')!;
    const badge = sec.querySelector('[data-testid="kesiapan"]')!;
    const overlap = (a: Element, b: Element) => {
      const r = a.getBoundingClientRect();
      const s = b.getBoundingClientRect();
      return !(
        r.right <= s.left ||
        s.right <= r.left ||
        r.bottom <= s.top ||
        s.bottom <= r.top
      );
    };
    const lineH = parseFloat(getComputedStyle(label).lineHeight);
    return {
      height: Math.round(sec.getBoundingClientRect().height),
      labelOneLine: label.getBoundingClientRect().height <= lineH + 1,
      labelClipped: dts.some((d) => d.scrollWidth > d.clientWidth),
      badgeOverTotal: overlap(badge, total),
      badgeOverLabel: overlap(badge, label),
      ccoInSummary: [...sec.querySelectorAll("button")].some((b) =>
        /CCO/.test(b.textContent ?? ""),
      ),
    };
  });
}

/** Posisi sel aktif terhadap kolom sticky kiri dan kanan pada scroller. */
async function activeCellBounds(page: Page, week: number) {
  return page.locator("[data-ts-scroller]").evaluate((sc, wk) => {
    const heads = [
      ...sc.querySelectorAll<HTMLElement>("thead tr:first-child th"),
    ];
    const box = sc.getBoundingClientRect();
    const lefts = heads.filter((e) => getComputedStyle(e).left !== "auto");
    const rights = heads.filter((e) => getComputedStyle(e).right !== "auto");
    const stickyLeft = lefts.length
      ? Math.max(...lefts.map((e) => e.getBoundingClientRect().right))
      : box.left;
    const stickyRight = rights.length
      ? Math.min(...rights.map((e) => e.getBoundingClientRect().left))
      : box.left + sc.clientWidth;
    const th = [...sc.querySelectorAll<HTMLElement>("thead th")].find(
      (t) => t.textContent?.trim().startsWith(`Mg ${wk}`) ?? false,
    )!;
    const thBox = th.getBoundingClientRect();
    const active = sc.querySelector<HTMLElement>(
      `td[aria-selected="true"][data-week="${wk}"]`,
    );
    const a = active?.getBoundingClientRect();
    return {
      stickyLeft,
      stickyRight,
      header: { left: thBox.left, right: thBox.right },
      headerClipped: th.scrollWidth > th.clientWidth,
      cell: a ? { left: a.left, right: a.right } : null,
    };
  }, week);
}

function expectInside(
  b: Awaited<ReturnType<typeof activeCellBounds>>,
  part: { left: number; right: number } | null,
) {
  expect(part).not.toBeNull();
  expect(part!.left).toBeGreaterThanOrEqual(b.stickyLeft - 1);
  expect(part!.right).toBeLessThanOrEqual(b.stickyRight + 1);
}

/** Navigasi ke minggu terakhir lalu kembali ke minggu 1. */
async function lastWeekRoundTrip(
  page: Page,
  rowId: string,
  lastWeek: number,
  shot: string,
  slug = P,
) {
  await cell(page, rowId, 1, slug).click();
  const stickyRight = await page
    .locator("[data-ts-scroller] thead tr:first-child th")
    .evaluateAll((ths) =>
      ths.some((t) => getComputedStyle(t).right !== "auto"),
    );
  await page.keyboard.press("End");
  await expect(grid(page)).toHaveAttribute(
    "aria-activedescendant",
    new RegExp(`-w${lastWeek}$`),
  );
  const end = await activeCellBounds(page, lastWeek);
  expectInside(end, end.cell);
  expectInside(end, end.header);
  expect(end.headerClipped).toBe(false);
  const restScroll = await page
    .locator("[data-ts-scroller]")
    .evaluate((sc) => sc.scrollWidth - sc.clientWidth - sc.scrollLeft);
  if (stickyRight) {
    // Total/Sisa sticky (desktop): scroller mencapai ujung kanan sehingga
    // tidak ada minggu tersembunyi di balik kolom sticky.
    expect(restScroll).toBeLessThanOrEqual(1);
  } else {
    // Tablet: Total/Sisa ikut bergulir; sisa gulir hanya untuk kolom itu.
    const totalHeadLeft = await page
      .locator("[data-ts-scroller] thead tr:first-child th")
      .filter({ hasText: /^Total$/i })
      .evaluate((t) => t.getBoundingClientRect().left);
    expect(totalHeadLeft).toBeGreaterThanOrEqual(end.cell!.right - 1);
  }
  await page.screenshot({ path: `${SHOT_DIR}/${shot}` });
  await page.keyboard.press("Home");
  await expect(grid(page)).toHaveAttribute("aria-activedescendant", /-w1$/);
  const home = await activeCellBounds(page, 1);
  expectInside(home, home.cell);
  expectInside(home, home.header);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
});

test.describe("Final desktop 1366", () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  test("ringkasan kontrak aktif: label utuh, badge tidak menumpuk, CCO di baris alat", async ({
    page,
  }) => {
    await openSchedule(page);
    const draft = await summaryLayout(page);
    await openSchedule(page, ACTIVE);
    await expect(page.getByTestId("total-terjadwal")).toHaveText("100,00%");
    await expect(page.getByTestId("kesiapan")).toHaveText(
      "Jadwal aktif • terkunci",
    );
    const active = await summaryLayout(page);
    expect(active).toMatchObject({
      labelOneLine: true,
      labelClipped: false,
      badgeOverTotal: false,
      badgeOverLabel: false,
      ccoInSummary: false,
    });
    expect(draft).toMatchObject({ labelOneLine: true, badgeOverLabel: false });
    expect(Math.abs(active.height - draft.height)).toBeLessThanOrEqual(2);
    const cco = page.getByRole("button", { name: "Buka CCO & Addendum" });
    await expect(cco).toBeVisible();
    await expect(cco).toHaveText(/Buka CCO & Addendum/);
    // Tautan berada di baris alat tabel dan tabel tidak menyusut.
    await expect(
      page.getByRole("region", { name: "Tabel jadwal" }).locator(cco),
    ).toHaveCount(1);
    const scTop = await page
      .locator("[data-ts-scroller]")
      .evaluate((e) => e.getBoundingClientRect().top);
    expect(scTop).toBeLessThanOrEqual(350);
    await noHorizontalOverflow(page);
    await page.screenshot({ path: `${SHOT_DIR}/ts-final-aktif-1366.png` });
    await cco.click();
    await expect(
      page.getByRole("tab", { name: "CCO & Addendum" }),
    ).toHaveAttribute("aria-selected", "true");
  });

  test("ringkasan draf dan placeholder pencarian lengkap", async ({ page }) => {
    await openSchedule(page);
    const search = page.getByRole("searchbox", {
      name: "Cari pekerjaan berdasarkan kode atau uraian",
    });
    await expect(search).toHaveAttribute(
      "placeholder",
      "Cari kode atau uraian",
    );
    expect(await summaryLayout(page)).toMatchObject({
      labelOneLine: true,
      labelClipped: false,
      badgeOverTotal: false,
      badgeOverLabel: false,
    });
    await page.screenshot({ path: `${SHOT_DIR}/ts-final-draf-1366.png` });
  });

  test("minggu terakhir terlihat penuh, dapat diedit, kembali ke minggu 1", async ({
    page,
  }) => {
    await openSchedule(page);
    await lastWeekRoundTrip(
      page,
      "II.2",
      22,
      "ts-final-minggu-terakhir-1366.png",
    );
    // Minggu terakhir dapat diedit pada draf.
    await page.keyboard.press("End");
    await page.keyboard.type("0,01");
    await page.keyboard.press("Enter");
    await expect(cell(page, "II.2", 22)).toHaveText(/^0,01/);
    await expect(page.getByTestId("status-simpan")).toContainText(
      "belum disimpan",
    );
  });

  test("minggu terakhir pada layar penuh dan kontrak aktif", async ({
    page,
  }) => {
    await openSchedule(page);
    await page.getByRole("button", { name: "Layar penuh" }).click();
    await lastWeekRoundTrip(
      page,
      "II.2",
      22,
      "ts-final-minggu-terakhir-fullscreen-1366.png",
    );
    await page.keyboard.press("Escape");
    await openSchedule(page, ACTIVE);
    await lastWeekRoundTrip(
      page,
      "i:B.1",
      30,
      "ts-final-minggu-terakhir-aktif-1366.png",
      "spam-zona-timur",
    );
  });
});

test.describe("Final tablet 768", () => {
  test.use({ viewport: { width: 768, height: 1024 }, hasTouch: true });

  test("placeholder pendek, kode bertingkat terbaca, ringkasan setinggi draf", async ({
    page,
  }) => {
    await openSchedule(page);
    const search = page.getByRole("searchbox", {
      name: "Cari pekerjaan berdasarkan kode atau uraian",
    });
    await expect(search).toHaveAttribute("placeholder", "Cari pekerjaan");
    expect(await search.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(
      true,
    );
    // Pencarian tetap mendukung kode dan uraian.
    await search.fill("IV.A.1");
    await expect(page.locator('tr[data-row="' + P + ':IV.A.1"]')).toBeVisible();
    await search.fill("Patok");
    await expect(page.locator('tr[data-row="' + P + ':I.4"]')).toBeVisible();
    await search.fill("");

    // Kode bertingkat tidak terpotong; hierarki (indentasi) tetap ada.
    const codes = await page
      .locator('td[role="rowheader"] span[title]')
      .evaluateAll((els) =>
        els.map((e) => ({
          text: e.textContent,
          clipped: e.scrollWidth > e.clientWidth,
          left: e.getBoundingClientRect().left,
        })),
      );
    expect(codes.filter((c) => c.clipped)).toEqual([]);
    const at = (t: string) => codes.find((c) => c.text === t)!.left;
    expect(at("IV.A")).toBeGreaterThan(at("IV"));
    expect(at("IV.A.1")).toBeGreaterThan(at("IV.A"));
    await expect(
      page.locator('td[role="rowheader"] span[title="IV.A.1"]'),
    ).toHaveText("IV.A.1");

    const draft = await summaryLayout(page);
    expect(draft).toMatchObject({
      labelOneLine: true,
      labelClipped: false,
      badgeOverLabel: false,
    });
    await noHorizontalOverflow(page);
    await page.screenshot({ path: `${SHOT_DIR}/ts-final-tablet-768.png` });

    // Akses teks lengkap pada layar sentuh: ketukan sel menampilkan kode + uraian.
    await cell(page, "IV.A.1", 6).tap();
    const statusId = await grid(page).getAttribute("aria-describedby");
    await expect(page.locator(`[id="${statusId}"]`)).toContainText(
      "IV.A.1 Pengadaan pipa PVC-O",
    );

    await openSchedule(page, ACTIVE);
    const active = await summaryLayout(page);
    expect(active).toMatchObject({
      labelOneLine: true,
      badgeOverTotal: false,
      badgeOverLabel: false,
      ccoInSummary: false,
    });
    expect(Math.abs(active.height - draft.height)).toBeLessThanOrEqual(2);
    await expect(
      page.getByRole("button", { name: "Buka CCO & Addendum" }),
    ).toBeVisible();
    await noHorizontalOverflow(page);
  });

  test("minggu terakhir pada tablet", async ({ page }) => {
    await openSchedule(page);
    await lastWeekRoundTrip(page, "II.2", 22, "ts-final-tablet-scroll-768.png");
  });
});

test.describe("Final HP 390", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("ringkasan aktif tanpa tumpukan, CCO tetap dapat diakses", async ({
    page,
  }) => {
    await openSchedule(page, ACTIVE);
    expect(await summaryLayout(page)).toMatchObject({
      labelOneLine: true,
      labelClipped: false,
      badgeOverTotal: false,
      badgeOverLabel: false,
      ccoInSummary: false,
    });
    await expect(
      page.getByRole("searchbox", {
        name: "Cari pekerjaan berdasarkan kode atau uraian",
      }),
    ).toHaveAttribute("placeholder", "Cari kode atau uraian");
    await expect(
      page.getByRole("button", { name: "Buka CCO & Addendum" }),
    ).toBeVisible();
    await noHorizontalOverflow(page);
    await page.screenshot({ path: `${SHOT_DIR}/ts-final-hp-390.png` });
  });
});
