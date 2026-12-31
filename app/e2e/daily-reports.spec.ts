import { randomUUID } from "node:crypto";
import { loadEnvConfig } from "@next/env";
import { type Browser, expect, type Page, test } from "@playwright/test";
import {
  addMember,
  cleanup,
  createProject,
  createUser,
  prepareActivation,
  runTag,
  serviceClient,
  signedInClient,
  TEST_PASSWORD,
  wibDate,
} from "../src/shared/supabase/test-support";
import { shotDir } from "./shots";

/** T06: laporan harian dan foto di database dengan dua akun (U02–U04, LH-10). */
loadEnvConfig(process.cwd());
const SHOT_DIR = shotDir("T06");
const tag = runTag();
const mail = (who: string) => `${who}.${tag.toLowerCase()}@uji.simp.local`;
const CODE = `E2E-L-${tag}`;
const TODAY = wibDate();
const LIST = `/akun/proyek/${CODE}/laporan`;
const DAY = `${LIST}/${TODAY}`;
const PHONE = { width: 360, height: 800 };
const LAPTOP = { width: 1366, height: 768 };
const ids: Record<string, string> = {};
const pages: Record<string, Page> = {};
let projectId = "";
let jpeg: Buffer;

test.describe.configure({ mode: "serial" });

async function session(
  browser: Browser,
  who: string,
  viewport: { width: number; height: number },
): Promise<Page> {
  const context = await browser.newContext({
    viewport,
    locale: "id-ID",
    timezoneId: "Asia/Jakarta",
  });
  const page = await context.newPage();
  await page.goto("/masuk");
  await page.getByLabel("Email").fill(mail(who));
  await page.getByLabel("Kata sandi").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Masuk" }).click();
  await expect(page).toHaveURL(/\/akun$/);
  return page;
}

const as = (who: string): Page => {
  const p = pages[who];
  if (!p) throw new Error(`halaman ${who} belum dibuka`);
  return p;
};
const saved = (page: Page) =>
  expect(page.getByRole("region", { name: "Aksi laporan" })).toContainText(
    /Tersimpan pukul/,
    { timeout: 10_000 },
  );

async function addWork(page: Page, volume: string, location: string) {
  await page.getByRole("button", { name: "Tambah pekerjaan" }).click();
  await page.getByRole("combobox", { name: "Cari pekerjaan" }).fill("galian");
  await page.getByRole("option", { name: /Galian tanah/ }).click();
  await page.getByLabel("Volume hari ini").last().fill(volume);
  await page.getByLabel("Lokasi / STA").last().fill(location);
}

/** Bagian yang sudah lengkap tertutup saat halaman dibuka. */
const openWork = (page: Page) =>
  page.getByRole("button", { name: /^3\. Pekerjaan dan volume/ }).click();

async function dbReport() {
  const { data, error } = await serviceClient()
    .from("daily_reports")
    .select(
      "id, report_no, daily_revisions!daily_revisions_report_id_project_id_fkey(status, submitted_name, daily_contributions(id, author_name, volume::text, daily_photos(id)))",
    )
    .eq("project_id", projectId)
    .eq("report_date", TODAY);
  if (error) throw new Error(error.message);
  return data;
}

