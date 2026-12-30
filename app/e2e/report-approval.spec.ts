import { randomUUID } from "node:crypto";
import { loadEnvConfig } from "@next/env";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { withExifGps } from "../src/features/inspector/photo-location.fixture";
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

/** T07: persetujuan, revisi, versi berlaku, K1 dan lokasi foto (U05, LH-11). */
loadEnvConfig(process.cwd());
const SHOT_DIR = shotDir("T07");
const tag = runTag();
const mail = (who: string) => `${who}.${tag.toLowerCase()}@uji.simp.local`;
const CODE = `E2E-S-${tag}`;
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

test.beforeAll(async ({ browser }) => {
  const db = serviceClient();
  for (const [key, name] of [
    ["adm", "Admin Laporan"],
    ["tl", "Rina Team Leader"],
    ["ani", "Ani Inspector"],
    ["eko", "Eko Engineer"],
  ] as const)
    ids[key] = await createUser(db, mail(key), name);
  await db.from("profiles").update({ is_admin: true }).eq("id", ids.adm!);
  projectId = await createProject(db, CODE, "Jaringan Pipa Persetujuan Uji");
  for (const [who, role, pic] of [
    ["tl", "team_leader", false],
    ["ani", "inspector", true],
    ["eko", "engineer", false],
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
    ["eko", PHONE],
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
    await db.storage
      .from("laporan-foto")
      .remove([...new Set(data.map((p) => p.path))]);
  await cleanup(db, [projectId], Object.values(ids));
});

const noOverflow = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
const row = (page: Page) =>
  page.getByRole("list", { name: "Laporan harian" }).getByRole("listitem");

test("foto: GPS dari berkas, dari HP saat memotret, atau ditandai tanpa lokasi", async () => {
  const ani = as("ani");
  await ani.context().grantPermissions(["geolocation"]);
  await ani
    .context()
    .setGeolocation({ latitude: -7.25, longitude: 110.75, accuracy: 8 });
  await ani.goto(LIST);
  await ani.getByRole("button", { name: "Laporan Hari Ini" }).click();
  await ani.locator('label[for="kondisi-ada-kegiatan"]').click();
  await addWork(ani, "50", "STA 0+100");
  const gallery = ani.getByLabel(/Pilih foto .* dari galeri/);
  await gallery.setInputFiles({
    name: "galian.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from(withExifGps(jpeg, -7.123456, 110.654321)),
  });
  await ani.getByLabel(/Ambil foto .* dengan kamera/).setInputFiles({
    name: "kamera.jpg",
    mimeType: "image/jpeg",
    buffer: jpeg,
  });
  await gallery.setInputFiles({
    name: "kiriman.jpg",
    mimeType: "image/jpeg",
    buffer: jpeg,
  });
  await expect(ani.getByText("1 foto tanpa lokasi GPS.")).toBeVisible();
  await ani.getByRole("button", { name: "Lihat foto kamera.jpg" }).click();
  await expect(
    ani.getByText(/-7,25000; 110,75000 • lokasi HP .* ±8 m/),
  ).toBeVisible();
  await ani.keyboard.press("Escape");
  await saved(ani);
  const { data } = await serviceClient()
    .from("daily_photos")
    .select("name, latitude, longitude, location_source")
    .eq("project_id", projectId)
    .order("name");
  expect(data).toEqual([
    {
      name: "galian.jpg",
      latitude: -7.123456,
      longitude: 110.654321,
      location_source: "foto",
    },
    {
      name: "kamera.jpg",
      latitude: -7.25,
      longitude: 110.75,
      location_source: "perangkat",
    },
    {
      name: "kiriman.jpg",
      latitude: null,
      longitude: null,
      location_source: null,
    },
  ]);
});

test("Engineer memberi catatan opsional tanpa tombol keputusan", async () => {
  const [ani, eko] = [as("ani"), as("eko")];
  await ani.locator("#tk-pekerja").fill("8");
  await ani.locator("#jam-mulai").fill("07:30");
  await ani.locator("#jam-selesai").fill("16:30");
  for (const p of ["pagi", "siang", "sore"])
    await ani.locator(`label[for="cuaca-${p}-baik"]`).click();
  await ani.locator('label[for="material-tidak"]').click();
  await ani.locator('label[for="masalah-tidak"]').click();
  await saved(ani);
  await ani.getByRole("button", { name: "Preview Laporan" }).click();
  await ani.getByRole("button", { name: "Kirim laporan" }).click();
  await expect(ani.getByRole("status")).toContainText(
    "Menunggu persetujuan Team Leader",
  );
  await expect(ani.getByRole("button", { name: "Setujui" })).toHaveCount(0);

  await eko.goto(LIST);
  await eko
    .getByRole("region", { name: /Perlu ditindaklanjuti/ })
    .getByRole("link", { name: /Menunggu persetujuan/ })
    .click();
  await eko
    .getByLabel("Tambah catatan (opsional)")
    .fill("Kedalaman galian perlu dicek.");
  await eko.getByRole("button", { name: "Simpan catatan" }).click();
  await expect(eko.getByText("Eko Engineer •")).toBeVisible();
  await expect(eko.getByRole("button", { name: "Setujui" })).toHaveCount(0);
  await noOverflow(eko);
  await eko.screenshot({ path: `${SHOT_DIR}/catatan-engineer-360.png` });
});

test("U05: minta revisi beralasan, PIC memperbaiki, versi perbaikan disetujui", async () => {
  const [ani, tl] = [as("ani"), as("tl")];
  await tl.goto(LIST);
  await tl
    .getByRole("region", { name: /Perlu ditindaklanjuti/ })
    .getByRole("link", { name: /Menunggu persetujuan/ })
    .click();
  await expect(tl.getByText("Kedalaman galian perlu dicek.")).toBeVisible();
  // Bukti lokasi dapat diperiksa sebelum memutuskan.
  await tl.getByRole("button", { name: "Lihat foto galian.jpg" }).click();
  await expect(
    tl.getByText(/-7,12346; 110,65432 • dari data foto/),
  ).toBeVisible();
  await expect(tl.getByRole("link", { name: "Buka peta" })).toHaveAttribute(
    "href",
    /q=-7\.123456,110\.654321$/,
  );
  await tl.screenshot({ path: `${SHOT_DIR}/lokasi-foto-1366.png` });
  await tl.keyboard.press("Escape");
  await expect(tl.getByRole("dialog")).toHaveCount(0);
  await tl.screenshot({
    path: `${SHOT_DIR}/periksa-1366.png`,
    fullPage: true,
  });
  await tl.getByRole("button", { name: "Minta revisi" }).click();
  await tl.getByRole("button", { name: "Kirim permintaan" }).click();
  await expect(tl.getByText("Alasan revisi wajib diisi.")).toBeVisible();
  await tl.getByLabel("Alasan revisi").fill("Volume seharusnya 45 m");
  await tl.getByRole("button", { name: "Kirim permintaan" }).click();
  await expect(tl.getByText("Perlu revisi dari Team Leader")).toBeVisible();

  await ani.goto(LIST);
  await expect(
    ani.getByRole("region", { name: /Perlu ditindaklanjuti/ }),
  ).toContainText("Volume seharusnya 45 m");
  await noOverflow(ani);
  await ani.screenshot({ path: `${SHOT_DIR}/antrean-pic-360.png` });
  await ani.getByRole("link", { name: /Volume seharusnya 45 m/ }).click();
  await expect(ani.getByRole("alert").first()).toContainText(
    "Volume seharusnya 45 m",
  );
  await ani.getByLabel("Volume hari ini").fill("45");
  await saved(ani);
  await ani.getByRole("button", { name: "Preview Laporan" }).click();
  await ani.getByRole("button", { name: "Kirim ulang" }).click();
  await expect(ani.getByRole("status")).toContainText(
    "Menunggu persetujuan Team Leader",
  );

  await tl.goto(DAY);
  await tl.getByRole("button", { name: "Setujui" }).click();
  await expect(tl.getByRole("status")).toContainText(
    "Disetujui Rina Team Leader",
  );
  await tl.goto(LIST);
  await expect(
    tl.getByRole("region", { name: /Perlu ditindaklanjuti/ }),
  ).toHaveCount(0);
  const today = row(tl).first();
  await expect(today).toContainText("Revisi 1");
  await expect(today).toContainText("Disetujui");
  await today.getByRole("link", { name: /^Riwayat/ }).click();
  await tl.getByRole("link", { name: "Laporan awal" }).click();
  await expect(tl.getByRole("status")).toContainText(
    "Dikembalikan untuk revisi",
  );
  await expect(tl.getByText(/^50\sm/)).toBeVisible();
  await expect(tl.getByRole("button", { name: "Buka revisi" })).toHaveCount(0);
  // Berkas foto versi lama tetap dapat dibuka.
  await expect
    .poll(() =>
      tl
        .getByRole("list", { name: "Foto 1", exact: true })
        .locator("img")
        .evaluateAll((all) =>
          all.map((i) => (i as HTMLImageElement).naturalWidth > 0),
        ),
    )
    .toEqual([true, true, true]);
  await tl.screenshot({
    path: `${SHOT_DIR}/versi-lama-1366.png`,
    fullPage: true,
  });
});

test("LH-11: revisi setelah disetujui tidak mengganti versi berlaku; dapat dibatalkan", async () => {
  const tl = as("tl");
  await tl.goto(DAY);
  await tl.getByRole("button", { name: "Buka revisi" }).click();
  await tl.getByLabel("Alasan revisi").fill("Koreksi hasil ukur");
  await tl
    .getByRole("dialog")
    .getByRole("button", { name: "Buka revisi" })
    .click();
  await expect(
    tl.getByText("Revisi 2 atas laporan yang sudah disetujui"),
  ).toBeVisible();
  await tl.screenshot({ path: `${SHOT_DIR}/revisi-resmi-1366.png` });
  await tl.goto(LIST);
  await expect(row(tl).first()).toContainText("Revisi 2 sedang diisi");
  await expect(row(tl).first()).toContainText("Disetujui");
  await tl.screenshot({ path: `${SHOT_DIR}/daftar-1366.png` });
  await tl.goto(DAY);
  await tl.getByRole("button", { name: "Batalkan revisi" }).click();
  await tl.getByLabel("Alasan pembatalan").fill("Data awal sudah benar");
  await tl
    .getByRole("dialog")
    .getByRole("button", { name: "Batalkan revisi" })
    .click();
  await expect(tl.getByRole("status")).toContainText(
    "Disetujui Rina Team Leader",
  );
  await expect(
    tl.getByText("Alasan pembatalan: Data awal sudah benar"),
  ).toBeVisible();
});

test("K1: Team Leader yang mengirim sendiri menulis alasan dan ditandai", async () => {
  const tl = as("tl");
  const db = await signedInClient(mail("tl"));
  const date = wibDate(-1);
  const opened = await db.rpc("open_daily_report", {
    p_project: projectId,
    p_date: date,
  });
  const rev = await db
    .from("daily_revisions")
    .select("id")
    .eq("report_id", opened.data!)
    .single();
  const fine = { condition: "baik", start: "", end: "" };
  await db.rpc("save_daily_recap", {
    p_revision: rev.data!.id,
    p_expected_version: 0,
    p_recap: {
      condition: "libur",
      condition_reason: "Libur nasional",
      work_start: "",
      work_end: "",
      has_material: false,
      has_issue: false,
      notes: "",
      workforce: {},
      weather: { pagi: fine, siang: fine, sore: fine },
      materials: [],
      issues: [],
    },
  });
  const sent = await db.rpc("submit_daily_report", {
    p_revision: rev.data!.id,
    p_expected_recap: 1,
    p_seen: {},
    p_operation_id: randomUUID(),
  });
  expect(sent.error).toBeNull();
  await tl.setViewportSize(PHONE);
  await tl.goto(`${LIST}/${date}`);
  await tl.getByRole("button", { name: "Setujui" }).click();
  const dialog = tl.getByRole("dialog");
  await dialog.getByRole("button", { name: "Setujui" }).click();
  await expect(
    dialog.getByText("Alasan mengesahkan sendiri wajib diisi."),
  ).toBeVisible();
  await dialog.getByLabel("Alasan mengesahkan sendiri").fill("PIC sedang cuti");
  await tl.screenshot({ path: `${SHOT_DIR}/k1-360.png` });
  await dialog.getByRole("button", { name: "Setujui" }).click();
  await expect(tl.getByRole("status")).toContainText(
    "Pengesah juga pelaksana laporan ini. Alasan: PIC sedang cuti",
  );
  await noOverflow(tl);
});
