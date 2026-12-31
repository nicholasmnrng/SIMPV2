import { expect, type Page } from "@playwright/test";

/**
 * Folder screenshot review. Hanya tahap yang sedang direview (REVIEW_STAGE)
 * yang menulis ke docs/review; tahap lain ke test-results agar arsip tidak tertimpa.
 */
export function shotDir(stage: string): string {
  return process.env.REVIEW_STAGE === stage
    ? `../docs/review/${stage}`
    : `test-results/shots/${stage}`;
}

/**
 * Halaman siap difoto: isi, huruf dan semua foto sudah dimuat. Foto yang gagal
 * menggagalkan pengambilan gambar, bukan menghasilkan kotak kosong.
 */
export async function pageReady(page: Page): Promise<void> {
  await page.waitForLoadState("networkidle");
  await expect(page.getByText(/^Memuat/).filter({ visible: true })).toHaveCount(
    0,
  );
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            [...document.images].filter(
              (i) => i.checkVisibility() && !(i.complete && i.naturalWidth > 0),
            ).length,
        ),
      { message: "foto belum selesai dimuat", timeout: 20_000 },
    )
    .toBe(0);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      [...document.images]
        .filter((i) => i.checkVisibility())
        .map((i) => i.decode()),
    );
  });
}
