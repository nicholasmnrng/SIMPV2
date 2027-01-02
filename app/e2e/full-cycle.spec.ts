import { loadEnvConfig } from "@next/env";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { officeWorkbook } from "../src/features/rab/import/fixtures";
import {
  addMember,
  approveDay,
  cleanup,
  createProject,
  createUser,
  type Db,
  removeProjectFiles,
  runTag,
  sealWeek,
  serviceClient,
  signedInClient,
  TEST_PASSWORD,
  testCalendar,
} from "../src/shared/supabase/test-support";
import { shotDir } from "./shots";

/**
 * T15 • Satu siklus PRD 15: impor Excel → aktivasi → laporan dan hasil ukur →
 * satu addendum → satu penggantian PIC → rekap dan dokumen bulanan → Owner.
 */
loadEnvConfig(process.cwd());
const SHOT_DIR = shotDir("T15");
const tag = runTag();
const mail = (who: string) => `${who}.${tag.toLowerCase()}@uji.simp.local`;
const CODE = `E2E-S-${tag}`;
const BASE = `/akun/proyek/${CODE}`;
const { today, start, shift, requiredDays } = testCalendar();
/** Addendum berlaku Senin minggu 4: tidak membelah minggu. */
const SWITCH = requiredDays(4)[0] ?? "";

// Nilai pekerjaan contoh; harga pasang pipa 38.500,75 per m.
const WORK = 421_946_730.01;
const PRICE = 38_500.75;
const WORK_2 = WORK + 200 * PRICE;
const gross = (v: number) => (v * 1.11).toFixed(2).replace(".", ",");
const percent = (v: number) => `${v.toFixed(2).replace(".", ",")}%`;

const ids: Record<string, string> = {};
const pages: Record<string, Page> = {};
let projectId = "";
let pipe = "";
let db: Db;

test.describe.configure({ mode: "serial" });
test.setTimeout(120_000);

async function session(browser: Browser, who: string): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width: 1366, height: 768 },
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
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `${SHOT_DIR}/siklus-${name}.png`, fullPage: true });
const excel = (buffer: Buffer) => ({
  name: "kontrak-contoh.xlsx",
  mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  buffer,
});

test.beforeAll(async ({ browser }) => {
  const admin = serviceClient();
  for (const [key, name] of [
    ["adm", "Admin Kantor"],
    ["tl", "Rina Team Leader"],
    ["ani", "Ani Inspector"],
    ["budi", "Budi Inspector"],
    ["oka", "Oka Owner"],
  ] as const)
    ids[key] = await createUser(admin, mail(key), name);
  await admin
    .from("profiles")
    .update({ is_admin: true })
    .eq("id", ids.adm ?? "");
  projectId = await createProject(admin, CODE, "Jaringan Pipa Siklus Penuh");
  for (const [who, role, pic] of [
    ["tl", "team_leader", false],
    ["ani", "inspector", true],
    ["budi", "inspector", false],
    ["oka", "owner", false],
  ] as const)
    await addMember(admin, {
      project_id: projectId,
      user_id: ids[who] ?? "",
      role,
      is_pic: pic,
      active_from: start,
    });
  for (const who of ["adm", "tl", "budi", "oka"])
    pages[who] = await session(browser, who);
});

test.afterAll(async () => {
  for (const p of Object.values(pages)) await p.context().close();
  const admin = serviceClient();
  await removeProjectFiles(admin, projectId);
  await cleanup(admin, [projectId], Object.values(ids));
});

