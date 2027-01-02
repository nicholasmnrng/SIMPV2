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
import { buildXlsx, type TestCell } from "../src/shared/xlsx/build-xlsx";
import { shotDir } from "./shots";

/** T09: CCO, addendum dan revisi jadwal di database (U08, CC-01–CC-08). */
loadEnvConfig(process.cwd());
const SHOT_DIR = shotDir("T09");
const tag = runTag();
const mail = (who: string) => `${who}.${tag.toLowerCase()}@uji.simp.local`;
const CODE = `E2E-C-${tag}`;
const NAME = "Pembangunan Jaringan Pipa Transmisi Desa Cibening";
const BASE = `/akun/proyek/${CODE}`;
const LAPTOP = { width: 1366, height: 768 };
const WIDTHS = [360, 390, 768, 1366];

const addDays = (iso: string, n: number) =>
  new Date(Date.parse(iso) + n * 86_400_000).toISOString().slice(0, 10);
const today = wibDate();
const monday = addDays(today, -((new Date(today).getUTCDay() + 6) % 7));
/** Minggu 1 mulai Rabu. Peralihan pada Rabu minggu 3, di tengah minggu. */
const START = addDays(monday, -33);
const weekDay = (week: number, day: number) =>
  addDays(monday, -35 + 7 * (week - 1) + day);
const requiredDays = (week: number) =>
  [0, 1, 2, 3, 4, 5].map((d) => weekDay(week, d)).filter((d) => d >= START);
const SWITCH = weekDay(3, 2);

const ids: Record<string, string> = {};
const pages: Record<string, Page> = {};
let projectId = "";
let pipe = "";
let db: Db;

test.describe.configure({ mode: "serial" });
test.setTimeout(60_000);

async function session(browser: Browser, who: string): Promise<Page> {
  const context = await browser.newContext({
    viewport: LAPTOP,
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
async function shots(page: Page, name: string) {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: width < 700 ? 844 : 768 });
    await noOverflow(page);
    await page.screenshot({
      path: `${SHOT_DIR}/${name}-${width}.png`,
      fullPage: true,
    });
  }
  await page.setViewportSize(LAPTOP);
}
const doc = (page: Page) =>
  page.getByRole("region", { name: "Dokumen perubahan" });
const actions = (page: Page) =>
  page.getByRole("group", { name: "Tindakan perubahan" });
const section = (page: Page, name: RegExp | string) =>
  page.getByRole("tab", { name }).click();
const pdf = (name: string) => ({
  name,
  mimeType: "application/pdf",
  buffer: Buffer.from("%PDF-1.4 uji"),
});
const basisNote = (page: Page) =>
  page.getByRole("note", { name: "Dasar realisasi" });
const checkOf = (page: Page, id: string) =>
  page
    .getByRole("region", { name: "Syarat aktivasi" })
    .locator(`[data-check="${id}"]`);

async function newChange(page: Page, kind: RegExp, number: string) {
  await page.goto(`${BASE}/cco`);
  await page.getByRole("button", { name: "Buat perubahan" }).click();
  await page.getByRole("radio", { name: kind }).check();
  await page.getByLabel("Nomor dokumen").fill(number);
  await page.getByLabel("Tanggal dokumen").fill(START);
  await page.getByLabel("Tanggal berlaku").fill(SWITCH);
  await page
    .getByLabel("Alasan perubahan")
    .fill("Perpanjangan jalur sesuai pengukuran ulang");
  await page.getByRole("button", { name: "Buat draf" }).click();
  await expect(doc(page)).toContainText(number);
}

