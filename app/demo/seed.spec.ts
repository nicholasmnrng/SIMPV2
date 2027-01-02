import { createHash } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { loadEnvConfig } from "@next/env";
import {
  type Browser,
  expect,
  type Locator,
  type Page,
  test,
} from "@playwright/test";
import { serviceClient } from "../src/shared/supabase/test-support";
import { pageReady } from "../e2e/shots";
import { readXlsx } from "../src/shared/xlsx/read-xlsx";
import {
  CODE,
  DAYS,
  IDENTITY,
  ITEMS,
  KOP,
  NAME,
  PEOPLE,
  SHOWCASE,
  SIGNERS,
  START,
  WEEK2_MEASURED,
  WEEKS,
  WHO,
  type Who,
} from "./data";
import {
  accounts,
  assertLocal,
  clientFor,
  dayState,
  ensureAdmin,
  evidencePdf,
  logo,
  must,
  passwords,
  photoFor,
  project,
  projectId,
  reportDay,
  RERUN,
} from "./support";

/**
 * Data demonstrasi SIM-PIPA-01. Setiap langkah memeriksa database lebih dahulu,
 * jadi seed yang diulang hanya melanjutkan bagian yang belum ada. Screenshot
 * ditulis bila berkasnya belum ada (DEMO_FOTO_ULANG=1 menulis ulang). Dengan
 * DEMO_ULANG=1 semua peran memakai 1366 × 768 dan calon gambar (posisi kerja dan
 * tiap layar halaman) masuk test-results/demo-ulang untuk dipilih.
 */
loadEnvConfig(process.cwd());
const SHOTS = RERUN ? "test-results/demo-ulang" : "../docs/review/DEMO";
const EXCEL = "../references/SIMP-Demo-500m.xlsx";
const BASE = `/akun/proyek/${CODE}`;
const DAY = `${BASE}/laporan/${SHOWCASE}`;
const OCTOBER = `${BASE}/laporan?bulan=2026-10`;
const WEEKLY = `${BASE}/laporan/mingguan`;
const R2_REASON =
  "Perbaikan tata letak: blok kanan kop tidak lagi terpotong tepi halaman.";
const DESKTOP = 1366;
const PHONE = RERUN ? DESKTOP : 390;

test.describe.configure({ mode: "serial" });

const pages = new Map<string, Page>();
async function as(browser: Browser, who: Who, width = DESKTOP): Promise<Page> {
  const key = `${who}-${width}`;
  const open = pages.get(key);
  if (open) return open;
  const page = await newPage(browser, width);
  await page.goto("/masuk");
  await page.getByLabel("Email").fill(PEOPLE[who].email);
  await page.getByLabel("Kata sandi").fill(passwords()[who]);
  await page.getByRole("button", { name: "Masuk" }).click();
  await expect(page).toHaveURL(/\/akun$/);
  pages.set(key, page);
  return page;
}
async function newPage(browser: Browser, width: number): Promise<Page> {
  const phone = width < 700;
  const context = await browser.newContext({
    viewport: { width, height: phone ? 844 : 768 },
    hasTouch: phone,
    isMobile: phone,
    deviceScaleFactor: phone ? 2 : 1,
    locale: "id-ID",
    timezoneId: "Asia/Jakarta",
  });
  return context.newPage();
}

/** Email dan data di luar demonstrasi selalu ditutup. */
async function shot(page: Page, name: string, fullPage = true) {
  const width = page.viewportSize()?.width ?? 0;
  const path = `${SHOTS}/${name}-${width}.png`;
  if (existsSync(path) && !process.env.DEMO_FOTO_ULANG) return;
  await pageReady(page);
  if (RERUN) return screens(page, name);
  await page.evaluate(() => {
    for (const i of document.querySelectorAll("input"))
      if (/email|password/.test(i.type))
        i.toggleAttribute("data-tutup", i.value !== "");
  });
  // Bilah aksi yang menempel di bawah kembali ke tempatnya di akhir halaman.
  if (fullPage)
    await page.evaluate(() =>
      window.scrollTo(0, document.documentElement.scrollHeight),
    );
  await page.waitForTimeout(400);
  const names = WHO.map((w) => PEOPLE[w].name).join("|");
  await page.screenshot({
    path,
    fullPage,
    animations: "disabled",
    maskColor: "#d5dbe1",
    mask: [
      page.getByText(/\S+@\S+\.\S+/),
      page.locator("[data-tutup]"),
      page.locator(`[data-project]:not([data-project="${CODE}"])`),
      page
        .getByRole("region", { name: /^Daftar akun/ })
        .getByRole("listitem")
        .filter({ hasNotText: new RegExp(names) }),
    ],
  });
}

