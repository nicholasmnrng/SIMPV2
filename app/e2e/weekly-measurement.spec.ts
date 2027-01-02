import { randomUUID } from "node:crypto";
import { loadEnvConfig } from "@next/env";
import { type Browser, expect, type Page, test } from "@playwright/test";
import {
  addMember,
  approveDay,
  cleanup,
  createProject,
  createUser,
  type Db,
  prepareActivation,
  removeProjectFiles,
  runTag,
  SELF_REASON,
  serviceClient,
  signedInClient,
  TEST_PASSWORD,
  wibDate,
} from "../src/shared/supabase/test-support";
import { shotDir } from "./shots";

/** T08: hasil ukur mingguan, alokasi bulan dan koreksi (U06, U07, MG-01–MG-04). */
loadEnvConfig(process.cwd());
const SHOT_DIR = shotDir("T08");
const POLICY_DIR = shotDir("T15");
const tag = runTag();
const mail = (who: string) => `${who}.${tag.toLowerCase()}@uji.simp.local`;
const CODE = `E2E-U-${tag}`;
const NAME =
  "Pembangunan Jaringan Pipa Distribusi Utama Perumahan Sejahtera Tahap II";
const WEEKS = `/akun/proyek/${CODE}/laporan/mingguan`;
const PHONE = { width: 360, height: 800 };
const LAPTOP = { width: 1366, height: 768 };

const addDays = (iso: string, n: number) =>
  new Date(Date.parse(iso) + n * 86_400_000).toISOString().slice(0, 10);
const today = wibDate();
const monday = addDays(today, -((new Date(today).getUTCDay() + 6) % 7));
/** Minggu 1 mulai Rabu; batas bulan kontrak 1/2 di tengah minggu 5. */
const START = addDays(monday, -33);
const requiredDays = (n: number) => {
  const first = addDays(monday, -35 + 7 * (n - 1));
  return Array.from({ length: 6 }, (_, i) => addDays(first, i)).filter(
    (d) => d >= START,
  );
};

const ids: Record<string, string> = {};
const pages: Record<string, Page> = {};
let projectId = "";
let pipe = "";
let dig = "";
let db: Db;

test.describe.configure({ mode: "serial" });
test.setTimeout(60_000);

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
const noOverflow = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
const measured = (page: Page, name: string) =>
  page.getByRole("textbox", { name: new RegExp(`^Hasil Ukur .*${name}`) });
const actions = (page: Page) =>
  page.getByRole("region", { name: "Aksi hasil ukur" });
const weekRow = (page: Page, n: number) =>
  page
    .getByRole("list", { name: "Laporan mingguan" })
    .getByRole("listitem")
    .filter({ hasText: `Minggu ${n} •` });

/** Minggu nihil atau sesuai harian, disahkan lewat fungsi yang sama. */
async function sealWeek(week: number, daily: string | null) {
  const { data, error } = await db
    .rpc("save_measurement", {
      p_project: projectId,
      p_week: week,
      p_expected_version: 0,
      p_revision_reason: "",
      p_items: daily
        ? [
            {
              work_item_id: pipe,
              daily,
              measured: daily,
              reason: "",
              allocations: [],
            },
          ]
        : [],
    })
    .single();
  if (error) throw new Error(error.message);
  const done = await db.rpc("approve_measurement", {
    p_approval: data.approval_id,
    p_expected_version: data.draft_version,
    p_operation_id: randomUUID(),
    p_self_reason: SELF_REASON,
  });
  if (done.error) throw new Error(done.error.message);
}