test.beforeAll(async ({ browser }) => {
  const admin = serviceClient();
  for (const [key, name] of [
    ["adm", "Admin CCO"],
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
  const [group, a, b] = (works.data ?? []).map((w) => w.id);
  pipe = a ?? "";
  const row = (
    id: string | undefined,
    position: number,
    code: string,
    description: string,
    item: { unit: string; volume: number; unit_price: number } | null,
  ) => ({
    contract_version_id: version.data!.id,
    work_item_id: id!,
    project_id: projectId,
    parent_item_id: item ? group! : null,
    kind: item ? ("item" as const) : ("kelompok" as const),
    position,
    code,
    description,
    ...(item ?? {}),
  });
  const { error: rows } = await admin.from("item_versions").insert([
    row(group, 0, "I", "PEKERJAAN PIPA", null),
    row(a, 1, "1", "Pemasangan pipa HDPE diameter 160 mm", {
      unit: "m",
      volume: 1000,
      unit_price: 50_000,
    }),
    row(b, 2, "2", "Galian tanah biasa", {
      unit: "m³",
      volume: 500,
      unit_price: 100_000,
    }),
  ]);
  if (rows) throw new Error(rows.message);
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
  // Realisasi resmi 500 m sampai minggu 2.
  for (const week of [1, 2]) {
    for (const [i, d] of requiredDays(week).entries())
      await approveDay(db, projectId, d, i ? {} : { [pipe]: "250" });
    const saved = await db
      .rpc("save_measurement", {
        p_project: projectId,
        p_week: week,
        p_expected_version: 0,
        p_revision_reason: "",
        p_items: [
          {
            work_item_id: pipe,
            daily: "250",
            measured: "250",
            reason: "",
            allocations: [],
          },
        ],
      })
      .single();
    if (saved.error) throw new Error(saved.error.message);
    const done = await db.rpc("approve_measurement", {
      p_approval: saved.data.approval_id,
      p_expected_version: saved.data.draft_version,
      p_operation_id: randomUUID(),
      p_self_reason: SELF_REASON,
    });
    if (done.error) throw new Error(done.error.message);
  }
  // Harian minggu 3: 100 m sebelum peralihan (Senin), sudah memakai kontrak awal.
  await approveDay(db, projectId, weekDay(3, 0), { [pipe]: "100" });
  await approveDay(db, projectId, weekDay(3, 1));
  [pages.tl, pages.ani] = await Promise.all([
    session(browser, "tl"),
    session(browser, "ani"),
  ]);
});

test.afterAll(async () => {
  for (const p of Object.values(pages)) await p.context().close();
  const admin = serviceClient();
  await removeProjectFiles(admin, projectId);
  await cleanup(admin, [projectId], Object.values(ids));
});

test("CC-01–CC-03: usulan CCO dari kontrak aktif, impor Excel dan berkas pendukung", async () => {
  const tl = as("tl");
  await tl.goto(`${BASE}/rab`);
  await tl
    .getByRole("navigation", { name: "Menu proyek" })
    .getByRole("link", { name: "CCO & Addendum" })
    .click();
  await expect(tl.getByText("Belum ada perubahan kontrak")).toBeVisible();
  await newChange(tl, /^Usulan CCO/, "CCO-01/PPK/2027");

  const excel = (old: number) => {
    const cells: Record<string, TestCell> = {};
    const lines: (TestCell | null)[][] = [
      [
        "NO",
        "URAIAN PEKERJAAN",
        "SAT",
        "VOLUME",
        "TAMBAH",
        "KURANG",
        "AKHIR",
        "HARGA SATUAN",
      ],
      [],
      ["I", "PEKERJAAN PIPA"],
      [
        1,
        "Pemasangan pipa HDPE diameter 160 mm",
        "m",
        old,
        200,
        null,
        old + 200,
        50000,
      ],
    ];
    lines.forEach((l, i) =>
      l.forEach((v, c) => {
        if (v !== null) cells[`${"ABCDEFGH"[c]}${i + 1}`] = v;
      }),
    );
    return {
      name: "tabel-cco.xlsx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      buffer: buildXlsx([{ name: "CCO", cells }]),
    };
  };
  await tl.getByRole("button", { name: "Impor Excel" }).click();
  const dialog = tl.getByRole("dialog");
  await dialog.locator("input[type=file]").setInputFiles(excel(900));
  await dialog.getByRole("button", { name: "Periksa berkas" }).click();
  await expect(dialog.getByRole("alert")).toContainText("1 kesalahan");
  await expect(dialog.getByText("CCO!D4")).toBeVisible();
  await tl.screenshot({ path: `${SHOT_DIR}/impor-salah-1366.png` });
  await dialog.locator("input[type=file]").setInputFiles(excel(1000));
  await dialog.getByRole("button", { name: "Periksa berkas" }).click();
  await dialog.getByRole("button", { name: "Terapkan ke draf" }).click();
  await expect(tl.getByLabel("Tambah volume I.1")).toHaveValue("200");
  await expect(doc(tl)).toContainText("Ada perubahan belum tersimpan");

  // Berkas pendukung wajib; draf yang belum tersimpan ikut disimpan.
  await tl.getByRole("button", { name: "Catat sebagai usulan" }).click();
  await expect(tl.getByRole("alert").first()).toContainText("berkas pendukung");
  await tl.reload();
  await tl.getByRole("button", { name: /^Lanjutkan CCO-01/ }).click();
  await expect(tl.getByLabel("Tambah volume I.1")).toHaveValue("200");
  await section(tl, "Data dokumen");
  await tl
    .getByLabel("Lampirkan berkas pendukung")
    .setInputFiles(pdf("gambar-perpanjangan.pdf"));
  await expect(
    tl.getByRole("link", { name: "gambar-perpanjangan.pdf" }),
  ).toBeVisible();
  await tl.getByRole("button", { name: "Catat sebagai usulan" }).click();
  await expect(
    tl.getByText("Usulan CCO tercatat. Kontrak aktif tidak berubah."),
  ).toBeVisible();
  await expect(doc(tl)).toContainText("Usulan tercatat");
  await tl.getByRole("button", { name: "Daftar perubahan" }).click();
  await expect(
    tl.getByRole("region", { name: "Ringkasan kontrak aktif" }),
  ).toContainText("Kontrak awal • v1");
});

test("CC-07/U08: addendum dari usulan, konflik 450 m menahan aktivasi", async () => {
  const tl = as("tl");
  await tl.goto(`${BASE}/cco`);
  await tl.getByRole("button", { name: "Buka CCO-01/PPK/2027" }).click();
  await tl.getByRole("button", { name: "Catat addendum dari usulan" }).click();
  await expect(doc(tl)).toContainText("Addendum (nomor belum diisi)");
  await expect(tl.getByLabel("Tambah volume I.1")).toHaveValue("200");
  await section(tl, "Data dokumen");
  await tl.getByLabel("Nomor dokumen").fill("01/ADD/2027");
  await tl.getByLabel("Tanggal dokumen").fill(START);
  await tl
    .getByLabel("Lampirkan dokumen pengesahan")
    .setInputFiles(pdf("addendum-01.pdf"));
  await expect(tl.getByRole("link", { name: "addendum-01.pdf" })).toBeVisible();

  await section(tl, /^Pekerjaan/);
  await tl.getByLabel("Tambah volume I.1").fill("");
  await tl.getByLabel("Kurangi volume I.1").fill("550");
  await section(tl, /^Perbandingan/);
  await expect(
    tl.getByRole("region", { name: "Konflik realisasi" }),
  ).toContainText("kelebihan realisasi 50 m");
  await expect(checkOf(tl, "konflik")).toHaveAttribute("data-ok", "false");
  await tl.screenshot({ path: `${SHOT_DIR}/konflik-1366.png`, fullPage: true });

  await section(tl, /^Pekerjaan/);
  await tl.getByLabel("Kurangi volume I.1").fill("abc");
  await tl.getByRole("button", { name: "Simpan draf" }).click();
  await expect(tl.getByRole("alert").first()).toContainText(
    "angka pekerjaan I.1 belum sah",
  );
  await tl.getByLabel("Kurangi volume I.1").fill("");
  await tl.getByLabel("Tambah volume I.1").fill("200");
  await tl.getByRole("button", { name: "Tambah pekerjaan" }).click();
  const dialog = tl.getByRole("dialog");
  await dialog.getByLabel("Uraian pekerjaan").fill("Sambungan rumah");
  await dialog.getByLabel("Satuan", { exact: true }).fill("unit");
  await dialog.getByLabel("Volume").fill("20");
  await dialog.getByLabel("Harga satuan (Rp)").fill("500.000");
  await dialog.getByRole("button", { name: "Tambahkan" }).click();
  await expect(tl.locator("tr", { hasText: "Sambungan rumah" })).toContainText(
    "Baru",
  );
  // Koneksi putus: isian tetap di layar.
  await tl.context().setOffline(true);
  await tl.getByRole("button", { name: "Simpan draf" }).click();
  await expect(tl.getByRole("alert").first()).toContainText("Belum tersimpan");
  await tl.context().setOffline(false);
  await tl.getByRole("button", { name: "Simpan draf" }).click();
  await expect(doc(tl)).toContainText("Draf tersimpan");
  await shots(tl, "pekerjaan");
});

test("CC-05: jadwal versi baru 100% sebelum aktivasi, lalu bandingkan dan aktifkan", async () => {
  const tl = as("tl");
  await section(tl, /^Perbandingan/);
  await expect(checkOf(tl, "jadwal")).toHaveAttribute("data-ok", "false");
  await section(tl, "Jadwal");
  await tl.getByRole("radio", { name: "Progres item" }).click();
  const cell = tl.locator("tr", { hasText: "Sambungan rumah" }).last();
  await cell.locator("td[data-week='4']").click();
  await tl.keyboard.type("100");
  await tl.keyboard.press("Enter");
  await tl.getByRole("button", { name: "Simpan draf" }).first().click();
  await expect(
    tl.getByText(/Jadwal versi baru tersimpan\. Jadwal siap/),
  ).toBeVisible();
  // Realisasi resmi dihitung pada dasar versi baru: 500 × 50.000 / 120 juta.
  await expect(tl.getByText("20,8333").first()).toBeVisible();
  await expect(basisNote(tl)).toContainText("Addendum 1 • v2: 20,83%");
  await expect(basisNote(tl)).toContainText("Kontrak awal • v1: 25,00%");
  await tl.screenshot({ path: `${SHOT_DIR}/jadwal-baru-1366.png` });
  await tl.getByRole("radio", { name: /^Jadwal dasar/ }).click();
  await expect(tl.getByText("25,00", { exact: true }).last()).toBeVisible();
  await expect(basisNote(tl)).toHaveCount(0);
  await tl.getByRole("radio", { name: /^Jadwal Addendum/ }).click();

  await tl.getByRole("button", { name: "Catat pengesahan" }).click();
  await expect(tl.getByText("Pengesahan tercatat")).toBeVisible();
  await section(tl, /^Perbandingan/);
  const changed = tl.getByRole("region", { name: "Pekerjaan yang berubah" });
  await expect(changed).toContainText("50,00% → 41,67%");
  await expect(changed).toContainText("Sambungan rumah (baru)");
  await expect(
    tl.getByText("Peralihan di tengah minggu (usulan K4)."),
  ).toBeVisible();
  await shots(tl, "perbandingan");
  await tl.getByRole("button", { name: "Aktifkan versi baru" }).click();
  await expect(tl.getByText(/diaktifkan\. Versi lama tersimpan/)).toBeVisible();
  await tl.getByRole("button", { name: "Daftar perubahan" }).click();
  const history = tl.getByRole("region", { name: "Riwayat kontrak" });
  await expect(history.locator("li")).toHaveCount(2);
  await expect(history.locator("li").first()).toContainText(
    "Addendum 1 • v2Berlaku",
  );
  await expect(history).toContainText("Kontrak awal • v1");
  await shots(tl, "daftar");
});

test("CC-06: laporan lama tetap memakai kontrak awal, laporan baru addendum", async () => {
  const tl = as("tl");
  await tl.goto(`${BASE}/laporan/${weekDay(3, 0)}`);
  await expect(tl.getByText(/• Kontrak awal \(versi 1\)/)).toBeVisible();
  await tl.goto(`${BASE}/rab`);
  await expect(tl.getByText(/Addendum 1/).first()).toBeVisible();
  await tl.goto(`${BASE}/laporan/mingguan`);
  const progress = tl.getByRole("region", { name: "Progres proyek" });
  await expect(progress).toContainText("25,00%");
  await expect(progress).toContainText(
    "Resmi, target dan deviasi memakai Kontrak awal (versi 1)",
  );
  await tl.screenshot({ path: `${SHOT_DIR}/progres-dasar-1366.png` });
  // U08: jadwal addendum menyebut dasarnya dan angka resmi yang sama.
  await tl.goto(`${BASE}/jadwal`);
  await expect(basisNote(tl)).toContainText("Addendum 1 (versi 2): 20,83%");
  await expect(basisNote(tl)).toContainText("Kontrak awal (versi 1): 25,00%");
  await shots(tl, "jadwal-dasar");
});

test("CC-08: hasil ukur minggu peralihan dibagi ke dua kontrak", async () => {
  await approveDay(db, projectId, SWITCH, { [pipe]: "300" });
  for (const d of requiredDays(3).filter((x) => x > SWITCH))
    await approveDay(db, projectId, d);
  const tl = as("tl");
  await tl.goto(`${BASE}/laporan/mingguan/3`);
  await expect(
    tl.getByText(/Addendum 1 berlaku mulai .* di tengah minggu ini/),
  ).toBeVisible();
  const part = (name: string) =>
    tl.getByRole("textbox", { name: new RegExp(`^${name} \\(.*Pemasangan`) });
  await expect(part("Kontrak awal")).toHaveValue("");
  await expect(tl.getByText(/^Harian 100$/)).toBeVisible();
  await expect(tl.getByText(/^Harian 300$/)).toBeVisible();
  await tl.getByRole("button", { name: "Sahkan Minggu" }).click();
  await expect(part("Kontrak awal")).toBeFocused();
  await part("Kontrak awal").fill("100");
  await part("Addendum 1").fill("200");
  await expect(
    tl.getByText("Jumlah pembagian 300 m, harus tepat 400 m."),
  ).toBeVisible();
  await part("Addendum 1").fill("300");
  // Hasil ukur 0 tidak dibagi; pembagian lama tidak tampil sebagai isian.
  const measured = tl.getByRole("textbox", {
    name: /^Hasil Ukur .*Pemasangan/,
  });
  await measured.fill("0");
  await expect(part("Kontrak awal")).toHaveCount(0);
  await measured.fill("400");
  await expect(part("Kontrak awal")).toHaveValue("100");
  await shots(tl, "minggu-peralihan");
  await tl.getByLabel("Alasan mengesahkan sendiri").fill(SELF_REASON);
  await tl.getByRole("button", { name: "Sahkan Minggu" }).click();
  await expect(tl.getByRole("status").first()).toContainText(
    "Disahkan Rina Team Leader",
  );
  // 900 dari 1.200 m; bobot dari kontrak penutup.
  await expect(tl.getByRole("row", { name: /Pemasangan/ })).toContainText(
    "75,00%",
  );
  // Kontrak penutup kini sama: 900 × 50.000 / 120 juta = 37,5% di keduanya.
  await tl.goto(`${BASE}/laporan/mingguan`);
  await expect(
    tl.getByRole("region", { name: "Progres proyek" }),
  ).toContainText("37,50%");
  await tl.goto(`${BASE}/jadwal`);
  await expect(basisNote(tl)).toContainText(
    "sama dengan progres mingguan: 37,50% dengan Addendum 1 (versi 2)",
  );
  await expect(basisNote(tl)).toContainText("Minggu 1, 2 disahkan");
});

test("CC-05: revisi jadwal tanpa kolom pekerjaan; Inspector hanya membaca", async () => {
  const tl = as("tl");
  await newChange(tl, /^Revisi jadwal/, "RJ-01/2027");
  await expect(tl.getByRole("tab", { name: /^Pekerjaan/ })).toHaveCount(0);
  await section(tl, /^Perbandingan/);
  await expect(checkOf(tl, "surut")).toHaveAttribute("data-ok", "false");
  await tl.getByRole("button", { name: "Batalkan draf" }).click();
  await tl
    .getByRole("dialog")
    .getByRole("button", { name: "Batalkan draf" })
    .click();
  await expect(
    tl.getByRole("region", { name: "Daftar perubahan" }),
  ).toContainText("2 dokumen");

  const ani = as("ani");
  await ani.goto(`${BASE}/cco`);
  await expect(ani.getByRole("button", { name: "Buat perubahan" })).toHaveCount(
    0,
  );
  await ani.getByRole("button", { name: "Buka 01/ADD/2027" }).click();
  await expect(actions(ani)).toContainText("Hanya baca");
  await section(ani, "Data dokumen");
  await expect(
    ani.getByRole("link", { name: "addendum-01.pdf" }),
  ).toBeVisible();
  await expect(ani.getByText(/^Lampirkan/)).toHaveCount(0);
});