/** Posisi kerja saat ini, lalu tiap layar halaman; posisi gulir dikembalikan. */
async function screens(page: Page, name: string) {
  const { y, height } = await page.evaluate(() => ({
    y: window.scrollY,
    height: document.documentElement.scrollHeight,
  }));
  const take = (suffix: string) =>
    page.screenshot({
      path: `${SHOTS}/${name}${suffix}-${DESKTOP}.png`,
      animations: "disabled",
      maskColor: "#d5dbe1",
      mask: [page.getByText(/\S+@\S+\.\S+/)],
    });
  await take("");
  for (let i = 0; i < 5 && (i === 0 || i * 640 < height - 128); i++) {
    await page.evaluate((top) => window.scrollTo(0, top), i * 640);
    await page.waitForTimeout(150);
    await take(`-layar${i + 1}`);
  }
  await page.evaluate((top) => window.scrollTo(0, top), y);
}

const alertText = (page: Page) => page.getByRole("status");
const dok = (page: Page) =>
  page.getByRole("region", { name: "Dokumen", exact: true });
/** Bilah aksi disembunyikan selama keyboard HP terbuka, jadi fokus dilepas dahulu. */
async function saved(page: Page) {
  await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
  await expect(
    page.getByRole("region", { name: "Aksi laporan" }),
  ).toContainText(/Tersimpan pukul/);
}
async function toggleOpen(page: Page, name: RegExp, inside: Locator) {
  const heading = page.getByRole("button", { name });
  await expect(heading).toBeVisible();
  if (!(await inside.isVisible())) await heading.click();
  await expect(inside).toBeVisible();
}

test.beforeAll(() => {
  assertLocal();
  mkdirSync(SHOTS, { recursive: true });
  passwords();
});
test.afterAll(async () => {
  for (const p of pages.values()) await p.context().close();
});

test("masuk dan akun", async ({ browser }) => {
  for (const width of new Set([DESKTOP, PHONE])) {
    const page = await newPage(browser, width);
    await page.goto("/masuk");
    await expect(page.getByRole("button", { name: "Masuk" })).toBeEnabled();
    await shot(page, width === DESKTOP ? "01-login" : "02-login", false);
    await page.context().close();
  }
  await ensureAdmin();
  const missing = WHO.filter((w) => w !== "admin");
  for (const who of missing) {
    if ((await accounts())[who]) continue;
    const page = await as(browser, "admin");
    await page.goto("/akun/pengguna");
    const form = page.getByRole("region", { name: "Akun baru" });
    await form.getByLabel("Nama lengkap").fill(PEOPLE[who].name);
    await form.getByLabel("Email").fill(PEOPLE[who].email);
    await form.getByLabel("Kata sandi awal").fill(passwords()[who]);
    await form.getByRole("button", { name: "Buat akun" }).click();
    await expect(alertText(page)).toHaveText(
      `Akun ${PEOPLE[who].name} dibuat.`,
    );
  }
  const admin = await as(browser, "admin");
  await admin.goto("/akun/pengguna");
  await shot(admin, "03-admin-kelola-pengguna");
});

test("proyek dan tim", async ({ browser }) => {
  if (!(await project())) {
    const page = await as(browser, "admin");
    await page.goto("/akun/proyek/baru");
    await page.getByLabel("Kode proyek").fill(CODE);
    await page.getByLabel("Nama proyek").fill(NAME);
    await shot(page, "04-admin-tambah-proyek");
    await page.getByRole("button", { name: "Buat proyek" }).click();
    await expect(page).toHaveURL(new RegExp(`${BASE}$`));
  }
  const id = await projectId();
  const ids = await accounts();
  const members = must(
    "anggota",
    await serviceClient()
      .from("project_members")
      .select("user_id")
      .eq("project_id", id),
  );
  const has = (who: Who) => members.some((m) => m.user_id === ids[who]);
  // Formulir PIC selalu mulai hari ini; pada proyek draf Administrator boleh
  // menetapkan PIC sejak hari pertama kontrak (RLS dan pemicu tetap memeriksa).
  if (!has("pic"))
    must(
      "PIC",
      await (
        await clientFor("admin")
      )
        .from("project_members")
        .insert({
          project_id: id,
          user_id: ids.pic ?? "",
          role: "inspector",
          is_pic: true,
          active_from: START,
        })
        .select("id"),
    );
  for (const [who, role] of [
    ["tl", "team_leader"],
    ["ins", "inspector"],
    ["eng", "engineer"],
    ["owner", "owner"],
  ] as const) {
    if (has(who)) continue;
    const page = await as(browser, "admin");
    await page.goto(BASE);
    const add = page.getByRole("region", { name: "Tambah anggota" });
    await add.getByLabel("Orang").selectOption({ label: PEOPLE[who].name });
    await add.getByLabel("Peran").selectOption(role);
    await add.getByLabel("Mulai").fill(START);
    await add.getByRole("button", { name: "Tambah anggota" }).click();
    await expect(add.getByRole("status")).toHaveText(
      "Anggota ditambahkan ke tim.",
    );
  }
  if ((await project())?.status === "draf") {
    const page = await as(browser, "admin");
    await page.goto(BASE);
    await expect(page.locator("[data-member]")).toHaveCount(5);
    await shot(page, "05-admin-tim-dan-pic");
  }
});