test.beforeAll(async ({ browser }) => {
  const admin = serviceClient();
  for (const [key, name] of [
    ["adm", "Admin Ukur"],
    ["tl", "Rina Team Leader"],
    ["ani", "Ani Inspector"],
  ] as const)
    ids[key] = await createUser(admin, mail(key), name);
  await admin.from("profiles").update({ is_admin: true }).eq("id", ids.adm!);
  projectId = await createProject(admin, CODE, NAME);
  for (const [who, role, pic] of [
    ["tl", "team_leader", false],
    ["ani", "inspector", true],
  ] as const)
    await addMember(admin, {
      project_id: projectId,
      user_id: ids[who] ?? "",
      role,
      is_pic: pic,
      active_from: START,
    });
  const version = await admin
    .from("contract_versions")
    .update({ start_date: START, end_date: addDays(START, 119) })
    .eq("project_id", projectId)
    .select("id")
    .single();
  const works = await admin
    .from("work_items")
    .insert([1, 2, 3].map(() => ({ project_id: projectId })))
    .select("id");
  const [a, b, c] = (works.data ?? []).map((w) => w.id);
  dig = a ?? "";
  pipe = b ?? "";
  const items = [
    [a, "Galian tanah biasa sampai kedalaman 2 m", "m³", 500, 100_000],
    [b, "Pemasangan pipa HDPE PN 10 diameter 160 mm", "m", 1000, 50_000],
    [c, "Uji tekan jaringan", "m", 1000, 0],
  ] as const;
  await admin.from("item_versions").insert(
    items.map(([id, description, unit, volume, unit_price], position) => ({
      contract_version_id: version.data!.id,
      work_item_id: id!,
      project_id: projectId,
      kind: "item" as const,
      position,
      code: String(position + 1),
      description,
      unit,
      volume,
      unit_price,
    })),
  );
  await prepareActivation(admin, projectId);
  const { error } = await (
    await signedInClient(mail("adm"))
  ).rpc("set_project_status", {
    p_project: projectId,
    p_status: "aktif",
    p_reason: "",
    p_operation_id: randomUUID(),
  });
  if (error) throw new Error(error.message);
  db = await signedInClient(mail("tl"));
  const [first, ...rest] = requiredDays(1);
  await approveDay(db, projectId, first!, { [dig]: "250", [pipe]: "400" });
  for (const d of rest.slice(0, -1)) await approveDay(db, projectId, d);
  [pages.tl, pages.ani] = await Promise.all([
    session(browser, "tl", LAPTOP),
    session(browser, "ani", PHONE),
  ]);
});

test.afterAll(async () => {
  for (const p of Object.values(pages)) await p.context().close();
  const admin = serviceClient();
  await removeProjectFiles(admin, projectId);
  await cleanup(admin, [projectId], Object.values(ids));
});

test("MG-01/MG-03: hari yang belum lengkap terlihat dan menahan pengesahan", async () => {
  const tl = as("tl");
  await tl.goto(`/akun/proyek/${CODE}/laporan`);
  await tl.getByRole("link", { name: "Mingguan" }).click();
  await expect(tl.getByText("Belum ada progres resmi")).toBeVisible();
  await tl.getByRole("link", { name: "Periksa Minggu 1" }).click();
  await expect(tl.getByText("3 dari 4 hari wajib disetujui")).toBeVisible();
  const days = tl.getByRole("region", { name: /^Laporan harian/ });
  await expect(days.getByText("Belum dibuat")).toHaveCount(1);
  await expect(days.getByText("Opsional")).toHaveCount(1);
  await expect(measured(tl, "Pemasangan pipa")).toHaveValue("400");
  await tl.getByRole("button", { name: "Sahkan Minggu" }).click();
  await expect(actions(tl).getByRole("alert")).toContainText(
    "Masih ada laporan harian yang belum disetujui.",
  );
  await noOverflow(tl);
  await tl.screenshot({ path: `${SHOT_DIR}/belum-lengkap-1366.png` });
  await approveDay(db, projectId, requiredDays(1).at(-1)!);
});

