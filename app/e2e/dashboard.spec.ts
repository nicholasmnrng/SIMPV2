import { shotDir } from "./shots";
import { expect, test, type Page } from "@playwright/test";

const SHOT_DIR = `${shotDir("T01B")}/team-leader`;
const MAIN = "/proyek/spam-zona-timur";
const ROAD = "/proyek/jalan-mekarwangi-ruas-3";

const VIEWPORTS = [
  { name: "360", width: 360, height: 800, mobile: true },
  { name: "390", width: 390, height: 844, mobile: true },
  { name: "768", width: 768, height: 1024, mobile: false },
  { name: "1366", width: 1366, height: 768, mobile: false },
] as const;

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(
    overflow,
    "halaman tidak boleh bergulir horizontal",
  ).toBeLessThanOrEqual(0);
}

async function expectChartRendered(page: Page) {
  const chart = page.getByRole("img", { name: /Kurva S/ });
  await expect(chart.locator("svg.recharts-surface")).toBeVisible();
  await expect(chart.locator(".recharts-line-curve").first()).toBeVisible();
}

const region = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true });

for (const vp of VIEWPORTS) {
  test.describe(`viewport ${vp.name}px`, () => {
    test.use({
      viewport: { width: vp.width, height: vp.height },
      isMobile: vp.mobile,
      hasTouch: vp.mobile,
    });

    test("dashboard Team Leader tampil lengkap dan ringkas", async ({
      page,
    }) => {
      await page.goto(MAIN);
      const switcher = page.getByRole("combobox", { name: "Pilih proyek" });
      await expect(switcher).toContainText(
        "Zona Timur Kecamatan Sukamaju Tahap II",
      );
      // Pemilih proyek + pemilih peran simulasi.
      await expect(page.getByRole("combobox")).toHaveCount(2);

      const summary = page.getByRole("region", { name: "Ringkasan progres" });
      await expect(summary.getByText("82,02%")).toBeVisible();
      await expect(summary.getByText(/per 13 Desember 2026/)).toBeVisible();
      await expect(summary.getByText("85,80%")).toBeVisible();
      await expect(summary.getByText("\u22126,05\u00a0poin")).toBeVisible();
      await expect(summary.getByText("Minggu 24 belum disahkan")).toBeVisible();
      await expect(summary.getByText("40", { exact: true })).toBeVisible();

      // Antrean dari state laporan bersama: 1 harian + 1 mingguan.
      const queue = region(page, "Periksa laporan");
      await expect(queue.getByRole("listitem")).toHaveCount(2);
      await expect(
        queue.getByRole("link", { name: "Harian LH-168" }),
      ).toBeVisible();

      // Pekerjaan terlambat maksimal 3 + perluas.
      const delayed = region(page, "Pekerjaan terlambat");
      await expect(
        delayed.getByRole("button", { name: "Tampilkan semua (5)" }),
      ).toBeVisible();

      // Skenario foto gagal tidak muncul pada demo utama.
      await expect(page.getByText("Gagal dimuat")).toHaveCount(0);
      // Teks tahap pengembangan tidak tampil di layar utama.
      await expect(
        page.getByText(/tahap berikutnya|Prototipe T01A/),
      ).toHaveCount(0);
      await expect(
        page.getByText(/^(Data simulasi|Simulasi)$/).filter({ visible: true }),
      ).toBeVisible();

      await expectChartRendered(page);
      const chartBox = await page
        .getByRole("img", { name: /Kurva S/ })
        .boundingBox();
      const queueBox = await queue.boundingBox();
      const chartPanel = await region(page, "Kurva S").boundingBox();
      if (!chartBox || !queueBox || !chartPanel)
        throw new Error("tidak terukur");

      if (vp.width < 1024) {
        // HP/tablet: ringkasan → antrean → Kurva S → terlambat → dokumentasi.
        const delayedBox = await delayed.boundingBox();
        const docsBox = await region(page, "Dokumentasi terbaru").boundingBox();
        expect(queueBox.y).toBeLessThan(chartPanel.y);
        expect(chartPanel.y).toBeLessThan(delayedBox!.y);
        expect(delayedBox!.y).toBeLessThan(docsBox!.y);
      } else {
        // Laptop: grafik 280–340 px, tidak ikut tinggi antrean, kurva dimulai di atas lipatan.
        expect(chartBox.height).toBeGreaterThanOrEqual(280);
        expect(chartBox.height).toBeLessThanOrEqual(340);
        expect(chartPanel.x).toBeLessThan(queueBox.x);
        expect(chartBox.y + chartBox.height).toBeLessThanOrEqual(
          vp.height + 40,
        );
      }

      await expectNoHorizontalOverflow(page);
      await page.screenshot({
        path: `${SHOT_DIR}/dashboard-${vp.name}-full.png`,
        fullPage: true,
      });
      await page.screenshot({
        path: `${SHOT_DIR}/dashboard-${vp.name}-fold.png`,
      });
    });

    test("menu navigasi dapat dibuka", async ({ page }) => {
      await page.goto(MAIN);
      if (vp.width < 1024) {
        await page.getByRole("button", { name: "Buka menu" }).click();
        const dialog = page.getByRole("dialog");
        await expect(
          dialog.getByRole("link", { name: "Dashboard" }),
        ).toHaveAttribute("aria-current", "page");
        await page.keyboard.press("Escape");
        await expect(dialog).toBeHidden();
      } else {
        await expect(
          page
            .getByRole("navigation", { name: "Menu proyek" })
            .getByRole("link", { name: "Dashboard" }),
        ).toHaveAttribute("aria-current", "page");
      }
    });
  });
}