test("kontrak, RAB, jadwal dan kop", async ({ browser }) => {
  if ((await project())?.status !== "draf") return;
  const id = await projectId();
  const db = serviceClient();
  const page = await as(browser, "tl");
  const version = must(
    "kontrak",
    await db
      .from("contract_versions")
      .select("document_number")
      .eq("project_id", id)
      .single(),
  );
  if (!version.document_number) {
    await page.goto(`${BASE}/kontrak`);
    for (const [label, value] of Object.entries(IDENTITY))
      await page.getByLabel(label, { exact: true }).fill(value);
    await shot(page, "06-tl-identitas-kontrak");
    await page.getByRole("button", { name: "Simpan identitas" }).click();
    await expect(alertText(page).first()).toContainText(/tersimpan/i);
  }
  const count = async (table: "item_versions" | "plan_targets") =>
    (
      await db
        .from(table)
        .select("work_item_id", { count: "exact", head: true })
        .eq("project_id", id)
    ).count ?? 0;
  if (!(await count("item_versions"))) {
    await page.goto(`${BASE}/rab`);
    await page.getByRole("button", { name: "Import Excel" }).click();
    const dialog = page.getByRole("dialog", { name: "Import RAB dari Excel" });
    await dialog.locator("#rab-excel").setInputFiles(EXCEL);
    await dialog.getByRole("button", { name: "Periksa berkas" }).click();
    await expect(dialog.getByRole("status")).toContainText(
      "Siap diimpor tanpa kesalahan",
    );
    await expect(dialog.getByRole("status")).toContainText("8 pekerjaan");
    await shot(page, "07-tl-impor-rab", false);
    await dialog.getByRole("button", { name: "Simpan impor" }).click();
    await expect(dialog).toBeHidden();
    await shot(page, "08-tl-rab-tersimpan");
  }
  if (!(await count("plan_targets"))) {
    await page.goto(`${BASE}/jadwal`);
    await page.getByRole("button", { name: "Import TS" }).click();
    const dialog = page.getByRole("dialog", {
      name: "Import jadwal dari sheet TS",
    });
    await dialog.locator("#ts-excel").setInputFiles(EXCEL);
    await dialog.getByRole("button", { name: "Periksa berkas" }).click();
    await expect(dialog.getByRole("status")).toContainText(
      "Siap diimpor tanpa kesalahan",
    );
    await shot(page, "09-tl-impor-jadwal", false);
    await dialog.getByRole("button", { name: "Simpan impor" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId("kesiapan")).toHaveText("Siap diaktivasi");
    await shot(page, "10-tl-jadwal-siap-aktivasi");
  }
  const kop = must(
    "kop",
    await db.from("document_settings").select("kind").eq("project_id", id),
  );
  if (kop.length < 4) {
    await page.goto(`${BASE}/dokumen?jenis=mingguan`);
    for (const [label, value] of Object.entries(KOP))
      await page.getByLabel(label, { exact: true }).fill(value);
    for (const [label, text, color] of [
      ["Logo instansi", "DPU", "#1f5f8b"],
      ["Logo kontraktor", "PTK", "#8a4b1f"],
    ] as const)
      await page.getByLabel(label, { exact: true }).setInputFiles({
        name: `${text}.png`,
        mimeType: "image/png",
        buffer: await logo(text, color),
      });
    const people = page.getByRole("group", { name: /^Penanda tangan/ });
    await expect(people).toHaveCount(SIGNERS.length);
    for (const [i, name] of SIGNERS.entries())
      await people.nth(i).getByLabel("Nama", { exact: true }).fill(name);
    await page.getByLabel("Terapkan ke semua jenis laporan").check();
    await page.getByRole("button", { name: "Simpan kop dan pejabat" }).click();
    await expect(
      page.getByText("Kop dan pejabat tersimpan untuk semua jenis laporan."),
    ).toBeVisible();
    await shot(page, "11-tl-kop-dan-pejabat");
  }
});

test("aktivasi", async ({ browser }) => {
  if ((await project())?.status === "draf") {
    const page = await as(browser, "admin");
    await page.goto(BASE);
    const status = page.getByRole("region", { name: "Status proyek" });
    await status.scrollIntoViewIfNeeded();
    await shot(page, "12-admin-sebelum-aktivasi", false);
    await status.getByRole("button", { name: /Aktifkan/ }).click();
    await expect(
      page.getByRole("region", { name: "Riwayat perubahan" }),
    ).toContainText("Draf → Aktif");
    await shot(page, "13-admin-proyek-aktif");
  }
  if (await dayState("2026-10-01")) return;
  const tl = await as(browser, "tl");
  await tl.goto(`${BASE}/dashboard`);
  await expect(
    tl.getByText("Belum ada", { exact: true }).first(),
  ).toBeVisible();
  await shot(tl, "14-tl-dashboard-awal");
  const pic = await as(browser, "pic", PHONE);
  await pic.goto(OCTOBER);
  await shot(pic, "15-pic-laporan-belum-diisi");
});

const first = DAYS[0]!;
test("laporan 1 Oktober", () => reportDay(first));

test("laporan 2 Oktober: dua Inspector mengisi", async ({ browser }) => {
  const s = await dayState(SHOWCASE);
  if (s?.latest && s.latest.status !== "draf") return;
  // Percobaan yang terputus diulang dari draf kosong.
  for (const c of s?.latest?.daily_contributions ?? [])
    await (
      await clientFor("pic")
    ).rpc("delete_contribution", {
      p_revision: s?.latest?.id ?? "",
      p_id: c.id,
      p_expected_version: c.version,
    });
  const pic = await as(browser, "pic", PHONE);
  const ins = await as(browser, "ins", PHONE);
  await pic.goto(DAY);
  if (!s) {
    await shot(pic, "16-pic-buat-laporan", false);
    await pic.getByRole("button", { name: "Buat laporan" }).click();
  }
  const fill = async (
    page: Page,
    item: "galian" | "ukur",
    volume: string,
    location: string,
    text: string,
  ) => {
    await toggleOpen(
      page,
      /^3\. Pekerjaan dan volume/,
      page.getByRole("button", { name: "Tambah pekerjaan" }),
    );
    await page.getByRole("button", { name: "Tambah pekerjaan" }).click();
    await page
      .getByRole("combobox", { name: "Cari pekerjaan" })
      .fill(ITEMS[item].label.toLowerCase());
    await page
      .getByRole("option", { name: new RegExp(ITEMS[item].label) })
      .click();
    await page.getByLabel("Volume hari ini").last().fill(volume);
    await page.getByLabel("Lokasi / STA").last().fill(location);
    await page
      .getByRole("textbox", { name: /wajib bila tanpa volume/ })
      .last()
      .fill(text);
    await page
      .getByLabel(/Pilih foto .* dari galeri/)
      .last()
      .setInputFiles({
        name: `${item}-${SHOWCASE}.jpg`,
        mimeType: "image/jpeg",
        buffer: await photoFor(item, SHOWCASE, location),
      });
    await expect(
      page.getByRole("button", {
        name: `Lihat foto ${item}-${SHOWCASE}.jpg`,
        exact: true,
      }),
    ).toBeVisible();
    await saved(page);
  };
  const active = pic.locator('label[for="kondisi-ada-kegiatan"]');
  await toggleOpen(pic, /^2\. Kondisi kegiatan/, active);
  await active.click();
  await fill(
    pic,
    "galian",
    "8",
    "STA 0+000 – 0+025",
    "Galian parit pipa lebar 0,40 m kedalaman 0,50 m.",
  );
  await shot(pic, "17-pic-isi-pekerjaan-dan-foto");
  await ins.goto(DAY);
  await expect(ins.getByText(`Dicatat oleh ${PEOPLE.pic.name}`)).toBeVisible();
  await fill(
    ins,
    "ukur",
    "250",
    "STA 0+250 – 0+500",
    "Pengukuran dan pematokan as jalur pipa sampai titik akhir.",
  );
  await shot(ins, "18-inspector-kontribusi");

  await pic.reload();
  for (const [id, n] of [
    ["surveyor", 2],
    ["operator", 1],
    ["pelaksana", 1],
    ["mandor", 1],
    ["pekerja", 6],
  ] as const)
    await pic.locator(`#tk-${id}`).fill(String(n));
  await pic.locator("#jam-mulai").fill("08:00");
  await pic.locator("#jam-selesai").fill("16:30");
  for (const p of ["pagi", "siang", "sore"])
    await pic.locator(`label[for="cuaca-${p}-baik"]`).click();
  await pic
    .locator('label[for="material-ada"], label[for="material-ya"]')
    .click();
  await pic.getByLabel("Nama material / alat").fill("Stamper kuda");
  await pic.getByLabel("Jumlah", { exact: true }).fill("1");
  await pic.getByLabel("Satuan", { exact: true }).fill("unit");
  await pic.getByText("Diterima", { exact: true }).click();
  await pic
    .locator('label[for="masalah-ada"], label[for="masalah-ya"]')
    .click();
  await pic
    .getByLabel("Masalah", { exact: true })
    .fill("Kabel utilitas melintas di jalur galian.");
  await pic.getByLabel("Lokasi", { exact: true }).fill("STA 0+020");
  await pic
    .getByLabel(/^Dampak ke progres/)
    .fill("Galian diperlambat sekitar dua jam.");
  await pic
    .getByLabel(/^Tindak lanjut/)
    .fill("Galian manual di sekitar kabel, jalur pipa digeser 20 cm.");
  await pic.getByText("Selesai", { exact: true }).click();
  await saved(pic);
  await shot(pic, "19-pic-tenaga-cuaca-material-kendala");
  await pic.getByRole("button", { name: "Preview Laporan" }).click();
  await shot(pic, "20-pic-pratinjau");
  await pic.getByRole("button", { name: "Kirim laporan" }).click();
  await expect(alertText(pic)).toContainText("Menunggu persetujuan");
  await shot(pic, "21-pic-laporan-terkirim", false);
});

test("laporan 2 Oktober: catatan Engineer dan permintaan revisi", async ({
  browser,
}) => {
  let s = await dayState(SHOWCASE);
  if ((s?.revisions.length ?? 0) > 1) return;
  if (!s?.notes) {
    const eng = await as(browser, "eng");
    await eng.goto(`${BASE}/dashboard`);
    await expect(
      eng.getByRole("region", { name: "Pemeriksaan teknis" }),
    ).toContainText("Menunggu pemeriksaan");
    if (RERUN) await shot(eng, "22a-engineer-antrean-pemeriksaan");
    await eng.goto(DAY);
    await eng
      .getByLabel("Tambah catatan (opsional)")
      .fill(
        "Panjang parit 25 m dengan penampang 0,40 × 0,50 m setara 5 m³. Mohon volume galian diperiksa.",
      );
    await shot(eng, "22-engineer-memberi-catatan");
    await eng.getByRole("button", { name: "Simpan catatan" }).click();
    await expect(eng.getByText(`${PEOPLE.eng.name} •`)).toBeVisible();
    if (RERUN) {
      await eng.goto(`${BASE}/dashboard`);
      await shot(eng, "22b-engineer-riwayat-catatan");
    }
  }
  const tl = await as(browser, "tl");
  await tl.goto("/akun/notifikasi");
  await shot(tl, "23-tl-notifikasi-persetujuan", false);
  await tl.goto(DAY);
  await shot(tl, "24-tl-memeriksa-laporan");
  await tl.getByRole("button", { name: "Minta revisi" }).click();
  await tl
    .getByLabel("Alasan revisi")
    .fill("Volume galian tidak sesuai panjang parit. Perbaiki menjadi 5 m³.");
  await shot(tl, "25-tl-minta-revisi", false);
  await tl.getByRole("button", { name: "Kirim permintaan" }).click();
  await expect(tl.getByText("Perlu revisi dari Team Leader")).toBeVisible();
  s = await dayState(SHOWCASE);
  expect(s?.revisions).toHaveLength(2);
});

test("laporan 2 Oktober: perbaikan dan persetujuan", async ({ browser }) => {
  const s = await dayState(SHOWCASE);
  if (s?.approved) return;
  if (s?.latest?.status === "perlu-revisi") {
    const pic = await as(browser, "pic", PHONE);
    await pic.goto(OCTOBER);
    await shot(pic, "26-pic-permintaan-revisi", false);
    await pic.goto(DAY);
    await toggleOpen(
      pic,
      /^3\. Pekerjaan dan volume/,
      pic.getByLabel("Volume hari ini").first(),
    );
    await pic.getByLabel("Volume hari ini").first().fill("5");
    await saved(pic);
    await shot(pic, "27-pic-memperbaiki-volume");
    await pic.getByRole("button", { name: "Preview Laporan" }).click();
    await pic.getByRole("button", { name: "Kirim ulang" }).click();
    await expect(alertText(pic)).toContainText("Menunggu persetujuan");
  }
  const tl = await as(browser, "tl");
  await tl.goto(DAY);
  await shot(tl, "28-tl-sebelum-menyetujui");
  await tl.getByRole("button", { name: "Setujui" }).click();
  await expect(alertText(tl)).toContainText(`Disetujui ${PEOPLE.tl.name}`);
  await shot(tl, "29-tl-laporan-disetujui");
});

for (const week of WEEKS) {
  test(`minggu ${week.no}: laporan harian dan pengesahan`, async ({
    browser,
  }) => {
    const id = await projectId();
    const sealed = async () =>
      (
        await serviceClient()
          .from("measurement_periods")
          .select("active_approval_id")
          .eq("project_id", id)
          .eq("week_no", week.no)
          .maybeSingle()
      ).data?.active_approval_id;
    if (await sealed()) return;
    const days = DAYS.filter((d) => d.date >= week.from && d.date <= week.to);
    const tl = await as(browser, "tl");
    for (const [i, day] of days.entries()) {
      await reportDay(day);
      if (week.no === 3 && i === 0) {
        await tl.goto(`${BASE}/dashboard`);
        await shot(tl, "39-tl-progres-resmi-dan-sementara");
      }
    }
    if (week.no === 1) {
      await tl.goto(OCTOBER);
      await shot(tl, "30-tl-daftar-laporan-harian");
    }
    if (week.no === 2) {
      const pic = await as(browser, "pic", PHONE);
      await pic.goto(`${BASE}/laporan/2026-10-07`);
      await shot(pic, "33-pic-laporan-nihil-hujan");
    }
    if (week.no === 5) {
      await tl.goto(`${BASE}/laporan/bulanan/1`);
      await shot(tl, "41-tl-rekap-bulan-ditahan");
    }
    await tl.goto(`${WEEKLY}/${week.no}`);
    if (week.no === 2) {
      await tl
        .getByRole("textbox", {
          name: new RegExp(`^Hasil Ukur .*${WEEK2_MEASURED.item}`),
        })
        .fill(WEEK2_MEASURED.value);
      await tl
        .getByRole("textbox", { name: /^Alasan selisih/ })
        .fill(WEEK2_MEASURED.reason);
      await tl.getByLabel("Lampirkan berkas").setInputFiles({
        name: "catatan-ukur-minggu-2-simulasi.pdf",
        mimeType: "application/pdf",
        buffer: await evidencePdf(),
      });
      await expect(
        tl.getByRole("link", { name: "catatan-ukur-minggu-2-simulasi.pdf" }),
      ).toBeVisible();
      await shot(tl, "34-tl-hasil-ukur-selisih-dan-bukti");
    }
    if (week.no === 1) await shot(tl, "31-tl-hasil-ukur-minggu-1");
    await tl
      .getByLabel("Alasan mengesahkan sendiri")
      .fill("Team Leader mengisi hasil ukur simulasi");
    await tl.getByRole("button", { name: "Sahkan Minggu" }).click();
    await expect(alertText(tl)).toContainText("Disahkan");
    if (week.no === 1) await shot(tl, "32-tl-minggu-1-disahkan");
    if (week.no === 2) {
      await shot(tl, "35-tl-minggu-2-disahkan");
      await tl.goto(`${BASE}/dashboard`);
      await expect(
        tl.getByRole("region", { name: "Ringkasan progres" }),
      ).toContainText("−9,20 poin");
      await shot(tl, "36-tl-dashboard-deviasi-negatif");
      const owner = await as(browser, "owner", PHONE);
      await owner.goto(`${BASE}/dashboard`);
      await shot(owner, "37-owner-deviasi-negatif");
      const pic = await as(browser, "pic", PHONE);
      await pic.goto(`${BASE}/dashboard`);
      await shot(pic, "38-pic-dashboard");
    }
    if (week.no === 4) {
      await tl.goto(WEEKLY);
      await shot(tl, "40-tl-daftar-mingguan-mengejar");
    }
    if (week.no === 5) await shot(tl, "42-tl-minggu-5-disahkan");
  });
}

const published = async (kind: "harian" | "mingguan" | "bulanan" | "jadwal") =>
  must(
    "dokumen terbit",
    await serviceClient()
      .from("publications")
      .select("id, period")
      .eq("project_id", await projectId())
      .eq("kind", kind),
  );

test("rekap bulanan", async ({ browser }) => {
  const tl = await as(browser, "tl");
  const recap = await serviceClient()
    .from("monthly_recaps")
    .select("id", { count: "exact", head: true })
    .eq("project_id", await projectId());
  if (recap.count) return;
  await tl.goto(`${BASE}/laporan/bulanan/1`);
  await expect(
    tl.getByRole("region", { name: "Ringkasan rekap" }),
  ).toContainText("100,00%");
  await shot(tl, "43-tl-rekap-bulan-pratinjau");
  await tl.getByRole("button", { name: "Terbitkan Rekap Bulan 1" }).click();
  await expect(tl.getByText("Terbit", { exact: true })).toBeVisible();
  await shot(tl, "44-tl-rekap-bulan-terbit");
});

test("dokumen PDF dan Excel", async ({ browser }) => {
  test.setTimeout(600_000);
  const tl = await as(browser, "tl");
  const dates = [...DAYS.map((d) => d.date), SHOWCASE].sort();
  const jobs = [
    ...dates.map((d) => ["harian", d, `${BASE}/laporan/${d}`] as const),
    ...WEEKS.map(
      (w) => ["mingguan", String(w.no), `${WEEKLY}/${w.no}/rekap`] as const,
    ),
    ["bulanan", "1", `${BASE}/laporan/bulanan/1`] as const,
    // Terakhir: Time Schedule memuat realisasi seluruh minggu.
    ["jadwal", "terkini", `${BASE}/jadwal`] as const,
  ];
  const before = {
    harian: await published("harian"),
    mingguan: await published("mingguan"),
    bulanan: await published("bulanan"),
    jadwal: await published("jadwal"),
  };
  const publish = async (
    page: Page,
    [kind, period, path]: (typeof jobs)[number],
  ) => {
    if (
      before[kind].some((p) => p.period === period) ||
      (kind === "jadwal" && before.jadwal.length)
    )
      return;
    await page.goto(path);
    await expect(dok(page)).toBeVisible();
    if (kind === "mingguan" && period === "2")
      await shot(page, "45-tl-dokumen-mingguan-sebelum-terbit");
    await dok(page).getByRole("button", { name: "Terbitkan dokumen" }).click();
    await expect(dok(page).getByText("Terbit R1")).toBeVisible({
      timeout: 60_000,
    });
    if (kind === "harian" && period === SHOWCASE)
      await shot(page, "46-tl-dokumen-harian-terbit");
    if (kind === "mingguan" && period === "2")
      await shot(page, "47-tl-dokumen-mingguan-terbit");
    if (kind === "bulanan") await shot(page, "48-tl-dokumen-bulanan-terbit");
    if (kind === "jadwal") await shot(page, "49-tl-time-schedule-terbit");
  };
  // Laporan harian saling bebas: tiga tab. Sisanya berurutan.
  const daily = jobs.filter(([kind]) => kind === "harian");
  await Promise.all(
    [0, 1, 2].map(async (n) => {
      const tab = await tl.context().newPage();
      for (const job of daily.filter((_, i) => i % 3 === n))
        await publish(tab, job);
      await tab.close();
    }),
  );
  for (const job of jobs.filter(([kind]) => kind !== "harian"))
    await publish(tl, job);
});

test("Time Schedule R2: perbaikan tata letak, arsip R1 tetap", async ({
  browser,
}) => {
  const id = await projectId();
  const issued = async () =>
    must(
      "Time Schedule terbit",
      await serviceClient()
        .from("publications")
        .select("id, revision_no, pdf_sha256, xlsx_sha256, reason")
        .eq("project_id", id)
        .eq("kind", "jadwal")
        .order("revision_no"),
    );
  const before = await issued();
  if (before.length > 1) return;
  const tl = await as(browser, "tl");
  const sha = async (publication: string, format: string) => {
    const res = await tl.request.get(
      `${BASE}/dokumen/arsip/${publication}?format=${format}`,
    );
    expect(res.status()).toBe(200);
    return createHash("sha256")
      .update(await res.body())
      .digest("hex");
  };
  const r1 = before[0];
  if (!r1) throw new Error("Time Schedule R1 belum terbit.");
  expect(await sha(r1.id, "pdf")).toBe(r1.pdf_sha256);
  await tl.goto(`${BASE}/jadwal`);
  await dok(tl).getByText("Terbitkan ulang", { exact: true }).click();
  await dok(tl).getByLabel("Alasan revisi dokumen").fill(R2_REASON);
  if (RERUN) await shot(tl, "49a-tl-time-schedule-alasan-r2");
  await dok(tl).getByRole("button", { name: "Terbitkan dokumen R2" }).click();
  await expect(dok(tl).getByText("Terbit R2")).toBeVisible({ timeout: 60_000 });
  if (RERUN) await shot(tl, "49b-tl-time-schedule-r2");
  const after = await issued();
  expect(after).toHaveLength(2);
  expect(after[0]).toEqual(r1);
  expect(after[1]).toMatchObject({ revision_no: 2, reason: R2_REASON });
  for (const p of after) {
    expect(await sha(p.id, "pdf")).toBe(p.pdf_sha256);
    expect(await sha(p.id, "xlsx")).toBe(p.xlsx_sha256);
  }
});

test("hasil akhir setiap peran", async ({ browser }) => {
  const finalOf = async (page: Page) => {
    await page.goto(`${BASE}/dashboard`);
    await expect(
      page.getByRole("region", { name: "Ringkasan progres" }),
    ).toContainText("100,00%");
  };
  const go = async (page: Page, path: string, name: string, full = true) => {
    await page.goto(path);
    await expect(page.getByRole("main")).not.toContainText("Memuat");
    await shot(page, name, full);
  };
  const tl = await as(browser, "tl");
  await finalOf(tl);
  await shot(tl, "50-tl-dashboard-akhir");
  await go(tl, `${BASE}/dokumen?jenis=mingguan`, "51-tl-arsip-dokumen");
  await go(tl, `${BASE}/cco`, "52-tl-cco-addendum");
  const admin = await as(browser, "admin");
  await go(admin, "/akun", "53-admin-daftar-proyek");
  await go(admin, BASE, "54-admin-tim-proyek-akhir", false);
  const eng = await as(browser, "eng");
  await finalOf(eng);
  await shot(eng, "55-engineer-dashboard-akhir");
  const ins = await as(browser, "ins", PHONE);
  await go(ins, `${BASE}/dashboard`, "56-inspector-beranda-akhir");
  const owner = await as(browser, "owner");
  await go(owner, "/akun", "57-owner-daftar-proyek");
  await finalOf(owner);
  await shot(owner, "58-owner-dashboard-akhir");
  await go(owner, `${WEEKLY}/5/rekap`, "59-owner-rekap-minggu-5");
  await go(owner, `${BASE}/laporan/bulanan/1`, "60-owner-rekap-bulanan");
  await go(owner, DAY, "61-owner-laporan-harian");
  await go(owner, `${BASE}/dokumen?jenis=mingguan`, "62-owner-unduh-dokumen");
  const phone = await as(browser, "owner", PHONE);
  await finalOf(phone);
  await shot(phone, "63-owner-dashboard-akhir");
});

/** Selalu dijalankan: login, penugasan, angka dan berkas terbit. */
test("verifikasi", async ({ browser }) => {
  const id = await projectId();
  const db = serviceClient();
  const day = new Date().toISOString().slice(0, 10);
  const ids = await accounts();
  await Promise.all(
    WHO.map(async (who) => {
      // Login lewat layar dengan sesi baru.
      const page = await newPage(browser, DESKTOP);
      await page.goto("/masuk");
      await page.getByLabel("Email").fill(PEOPLE[who].email);
      await page.getByLabel("Kata sandi").fill(passwords()[who]);
      await page.getByRole("button", { name: "Masuk" }).click();
      await expect(page).toHaveURL(/\/akun$/);
      await expect(page.getByRole("link", { name: NAME })).toBeVisible();
      await page.context().close();
    }),
  );
  const members = must(
    "anggota",
    await db
      .from("project_members")
      .select("user_id, role, is_pic, active_from, active_until")
      .eq("project_id", id),
  );
  expect(members).toHaveLength(5);
  for (const m of members) {
    expect(m.active_from <= day && m.active_until === null).toBe(true);
    expect(Object.values(ids)).toContain(m.user_id);
  }
  expect(members.filter((m) => m.is_pic).map((m) => m.user_id)).toEqual([
    ids.pic,
  ]);

  // Angka mingguan dihitung ulang dari hasil ukur dan RAB, lalu dicocokkan ke layar.
  const items = must(
    "RAB",
    await db
      .from("item_versions")
      .select("work_item_id, volume, unit_price")
      .eq("project_id", id)
      .eq("kind", "item"),
  );
  expect(items).toHaveLength(8);
  const total = items.reduce(
    (n, i) => n + Number(i.volume) * Number(i.unit_price),
    0,
  );
  expect(total).toBe(100_000_000);
  const periods = must(
    "minggu",
    await db
      .from("measurement_periods")
      .select("week_no, active_approval_id")
      .eq("project_id", id)
      .order("week_no"),
  );
  expect(periods).toHaveLength(5);
  const measured = must(
    "hasil ukur",
    await db
      .from("measured_items")
      .select("approval_id, work_item_id, measured_volume")
      .eq("project_id", id),
  );
  const owner = await as(browser, "owner");
  const comma = (n: number) => Math.abs(n).toFixed(2).replace(".", ",");
  let sum = 0;
  for (const [i, week] of WEEKS.entries()) {
    for (const m of measured.filter(
      (x) => x.approval_id === periods[i]?.active_approval_id,
    )) {
      const item = items.find((x) => x.work_item_id === m.work_item_id);
      sum +=
        (Number(m.measured_volume) * Number(item?.unit_price) * 100) / total;
    }
    expect(sum).toBeCloseTo(week.actual, 6);
    await owner.goto(`${WEEKLY}/${week.no}/rekap`);
    const box = owner.getByRole("region", { name: "Ringkasan rekap" });
    for (const text of [
      `${comma(week.actual)}%`,
      `${comma(week.plan)}%`,
      `${week.actual < week.plan ? "−" : ""}${comma(week.actual - week.plan)} poin`,
    ])
      await expect(box).toContainText(text);
  }
  const last = periods.map((p) => p.active_approval_id);
  for (const item of items)
    expect(
      measured
        .filter(
          (m) =>
            m.work_item_id === item.work_item_id &&
            last.includes(m.approval_id),
        )
        .reduce((n, m) => n + Number(m.measured_volume), 0),
    ).toBeCloseTo(Number(item.volume), 6);

  // Tidak ada data ganda dan semua berkas terbit dapat diunduh Owner.
  const reports = must(
    "laporan",
    await db
      .from("daily_reports")
      .select("report_date, approved_revision_id")
      .eq("project_id", id),
  );
  expect(reports).toHaveLength(27);
  expect(reports.every((r) => r.approved_revision_id)).toBe(true);
  for (const [kind, n] of [
    ["harian", 27],
    ["mingguan", 5],
    ["bulanan", 1],
    ["jadwal", 2],
  ] as const) {
    const rows = await published(kind);
    expect(rows).toHaveLength(n);
    for (const p of rows)
      for (const format of ["pdf", "xlsx"]) {
        const res = await owner.request.get(
          `${BASE}/dokumen/arsip/${p.id}?format=${format}`,
        );
        expect(res.status(), `${kind} ${p.period} ${format}`).toBe(200);
        const body = await res.body();
        if (format === "pdf") {
          expect(body.subarray(0, 5).toString()).toBe("%PDF-");
          continue;
        }
        const book = readXlsx(body);
        const numbers = book.sheetNames.flatMap((s) =>
          [...book.sheet(s).rows.values()].flatMap((r) =>
            [...r.values()].map((v) =>
              v.kind === "number" ? Number(v.raw) : NaN,
            ),
          ),
        );
        const expected =
          kind === "harian"
            ? null
            : kind === "mingguan"
              ? WEEKS[Number(p.period) - 1]?.actual
              : 100;
        if (expected != null)
          expect(
            numbers.some((v) => Math.abs(v - expected) < 1e-6),
            `${kind} ${p.period} memuat ${expected}`,
          ).toBe(true);
      }
  }
});