test("U06: isi dengan keyboard, alasan selisih wajib, draf bertahan, lalu disahkan", async () => {
  const tl = as("tl");
  await tl.goto(`${WEEKS}/1`);
  await measured(tl, "Galian tanah").focus();
  await tl.keyboard.press("Enter");
  await expect(measured(tl, "Pemasangan pipa")).toBeFocused();
  await tl.keyboard.type("abc");
  await tl.getByRole("button", { name: "Simpan Draf" }).click();
  await expect(actions(tl).getByRole("alert")).toContainText(
    "isian bukan angka yang sah",
  );
  await expect(measured(tl, "Pemasangan pipa")).toBeFocused();
  await tl.keyboard.press("Control+a");
  await tl.keyboard.type("1001");
  await expect(tl.getByText(/Volume melebihi sisa 1\.000 m/)).toBeVisible();
  await tl.keyboard.press("Control+a");
  await tl.keyboard.type("390");
  await tl.getByRole("button", { name: "Sahkan Minggu" }).click();
  await expect(tl.getByText("Tulis alasan selisih.")).toBeVisible();
  const reason = tl.getByRole("textbox", { name: /^Alasan selisih/ });
  await expect(reason).toBeFocused();
  await reason.fill("Ukur bersama kontraktor");

  // Koneksi putus: isian tetap di layar.
  await tl.context().setOffline(true);
  await tl.getByRole("button", { name: "Simpan Draf" }).click();
  await expect(actions(tl).getByRole("alert")).toContainText("Belum tersimpan");
  await tl.context().setOffline(false);
  await expect(measured(tl, "Pemasangan pipa")).toHaveValue("390");
  await tl.getByRole("button", { name: "Simpan Draf" }).click();
  await expect(actions(tl)).toContainText("Draf tersimpan");
  await tl.reload();
  await expect(measured(tl, "Pemasangan pipa")).toHaveValue("390");
  await tl.screenshot({ path: `${SHOT_DIR}/hasil-ukur-1366.png` });

  // K3 dan K1: selisih berbukti, lalu alasan karena pengisi = pengesah.
  await tl.getByRole("button", { name: "Sahkan Minggu" }).click();
  await expect(actions(tl).getByRole("alert")).toContainText(
    "Lampirkan bukti ukur",
  );
  await tl.getByLabel("Lampirkan berkas").setInputFiles({
    name: "ukur-bersama.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4 uji"),
  });
  await expect(
    tl.getByRole("link", { name: "ukur-bersama.pdf" }),
  ).toBeVisible();
  // Tetap tertulis wajib setelah satu berkas terlampir.
  await expect(tl.getByText("(wajib karena ada selisih)")).toBeVisible();
  await tl.getByRole("button", { name: "Sahkan Minggu" }).click();
  await expect(
    tl.getByText("Alasan mengesahkan sendiri wajib diisi."),
  ).toBeVisible();
  await tl.screenshot({
    path: `${POLICY_DIR}/mingguan-alasan-sendiri-1366.png`,
    fullPage: true,
  });
  await tl.getByLabel("Alasan mengesahkan sendiri").fill(SELF_REASON);
  await tl.getByRole("button", { name: "Sahkan Minggu" }).click();
  await expect(tl.getByRole("status")).toContainText(
    "Disahkan Rina Team Leader",
  );
  await expect(tl.getByRole("status")).toContainText(SELF_REASON);
  await expect(actions(tl)).toHaveCount(0);
  const pipa = tl.getByRole("row", { name: /Pemasangan pipa/ });
  await expect(pipa).toContainText("400");
  await expect(pipa).toContainText("390");
  await expect(pipa).toContainText("Ukur bersama kontraktor");
  await expect(pipa).toContainText("39,00%");

  // 30 m setelah tutup minggu hanya menambah progres sementara.
  await approveDay(db, projectId, requiredDays(2)[0]!, { [pipe]: "30" });
  await tl.goto(WEEKS);
  const progress = tl.getByRole("region", { name: "Progres proyek" });
  await expect(progress).toContainText("44,50%");
  await expect(progress).toContainText("46,00%");
  await tl.screenshot({ path: `${SHOT_DIR}/daftar-1366.png` });
});

test("Time Schedule memakai realisasi resmi yang sama", async () => {
  const tl = as("tl");
  await tl.goto(`/akun/proyek/${CODE}/jadwal`);
  await expect(tl.getByText("44,50").first()).toBeVisible();
  await expect(
    tl.getByText("belum ada hasil ukur mingguan yang disahkan"),
  ).toHaveCount(0);
});

test("U07: pembagian dua bulan harus tepat; bukti ukur dilampirkan dari HP", async () => {
  for (const n of [2, 3, 4]) {
    for (const d of requiredDays(n).slice(n === 2 ? 1 : 0))
      await approveDay(db, projectId, d);
    await sealWeek(n, n === 2 ? "30" : null);
  }
  const days = requiredDays(5);
  await approveDay(db, projectId, days[0]!, { [pipe]: "250" });
  for (const d of days.slice(1, -1)) await approveDay(db, projectId, d);
  await approveDay(db, projectId, days.at(-1)!, { [pipe]: "140" });

  const tl = as("tl");
  await tl.setViewportSize(PHONE);
  await tl.goto(`${WEEKS}/5`);
  const month = (n: number) =>
    tl.getByRole("textbox", { name: new RegExp(`^Bulan ${n} .*Pemasangan`) });
  await expect(tl.getByText("melintasi dua bulan kontrak")).toBeVisible();
  // Tidak dibagi otomatis.
  await expect(month(1)).toHaveValue("");
  await expect(tl.getByText(/^Harian 250$/)).toBeVisible();
  await tl.getByRole("button", { name: "Sahkan Minggu" }).click();
  await expect(month(1)).toBeFocused();
  await month(1).fill("250");
  await month(2).fill("150");
  await expect(
    tl.getByText("Jumlah pembagian 400 m, harus tepat 390 m."),
  ).toBeVisible();
  await noOverflow(tl);
  await tl.screenshot({ path: `${SHOT_DIR}/alokasi-salah-360.png` });
  await month(2).fill("140");
  await tl.getByLabel("Lampirkan berkas").setInputFiles({
    name: "berita-acara-ukur.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4 uji"),
  });
  await expect(
    tl.getByRole("link", { name: "berita-acara-ukur.pdf" }),
  ).toBeVisible();
  for (const width of [390, 768, 1366]) {
    await tl.setViewportSize({ width, height: width < 700 ? 844 : 768 });
    await noOverflow(tl);
    await tl.screenshot({
      path: `${SHOT_DIR}/alokasi-${width}.png`,
      fullPage: true,
    });
  }
  await tl.getByLabel("Alasan mengesahkan sendiri").fill(SELF_REASON);
  await tl.getByRole("button", { name: "Sahkan Minggu" }).click();
  await expect(tl.getByRole("status")).toContainText("Disahkan");
  await expect(
    tl.getByRole("link", { name: "berita-acara-ukur.pdf" }),
  ).toBeVisible();
});