test("impor RAB dan jadwal dari satu berkas, isi identitas, lalu aktivasi", async () => {
  const tl = as("tl");
  await tl.goto(`${BASE}/kontrak`);
  for (const [id, value] of Object.entries({
    location: "Kabupaten Contoh",
    fiscalYear: "2027",
    agency: "Dinas Contoh",
    documentNumber: "01/SPK/2027",
    documentDate: start,
    startDate: start,
    // 8 minggu kalender sesuai kolom TS: minggu 1 mulai Rabu.
    endDate: shift(start, 53),
    officialValue: gross(WORK),
    taxRate: "11",
    consultant: "Konsultan Contoh",
    contractor: "PT Kontraktor Contoh",
  }))
    await tl.locator(`#contract-${id}`).fill(value);
  await tl.getByRole("button", { name: "Simpan identitas" }).click();
  await expect(tl.getByRole("status").first()).toContainText(/tersimpan/i);

  const book = officeWorkbook();
  await tl.goto(`${BASE}/rab`);
  await tl.getByRole("button", { name: "Import Excel" }).click();
  const rab = tl.getByRole("dialog", { name: "Import RAB dari Excel" });
  await rab.locator("#rab-excel").setInputFiles(excel(book));
  await rab.getByRole("button", { name: "Periksa berkas" }).click();
  await rab.getByRole("button", { name: "Simpan impor" }).click();
  await expect(rab).toBeHidden();

  await tl.goto(`${BASE}/jadwal`);
  await tl.getByRole("button", { name: "Import TS" }).click();
  const ts = tl.getByRole("dialog", { name: "Import jadwal dari sheet TS" });
  await ts.locator("#ts-excel").setInputFiles(excel(book));
  await ts.getByRole("button", { name: "Periksa berkas" }).click();
  await ts.getByRole("button", { name: "Simpan impor" }).click();
  await expect(ts).toBeHidden();
  await expect(tl.getByTestId("kesiapan")).toHaveText("Siap diaktivasi");

  const adm = as("adm");
  await adm.goto(BASE);
  await adm.getByRole("button", { name: "Aktifkan proyek" }).click();
  await expect(
    adm.getByRole("button", { name: "Arsipkan proyek" }),
  ).toBeVisible();

  const item = await serviceClient()
    .from("item_versions")
    .select("work_item_id")
    .eq("project_id", projectId)
    .eq("description", "Pemasangan pipa HDPE 200 mm")
    .single();
  pipe = item.data?.work_item_id ?? "";
  db = await signedInClient(mail("tl"));
  for (const week of [1, 2, 3]) {
    for (const [i, d] of requiredDays(week).entries())
      await approveDay(db, projectId, d, i ? {} : { [pipe]: "100" });
    await sealWeek(db, projectId, week, [{ id: pipe, daily: "100" }]);
  }
  await tl.goto(`${BASE}/laporan/mingguan`);
  await expect(
    tl.getByRole("region", { name: "Progres proyek" }),
  ).toContainText(percent((300 * PRICE * 100) / WORK));
});

test("addendum 600 → 800 m berlaku mulai minggu 4", async () => {
  const tl = as("tl");
  await tl.goto(`${BASE}/cco`);
  await tl.getByRole("button", { name: "Buat perubahan" }).click();
  await tl.getByRole("radio", { name: /^Addendum/ }).check();
  await tl.getByLabel("Nomor dokumen").fill("01/ADD/2027");
  await tl.getByLabel("Tanggal dokumen").fill(SWITCH);
  await tl.getByLabel("Tanggal berlaku").fill(SWITCH);
  await tl.getByLabel("Alasan perubahan").fill("Perpanjangan jalur pipa");
  await tl.getByRole("button", { name: "Buat draf" }).click();
  await tl.getByLabel("Tambah volume II.A.3").fill("200");
  await tl.getByRole("tab", { name: "Data dokumen" }).click();
  await tl.getByLabel("Nilai kontrak resmi (Rp)").fill(gross(WORK_2));
  await tl.getByLabel("Lampirkan dokumen pengesahan").setInputFiles({
    name: "addendum-01.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4 uji"),
  });
  await expect(tl.getByRole("link", { name: "addendum-01.pdf" })).toBeVisible();
  await tl.getByRole("button", { name: "Simpan draf" }).first().click();
  await expect(
    tl.getByRole("region", { name: "Dokumen perubahan" }),
  ).toContainText("Draf tersimpan");
  await tl.getByRole("button", { name: "Catat pengesahan" }).click();
  await expect(tl.getByText("Pengesahan tercatat")).toBeVisible();
  await tl.getByRole("tab", { name: /^Perbandingan/ }).click();
  await expect(
    tl.getByRole("region", { name: "Pekerjaan yang berubah" }),
  ).toContainText("50,00% → 37,50%");
  await shot(tl, "addendum");
  await tl.getByRole("button", { name: "Aktifkan versi baru" }).click();
  await expect(tl.getByText(/diaktifkan\. Versi lama tersimpan/)).toBeVisible();
});