test.beforeAll(async ({ browser }) => {
  const db = serviceClient();
  for (const [key, name] of [
    ["adm", "Admin Laporan"],
    ["tl", "Rina Team Leader"],
    ["ani", "Ani Inspector"],
    ["budi", "Budi Inspector"],
    ["oka", "Oka Owner"],
  ] as const)
    ids[key] = await createUser(db, mail(key), name);
  await db.from("profiles").update({ is_admin: true }).eq("id", ids.adm!);
  projectId = await createProject(db, CODE, "Jaringan Pipa Laporan Uji");
  for (const [who, role, pic] of [
    ["tl", "team_leader", false],
    ["ani", "inspector", true],
    ["budi", "inspector", false],
    ["oka", "owner", false],
  ] as const)
    await addMember(db, {
      project_id: projectId,
      user_id: ids[who] ?? "",
      role,
      is_pic: pic,
      active_from: wibDate(-14),
    });
  const version = await db
    .from("contract_versions")
    .select("id")
    .eq("project_id", projectId)
    .single();
  const item = await db
    .from("work_items")
    .insert({ project_id: projectId })
    .select("id")
    .single();
  await db.from("item_versions").insert({
    contract_version_id: version.data!.id,
    work_item_id: item.data!.id,
    project_id: projectId,
    kind: "item",
    position: 0,
    code: "1",
    description: "Galian tanah",
    unit: "m",
    volume: 1000,
    unit_price: 50_000,
  });
  await prepareActivation(db, projectId);
  const { error } = await (
    await signedInClient(mail("adm"))
  ).rpc("set_project_status", {
    p_project: projectId,
    p_status: "aktif",
    p_reason: "",
    p_operation_id: randomUUID(),
  });
  if (error) throw new Error(error.message);
  for (const [who, size] of [
    ["ani", PHONE],
    ["budi", PHONE],
    ["tl", LAPTOP],
  ] as const)
    pages[who] = await session(browser, who, size);
  jpeg = await as("tl").screenshot({ type: "jpeg", quality: 60 });
});

test.afterAll(async () => {
  for (const p of Object.values(pages)) await p.context().close();
  const db = serviceClient();
  const { data } = await db
    .from("daily_photos")
    .select("path")
    .eq("project_id", projectId);
  if (data?.length)
    await db.storage.from("laporan-foto").remove(data.map((p) => p.path));
  await cleanup(db, [projectId], Object.values(ids));
});

test("U02: PIC dan Team Leader menekan Laporan Hari Ini bersamaan = satu laporan", async () => {
  for (const who of ["ani", "tl"]) await as(who).goto(LIST);
  await expect(
    as("ani")
      .getByRole("link", { name: /Belum dibuat/ })
      .first(),
  ).toBeVisible();
  await Promise.all(
    ["ani", "tl"].map((who) =>
      as(who).getByRole("button", { name: "Laporan Hari Ini" }).click(),
    ),
  );
  for (const who of ["ani", "tl"]) {
    await expect(as(who)).toHaveURL(new RegExp(`${DAY}$`));
    await expect(
      as(who).getByRole("heading", { name: "Laporan LH-008" }),
    ).toBeVisible();
  }
  expect(await dbReport()).toHaveLength(1);
});

test("U03: dua Inspector 50 m dan 35 m tampil sebagai satu laporan 85 m", async () => {
  const [ani, budi] = [as("ani"), as("budi")];
  await ani.locator('label[for="kondisi-ada-kegiatan"]').click();
  await addWork(ani, "50", "STA 0+100");
  await saved(ani);

  await budi.goto(DAY);
  await expect(budi.getByText("Dicatat oleh Ani Inspector")).toBeVisible();
  // Kontributor: catatan Ani terkunci, rekap hanya baca, tanpa tombol kirim.
  await expect(budi.getByLabel("Volume hari ini")).toBeDisabled();
  await expect(budi.locator("#cuaca-pagi-baik")).toBeDisabled();
  await addWork(budi, "35", "STA 0+400");
  await saved(budi);
  await budi.screenshot({ path: `${SHOT_DIR}/kontributor-360.png` });
  await budi.getByRole("button", { name: "Preview Laporan" }).click();
  await expect(budi.getByRole("button", { name: "Kirim laporan" })).toHaveCount(
    0,
  );
  await budi.getByRole("button", { name: "Ubah", exact: true }).click();

  // PIC melihat entri Budi tanpa memuat ulang halaman.
  await ani.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(ani.getByText("Dicatat oleh Budi Inspector")).toBeVisible();
  await expect(
    ani.getByText("Sisa setelah hari ini 915 m").first(),
  ).toBeVisible();
  const [r] = await dbReport();
  const list = r?.daily_revisions[0]?.daily_contributions ?? [];
  expect(list.reduce((s, c) => s + Number(c.volume), 0)).toBe(85);
  expect(new Set(list.map((c) => c.author_name)).size).toBe(2);
});