test("MG-04: koreksi harian menandai minggu, versi aktif bertahan sampai koreksi disahkan", async () => {
  const tl = as("tl");
  await approveDay(db, projectId, requiredDays(1)[0]!, { [pipe]: "395" });
  await tl.goto(WEEKS);
  await expect(weekRow(tl, 1)).toContainText("Perlu Ditinjau");
  await expect(weekRow(tl, 5)).toContainText("Disahkan");
  await weekRow(tl, 1).getByRole("link").click();
  await expect(
    tl.getByText(/Volume kumulatif Minggu 2, 3, 4, 5/),
  ).toBeVisible();
  await tl.getByRole("button", { name: "Koreksi hasil ukur" }).click();
  await expect(measured(tl, "Pemasangan pipa")).toHaveValue("395");
  await expect(tl.getByText("Versi aktif 390")).toBeVisible();
  await tl.getByRole("button", { name: "Sahkan Minggu" }).click();
  await expect(tl.getByText("Alasan koreksi wajib diisi.")).toBeVisible();
  await tl.getByLabel("Alasan koreksi").fill("Laporan harian dikoreksi");
  await tl.screenshot({ path: `${SHOT_DIR}/koreksi-1366.png`, fullPage: true });
  await tl.getByRole("button", { name: "Simpan Draf" }).click();
  await expect(actions(tl)).toContainText("Draf tersimpan");
  await tl.goto(WEEKS);
  await expect(weekRow(tl, 1)).toContainText("Koreksi belum disahkan");
  await weekRow(tl, 1).getByRole("link").click();
  await tl.getByLabel("Alasan mengesahkan sendiri").fill(SELF_REASON);
  await tl.getByRole("button", { name: "Sahkan Minggu" }).click();
  await expect(tl.getByRole("status")).toContainText("Disahkan");
  await tl.getByRole("link", { name: "Versi 1", exact: true }).click();
  await expect(tl.getByText("Versi 1 • Sudah diganti")).toBeVisible();
  await expect(tl.getByRole("row", { name: /Pemasangan pipa/ })).toContainText(
    "390",
  );
  await expect(
    tl.getByRole("button", { name: "Koreksi hasil ukur" }),
  ).toHaveCount(0);
  await tl.goto(WEEKS);
  await expect(weekRow(tl, 1)).toContainText("versi 2");
  await expect(weekRow(tl, 5)).toContainText("Minggu 1 disahkan ulang");
  await tl.screenshot({ path: `${SHOT_DIR}/perlu-ditinjau-1366.png` });
});

test("Inspector membaca tanpa tombol; hari Minggu bukan tugas PIC", async () => {
  const ani = as("ani");
  await ani.goto(`${WEEKS}/1`);
  await expect(ani.getByRole("status")).toContainText("Disahkan");
  await expect(ani.getByRole("textbox")).toHaveCount(0);
  for (const name of ["Sahkan Minggu", "Koreksi hasil ukur"])
    await expect(ani.getByRole("button", { name })).toHaveCount(0);
  await noOverflow(ani);
  await ani.screenshot({ path: `${SHOT_DIR}/baca-360.png`, fullPage: true });
  await ani.goto(WEEKS);
  await expect(ani.getByRole("link", { name: /^Periksa/ })).toHaveCount(0);
  await noOverflow(ani);
  await ani.goto(`/akun/proyek/${CODE}/laporan`);
  await expect(ani.getByText(/Belum diisi • Minggu,/)).toHaveCount(0);
  await ani.goto(`${WEEKS}/99`);
  await expect(ani.getByText("tidak ditemukan")).toBeVisible();
});