test.describe("laptop 1366 × 768", () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  test("pemilih proyek, antrean kosong dan grafik melebar", async ({
    page,
  }) => {
    await page.goto(MAIN);
    await page.getByRole("combobox", { name: "Pilih proyek" }).click();
    await expect(page.getByRole("option")).toHaveCount(3);
    await page
      .getByRole("option", { name: /Laboratorium Terpadu Blok C/ })
      .click();
    await expect(page).toHaveURL(/\/proyek\/lab-terpadu-blok-c$/);
    await expect(region(page, "Periksa laporan")).toHaveCount(0);
    await expect(page.getByText("Tidak ada yang menunggu")).toBeVisible();
    await expectChartRendered(page);
    await page.screenshot({
      path: `${SHOT_DIR}/dashboard-1366-antrean-kosong.png`,
      fullPage: true,
    });
  });

  test("skenario uji: belum ada progres resmi dan foto gagal", async ({
    page,
  }) => {
    await page.goto(ROAD);
    const summary = page.getByRole("region", { name: "Ringkasan progres" });
    await expect(summary.getByText("Belum ada")).toBeVisible();
    await expect(
      summary.getByText("Minggu 1 dan 2 belum disahkan"),
    ).toBeVisible();
    await expect(page.getByText("Gagal dimuat")).toBeVisible();
    await expectChartRendered(page);
    await page.screenshot({
      path: `${SHOT_DIR}/skenario-belum-resmi-foto-gagal-1366.png`,
      fullPage: true,
    });
  });

  test("Detail proyek, antrean lengkap dan info Kurva S", async ({ page }) => {
    await page.goto(MAIN);
    await page.getByRole("button", { name: "Detail proyek" }).click();
    await expect(
      page.getByRole("dialog").getByText("Nilai pekerjaan"),
    ).toBeVisible();
    await expect(
      page.getByRole("dialog").getByText("Rp5,51\u00a0miliar"),
    ).toBeVisible();
    await page.screenshot({ path: `${SHOT_DIR}/detail-proyek-1366.png` });
    await page.keyboard.press("Escape");

    const queue = region(page, "Periksa laporan");
    await expect(queue.getByRole("listitem")).toHaveCount(2);
    await expect(
      queue.getByRole("button", { name: /Lihat semua/ }),
    ).toHaveCount(0);

    await page.getByRole("button", { name: "Informasi Kurva S" }).click();
    await expect(
      page.getByText(/Garis putus-putus adalah progres sementara/),
    ).toBeVisible();
    await page.keyboard.press("Escape");
  });

  test("Kurva S interaktif: tooltip, seri dan tabel", async ({ page }) => {
    await page.goto(MAIN);
    await expectChartRendered(page);
    const chart = page.getByRole("img", { name: /Kurva S/ });
    const box = (await chart.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.3);
    await expect(page.getByText(/^Minggu \d+ • s\.d\./)).toBeVisible();
    await page.screenshot({ path: `${SHOT_DIR}/kurva-s-tooltip-1366.png` });

    const plan = page.getByRole("button", { name: "Rencana", exact: true });
    await plan.click();
    await expect(plan).toHaveAttribute("aria-pressed", "false");
    await plan.click();
    await page.getByRole("button", { name: "Per minggu" }).click();
    await expect(page.getByText("Rencana per minggu")).toBeVisible();
    await page.getByRole("button", { name: "Tabel", exact: true }).click();
    await expect(
      page
        .getByRole("table", { name: "Data Kurva S per minggu" })
        .getByRole("row"),
    ).toHaveCount(31);
  });

  test("navigasi keyboard: lewati, fokus terlihat, ganti proyek", async ({
    page,
  }) => {
    await page.goto(MAIN);
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Langsung ke konten" });
    await expect(skip).toBeFocused();
    await page.keyboard.press("Enter");

    const switcher = page.getByRole("combobox", { name: "Pilih proyek" });
    for (
      let i = 0;
      i < 6 &&
      !(await switcher.evaluate((el) => el === document.activeElement));
      i++
    ) {
      await page.keyboard.press("Tab");
    }
    await expect(switcher).toBeFocused();
    const focusStyle = await switcher.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { outline: cs.outlineStyle, shadow: cs.boxShadow };
    });
    expect(
      focusStyle.outline !== "none" || focusStyle.shadow !== "none",
      "fokus harus terlihat (outline atau ring)",
    ).toBe(true);
    await page.screenshot({ path: `${SHOT_DIR}/keyboard-fokus-1366.png` });

    await page.keyboard.press("Enter");
    await expect(page.getByRole("listbox")).toBeVisible();
    // Fokus opsi berpindah asinkron; tunggu sebelum tombol berikutnya.
    const options = page.getByRole("option");
    await expect(options.first()).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(options.nth(1)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/proyek\/lab-terpadu-blok-c$/);

    // Tombol informasi dan tampilan grafik dapat dicapai dengan Tab.
    await page.getByRole("button", { name: "Informasi Kurva S" }).focus();
    await page.keyboard.press("Enter");
    await expect(
      page.getByText(/Garis putus-putus adalah progres sementara/),
    ).toBeVisible();
  });

  test("manifest PWA dan ikon lokal", async ({ request }) => {
    const res = await request.get("/manifest.webmanifest");
    expect(res.ok()).toBe(true);
    const manifest = (await res.json()) as {
      icons: { src: string }[];
      display: string;
    };
    expect(manifest.display).toBe("standalone");
    for (const icon of manifest.icons) {
      expect((await request.get(icon.src)).ok(), icon.src).toBe(true);
    }
  });
});

test.describe("zoom 200% (1366 × 768 setara 683 × 384 CSS px)", () => {
  test.use({ viewport: { width: 683, height: 384 }, deviceScaleFactor: 2 });

  test("tetap terbaca tanpa gulir horizontal", async ({ page }) => {
    await page.goto(MAIN);
    await expect(
      page.getByRole("combobox", { name: "Pilih proyek" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Buka menu" })).toBeVisible();
    await expect(
      page
        .getByRole("region", { name: "Ringkasan progres" })
        .getByText("82,02%"),
    ).toBeVisible();
    await expectChartRendered(page);
    await expectNoHorizontalOverflow(page);
    await page.screenshot({
      path: `${SHOT_DIR}/zoom-200-1366.png`,
      fullPage: true,
    });
  });
});