test("LH-10: baris yang sama diubah berdua ditampilkan untuk dibandingkan", async () => {
  const [ani, tl] = [as("ani"), as("tl")];
  await tl.reload();
  await tl.getByLabel("Volume hari ini").first().fill("52");
  // Regresi: isian segera setelah muat ulang (sebelum hidrasi) dulu hilang diam-diam.
  await saved(tl);
  const volumes = (await dbReport())[0]?.daily_revisions[0]
    ?.daily_contributions;
  expect(volumes?.map((c) => Number(c.volume)).sort()).toEqual([35, 52]);
  await ani.getByLabel("Volume hari ini").first().fill("51");
  const panel = ani.getByRole("alert", {
    name: "Perbedaan isian Pekerjaan 1",
  });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("row", { name: "Volume 51 52" })).toBeVisible();
  await expect(ani.getByLabel("Volume hari ini").first()).toHaveValue("51");
  await panel.scrollIntoViewIfNeeded();
  await ani.screenshot({ path: `${SHOT_DIR}/konflik-360.png` });
  await panel.getByRole("button", { name: "Pakai versi terbaru" }).click();
  await expect(panel).toBeHidden();
  await expect(ani.getByLabel("Volume hari ini").first()).toHaveValue("52");
  await ani.getByLabel("Volume hari ini").first().fill("50");
  await saved(ani);
});

test("U04: draf tanpa foto tersimpan; pengiriman ditahan sampai foto tersedia", async () => {
  const ani = as("ani");
  await ani.locator("#tk-pekerja").fill("8");
  await ani.locator("#jam-mulai").fill("07:30");
  await ani.locator("#jam-selesai").fill("16:30");
  for (const p of ["pagi", "siang", "sore"])
    await ani.locator(`label[for="cuaca-${p}-baik"]`).click();
  await ani.locator('label[for="material-tidak"]').click();
  await ani.locator('label[for="masalah-tidak"]').click();
  await saved(ani);
  // Draf tetap ada setelah halaman dimuat ulang.
  await ani.reload();
  await ani.getByRole("button", { name: "Preview Laporan" }).click();
  await expect(
    ani.getByRole("alert").filter({
      hasText: "2 isian perlu dilengkapi sebelum dikirim",
    }),
  ).toContainText("tambahkan minimal satu foto");
  await ani.getByRole("button", { name: "Kirim laporan" }).click();
  await expect(ani.getByText("tambahkan minimal satu foto.")).toHaveCount(2);
  expect((await dbReport())[0]?.daily_revisions[0]?.status).toBe("draf");
});