test("PIC diganti; pengganti membuka laporan hari ini", async () => {
  const tl = as("tl");
  await tl.goto(BASE);
  const pic = tl.getByRole("region", { name: "PIC proyek" });
  await pic
    .getByLabel("Inspector pengganti")
    .selectOption({ label: "Budi Inspector" });
  await pic.getByLabel("Alasan pergantian").fill("Ani pindah tugas");
  await pic.getByRole("button", { name: "Ganti PIC" }).click();
  await expect(pic.getByRole("status")).toContainText("PIC diganti");
  await expect(
    tl.getByRole("region", { name: "Riwayat perubahan" }),
  ).toContainText("PIC berpindah dari Ani Inspector ke Budi Inspector");
  await shot(tl, "ganti-pic");

  const budi = as("budi");
  await budi.goto(`${BASE}/laporan`);
  await budi.getByRole("button", { name: "Laporan Hari Ini" }).click();
  await expect(budi).toHaveURL(new RegExp(`${BASE}/laporan/${today}$`));
  await expect(
    budi.getByRole("button", { name: "Preview Laporan" }),
  ).toBeVisible();
});

test("minggu 4–5 disahkan; bulan 1 terbit dengan angka yang sama", async () => {
  await approveDay(db, projectId, requiredDays(4)[0] ?? "", { [pipe]: "100" });
  for (const d of requiredDays(4).slice(1)) await approveDay(db, projectId, d);
  await sealWeek(db, projectId, 4, [{ id: pipe, daily: "100" }]);
  const days = requiredDays(5);
  await approveDay(db, projectId, days[0] ?? "", { [pipe]: "60" });
  for (const d of days.slice(1, -1)) await approveDay(db, projectId, d);
  await approveDay(db, projectId, days.at(-1) ?? "", { [pipe]: "40" });
  await sealWeek(db, projectId, 5, [
    {
      id: pipe,
      daily: "100",
      allocations: [
        { month: 1, volume: "60" },
        { month: 2, volume: "40" },
      ],
    },
  ]);

  const tl = as("tl");
  await tl.goto(`${BASE}/dokumen?jenis=mingguan`);
  await tl.getByLabel("Nama instansi").fill("Pemerintah Kabupaten Contoh");
  await tl.getByLabel("Kontraktor", { exact: true }).fill("PT Contoh");
  await tl.getByLabel("Kota tanda tangan").fill("Kota Contoh");
  const people = tl.getByRole("group", { name: /^Penanda tangan/ });
  for (let i = 0; i < (await people.count()); i++)
    await people
      .nth(i)
      .getByLabel("Nama", { exact: true })
      .fill(`Pejabat Contoh ${i + 1}`);
  await tl.getByLabel("Terapkan ke semua jenis laporan").check();
  await tl.getByRole("button", { name: "Simpan kop dan pejabat" }).click();
  await expect(tl.getByText(/^Kop dan pejabat tersimpan/)).toBeVisible();

  await tl.goto(`${BASE}/laporan/bulanan/1`);
  // 300 + 100 + 60 = 460 m pada harga dan nilai kontrak addendum.
  const month = percent((460 * PRICE * 100) / WORK_2);
  const summary = tl.getByRole("region", { name: "Ringkasan rekap" });
  await expect(summary).toContainText(month);
  await tl.getByRole("button", { name: "Terbitkan Rekap Bulan 1" }).click();
  await expect(tl.getByText("Terbit", { exact: true })).toBeVisible();
  const panel = tl.getByRole("region", { name: "Dokumen" });
  await panel.getByRole("button", { name: "Terbitkan dokumen" }).click();
  await expect(panel.getByText("Terbit R1")).toBeVisible();
  await shot(tl, "bulan-terbit");

  // Resmi sampai minggu 5: 500 dari 800 m.
  const official = percent((500 * PRICE * 100) / WORK_2);
  for (const who of ["tl", "oka"]) {
    await as(who).goto(`${BASE}/dashboard`);
    await expect(as(who).getByText(official).first()).toBeVisible();
  }
  const oka = as("oka");
  await oka.goto(`${BASE}/laporan/bulanan/1`);
  await expect(
    oka.getByRole("region", { name: "Ringkasan rekap" }),
  ).toContainText(month);
  await expect(oka.getByRole("button", { name: /Terbitkan/ })).toHaveCount(0);
  await shot(oka, "owner-bulan");
});