test("LH-04: koneksi putus saat mengunggah, Coba lagi menghasilkan satu foto", async () => {
  const ani = as("ani");
  const pick = (n: number) =>
    ani.getByLabel(/Pilih foto .* dari galeri/).nth(n);
  await ani.context().setOffline(true);
  await pick(0).setInputFiles({
    name: "galian.jpg",
    mimeType: "image/jpeg",
    buffer: jpeg,
  });
  const retry = ani.getByRole("button", { name: "Coba lagi" });
  await expect(retry.first()).toBeVisible();
  await retry.first().scrollIntoViewIfNeeded();
  await ani.screenshot({ path: `${SHOT_DIR}/foto-gagal-360.png` });
  await ani.context().setOffline(false);
  await retry.first().click();
  await expect(retry).toHaveCount(0);
  await expect(
    ani.getByRole("button", { name: "Lihat foto galian.jpg", exact: true }),
  ).toBeVisible();
  // Berkas yang bukan foto dijelaskan, bukan dianggap terunggah.
  await pick(1).setInputFiles({
    name: "catatan.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from("bukan foto"),
  });
  await expect(
    ani.getByRole("alert").filter({
      hasText: "catatan.jpg tidak dapat dibaca sebagai foto",
    }),
  ).toBeVisible();
  await ani
    .getByRole("button", { name: /Lihat foto catatan.jpg/ })
    .press("Enter");
  await ani.getByRole("button", { name: "Hapus foto" }).click();
  await pick(1).setInputFiles({
    name: "pipa.jpg",
    mimeType: "image/jpeg",
    buffer: jpeg,
  });
  await expect(
    ani.getByRole("button", { name: "Lihat foto pipa.jpg", exact: true }),
  ).toBeVisible();
  await saved(ani);
  const photos = (await dbReport())[0]?.daily_revisions[0]?.daily_contributions;
  expect(photos?.map((c) => c.daily_photos.length)).toEqual([1, 1]);
  // Setelah dimuat ulang, foto berasal dari penyimpanan privat.
  await ani.reload();
  await openWork(ani);
  const image = ani.getByRole("listitem").locator("img").first();
  await expect
    .poll(() => image.evaluate((i: HTMLImageElement) => i.naturalWidth))
    .toBeGreaterThan(0);
  expect(
    await ani.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
});

test("U03: PIC diganti; pengganti melanjutkan lalu mengirim, nama penulis tetap", async () => {
  const [tl, budi] = [as("tl"), as("budi")];
  const pic = await serviceClient()
    .from("project_members")
    .select("id")
    .eq("project_id", projectId)
    .eq("is_pic", true)
    .single();
  const moved = await (
    await signedInClient(mail("tl"))
  ).rpc("transfer_pic", {
    p_project: projectId,
    p_new_user: ids.budi ?? "",
    p_start: TODAY,
    p_reason: "Rotasi petugas",
    p_operation_id: randomUUID(),
    p_expected_member: pic.data?.id ?? "",
  });
  expect(moved.error).toBeNull();
  await budi.reload();
  await openWork(budi);
  await expect(budi.getByText("Dicatat oleh Ani Inspector")).toBeVisible();
  await budi.getByRole("button", { name: "Preview Laporan" }).click();
  await expect(budi.getByText("PIC Budi Inspector")).toBeVisible();
  await budi.getByRole("button", { name: "Kirim laporan" }).click();
  await expect(budi.getByRole("status")).toContainText(
    "Menunggu persetujuan Team Leader",
  );
  await budi.screenshot({ path: `${SHOT_DIR}/terkirim-360.png` });
  const reports = await dbReport();
  expect(reports).toHaveLength(1);
  expect(reports[0]?.daily_revisions[0]).toMatchObject({
    status: "menunggu-persetujuan",
    submitted_name: "Budi Inspector",
  });
  // Team Leader membaca laporan terkirim tanpa menunggu Engineer.
  await tl.goto(DAY);
  await expect(tl.getByText("oleh Ani Inspector")).toBeVisible();
  await expect(tl.getByText("Budi Inspector mengirim laporan")).toBeVisible();
  await tl.screenshot({
    path: `${SHOT_DIR}/terkirim-1366.png`,
    fullPage: true,
  });
  await tl.goto(LIST);
  await expect(
    tl.getByRole("link", { name: /2 pekerjaan .* Menunggu persetujuan/ }),
  ).toBeVisible();
  await tl.screenshot({ path: `${SHOT_DIR}/daftar-1366.png` });
});

test("AK-02: Owner tidak membuka laporan yang belum disetujui", async ({
  browser,
}) => {
  const oka = await session(browser, "oka", PHONE);
  await oka.goto(DAY);
  await expect(
    oka.getByText("Laporan tanggal ini belum disetujui"),
  ).toBeVisible();
  await expect(oka.getByText("STA")).toHaveCount(0);
  await oka.context().close();
});
