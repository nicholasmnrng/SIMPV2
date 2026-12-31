import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { loadEnvConfig } from "@next/env";
import { type Browser, expect, type Page, test } from "@playwright/test";
import {
  approveDay,
  cleanup,
  type Db,
  removeProjectFiles,
  runTag,
  sealWeek,
  seedActiveProject,
  serviceClient,
  signedInClient,
  TEST_PASSWORD,
  testCalendar,
} from "../src/shared/supabase/test-support";
import { readXlsx } from "../src/shared/xlsx/read-xlsx";
import { shotDir } from "./shots";

/** T12: kop, penerbitan, unduhan dan arsip dokumen (U09). Data sintetis. */
loadEnvConfig(process.cwd());
const SHOT_DIR = shotDir("T12");
const tag = runTag();
const mail = (who: string) => `${who}.${tag.toLowerCase()}@uji.simp.local`;
const CODE = `E2E-D-${tag}`;
const BASE = `/akun/proyek/${CODE}`;
const { start, requiredDays } = testCalendar();
const day = requiredDays(1)[0] ?? "";

let db: Db;
let users: string[] = [];
let projectId = "";
let pipeId = "";

test.describe.configure({ mode: "serial" });
test.setTimeout(90_000);

test.beforeAll(async () => {
  test.setTimeout(120_000);
  const admin = serviceClient();
  const seeded = await seedActiveProject(admin, {
    code: CODE,
    name: "Pembangunan Jaringan Pipa Contoh Perumahan Sejahtera",
    start,
    mail,
    people: {
      tl: { name: "Rina Team Leader", role: "team_leader" },
      ani: { name: "Ani Inspector", role: "inspector", pic: true },
      oka: { name: "Oka Owner", role: "owner" },
    },
    items: [
      {
        code: "1",
        description: "Galian tanah biasa sampai kedalaman 2 m",
        unit: "m³",
        volume: 500,
        unit_price: 100_000,
      },
      {
        code: "2",
        description: "Pemasangan pipa HDPE PN 10 diameter 160 mm",
        unit: "m",
        volume: 1000,
        unit_price: 50_000,
      },
    ],
    targets: { 1: 40, 2: 10, 4: 10, 5: 5, 8: 35 },
    officialValue: 111_000_000,
  });
  ({ projectId } = seeded);
  const [dig = "", pipe = ""] = seeded.itemIds;
  pipeId = pipe;
  users = Object.values(seeded.userIds);
  db = await signedInClient(mail("tl"));
  const volumes = [{ [dig]: "250", [pipe]: "100" }, { [pipe]: "60" }] as const;
  for (const [n, volume] of volumes.entries()) {
    for (const [i, date] of requiredDays(n + 1).entries())
      await approveDay(db, projectId, date, i === 0 ? volume : {});
    await sealWeek(
      db,
      projectId,
      n + 1,
      Object.entries(volume).map(([id, daily]) => ({ id, daily })),
    );
  }
});

test.afterAll(async () => {
  const admin = serviceClient();
  await removeProjectFiles(admin, projectId);
  await cleanup(admin, [projectId], users);
});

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

async function shots(page: Page, name: string, widths = [360, 390, 768, 1366]) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: width < 768 ? 800 : 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      ),
    ).toBeLessThanOrEqual(0);
    await page.waitForTimeout(150);
    await page.screenshot({
      path: `${SHOT_DIR}/${name}-${width}.png`,
      fullPage: true,
    });
  }
  await page.setViewportSize({ width: 1366, height: 768 });
}

const panel = (page: Page) => page.getByRole("region", { name: "Dokumen" });

async function excel(page: Page) {
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    panel(page)
      .getByRole("link", { name: /^Unduh Excel/ })
      .click(),
  ]);
  const bytes = readFileSync(await download.path());
  return {
    name: download.suggestedFilename(),
    book: readXlsx(bytes),
    footers: footers(bytes),
  };
}

/** Kaki halaman setiap lembar, urut seperti di berkas. */
function footers(b: Buffer): string[] {
  const out: string[] = [];
  for (let i = 0; b.readUInt32LE(i) === 0x04034b50;) {
    const size = b.readUInt32LE(i + 18);
    const from = i + 30 + b.readUInt16LE(i + 26);
    if (b.toString("utf8", i + 30, from).startsWith("xl/worksheets/sheet"))
      out.push(
        /<oddFooter>(.*?)<\/oddFooter>/.exec(
          inflateRawSync(b.subarray(from, from + size)).toString("utf8"),
        )?.[1] ?? "",
      );
    i = from + size;
  }
  return out;
}

const cells = (book: ReturnType<typeof readXlsx>, sheet: string) =>
  [...book.sheet(sheet).rows.values()]
    .flatMap((r) => [...r.values()])
    .map((v) =>
      v.kind === "text" ? v.text : v.kind === "number" ? v.raw : "",
    );

test("kop belum diisi menahan penerbitan, pratinjau bertanda", async ({
  browser,
}) => {
  const page = await session(browser, "tl");
  await page.goto(`${BASE}/laporan/mingguan/2/rekap`);
  await expect(panel(page)).toContainText("Penerbitan dokumen ditahan");
  await expect(
    panel(page).getByRole("button", { name: /Terbitkan/ }),
  ).toHaveCount(0);
  await shots(page, "minggu-ditahan", [360, 1366]);
  const { name, book } = await excel(page);
  expect(name).toBe(`${CODE}_Mingguan_M02_Pratinjau.xlsx`);
  expect(book.sheetNames).toEqual(["M1", "M2"]);
  expect(cells(book, "M2").join("\n")).toContain("PRATINJAU");

  await panel(page).getByRole("link", { name: "Isi kop dan pejabat" }).click();
  await expect(page).toHaveURL(/dokumen\?jenis=mingguan$/);
  await page.getByRole("button", { name: "Simpan kop dan pejabat" }).click();
  await expect(page.getByText("Kota tanda tangan wajib diisi.")).toBeVisible();
  await shots(page, "kop-kesalahan", [360, 1366]);
});

test("simpan kop untuk semua jenis lalu terbitkan minggu", async ({
  browser,
}) => {
  const page = await session(browser, "tl");
  await page.goto(`${BASE}/dokumen?jenis=mingguan`);
  await page.getByLabel("Nama instansi").fill("Pemerintah Kabupaten Contoh");
  await page
    .getByLabel("Kontraktor", { exact: true })
    .fill("PT Kontraktor Contoh");
  await page.getByLabel("Kota tanda tangan").fill("Kota Contoh");
  await page.getByLabel("Logo instansi").setInputFiles({
    name: "logo.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
      "base64",
    ),
  });
  const people = page.getByRole("group", { name: /^Penanda tangan/ });
  for (let i = 0; i < (await people.count()); i++)
    await people
      .nth(i)
      .getByLabel("Nama", { exact: true })
      .fill(`Pejabat Contoh ${i + 1}`);
  await page
    .getByRole("button", { name: "Geser penanda tangan 2 ke kiri" })
    .click();
  await expect(people.first().getByLabel("Nama", { exact: true })).toHaveValue(
    "Pejabat Contoh 2",
  );
  await page.getByLabel("Terapkan ke semua jenis laporan").check();
  await page.getByRole("button", { name: "Simpan kop dan pejabat" }).click();
  await expect(
    page.getByText("Kop dan pejabat tersimpan untuk semua jenis laporan."),
  ).toBeVisible();
  await expect(page.getByText("Logo sudah tersimpan.")).toBeVisible();
  await shots(page, "kop");

  await page.goto(`${BASE}/laporan/mingguan/2/rekap`);
  await panel(page).getByRole("button", { name: "Terbitkan dokumen" }).click();
  await expect(panel(page).getByText("Terbit R1")).toBeVisible();
  await shots(page, "minggu-terbit");
  const { name, book, footers } = await excel(page);
  expect(name).toBe(`${CODE}_Mingguan_M02_R1.xlsx`);
  // Minggu 1 hanya sumber rumus: kode dan statusnya sendiri, bukan M02 R1.
  expect(footers[0]).toContain("Mingguan • M01 • Belum terbit • Pendukung");
  expect(footers[1]).toContain("Mingguan • M02 • R1");
  expect(footers[1]).not.toContain("Pendukung");
  expect(cells(book, "M1").join("\n")).toContain("BUKAN DOKUMEN RESMI");
  const values = cells(book, "M2");
  expect(values.join("\n")).not.toContain("PRATINJAU");
  expect(values).toContain("Pejabat Contoh 2");
  // Galian 250/500 dan pipa 160/1.000: 25% + 8% = 33%, sama dengan layar.
  await expect(
    page.getByRole("region", { name: "Ringkasan rekap" }),
  ).toContainText("33,00%");
  expect(values.some((v) => Math.abs(Number(v) - 33) < 1e-9)).toBe(true);
});

test("harian dan Time Schedule terbit; PDF terbuka", async ({ browser }) => {
  const page = await session(browser, "tl");
  for (const [path, shot] of [
    [`${BASE}/laporan/${day}`, "harian"],
    [`${BASE}/jadwal`, "jadwal"],
  ] as const) {
    await page.goto(path);
    await panel(page)
      .getByRole("button", { name: "Terbitkan dokumen" })
      .click();
    await expect(panel(page).getByText("Terbit R1")).toBeVisible();
    await shots(page, shot, [360, 1366]);
    const href = await panel(page)
      .getByRole("link", { name: /^Pratinjau/ })
      .getAttribute("href");
    const pdf = await page.request.get(href ?? "");
    expect(pdf.headers()["content-type"]).toBe("application/pdf");
    expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
  }
});

test("kop berubah: revisi beralasan, R1 tetap tersimpan", async ({
  browser,
}) => {
  const page = await session(browser, "tl");
  await page.goto(`${BASE}/dokumen?jenis=mingguan`);
  const first = await page
    .getByRole("link", { name: "Unduh Excel Laporan Minggu 2 R1" })
    .getAttribute("href");
  const bytes = () =>
    Promise.all(
      ["xlsx", "pdf"].map(async (f) =>
        (await page.request.get((first ?? "").replace("xlsx", f))).body(),
      ),
    );
  const issued = await bytes();
  expect(issued.map((b) => b.length > 1000)).toEqual([true, true]);
  await page.getByLabel("Kota tanda tangan").fill("Kota Baru");
  await page.getByRole("button", { name: "Simpan kop dan pejabat" }).click();
  await expect(
    page.getByText("Kop dan pejabat laporan mingguan tersimpan."),
  ).toBeVisible();
  await page.goto(`${BASE}/laporan/mingguan/2/rekap`);
  await panel(page).getByText("Terbitkan ulang").click();
  await panel(page)
    .getByRole("button", { name: "Terbitkan dokumen R2" })
    .click();
  await expect(
    page.getByText("Tulis alasan 3 sampai 500 karakter."),
  ).toBeVisible();
  await page.getByLabel("Alasan revisi dokumen").fill("Kota tanda tangan");
  await panel(page)
    .getByRole("button", { name: "Terbitkan dokumen R2" })
    .click();
  await expect(panel(page).getByText("Terbit R2")).toBeVisible();
  await page.goto(`${BASE}/dokumen?jenis=mingguan`);
  const archive = page.getByRole("list", { name: "Dokumen terbit" });
  await expect(archive.getByRole("listitem")).toHaveCount(2);
  await expect(archive).toContainText("Sudah diganti");
  // Byte demi byte sama setelah kop berubah dan R2 terbit.
  const kept = await bytes();
  expect(kept.map((b, i) => b.equals(issued[i] ?? Buffer.alloc(0)))).toEqual([
    true,
    true,
  ]);
  await shots(page, "arsip", [360, 1366]);
});

test("Inspector melihat pratinjau tanpa menerbitkan", async ({ browser }) => {
  const page = await session(browser, "ani");
  await page.goto(`${BASE}/laporan/mingguan/1/rekap`);
  await expect(
    panel(page).getByRole("link", { name: /^Unduh PDF/ }),
  ).toBeVisible();
  await expect(
    panel(page).getByRole("button", { name: /Terbitkan/ }),
  ).toHaveCount(0);
  await page.goto(`${BASE}/dokumen`);
  await expect(
    page.getByRole("button", { name: "Simpan kop dan pejabat" }),
  ).toHaveCount(0);
});

test("Owner hanya menerima berkas terbit dan lampiran", async ({ browser }) => {
  const page = await session(browser, "oka");
  await page.goto(`${BASE}/laporan/mingguan/1/rekap`);
  await expect(panel(page)).toContainText("belum diterbitkan");
  // Alamat pratinjau yang dibuka langsung ditolak untuk semua jenis.
  const pending = requiredDays(3)[0] ?? "";
  const draft = await db.rpc("open_daily_report", {
    p_project: projectId,
    p_date: pending,
  });
  expect(draft.error).toBeNull();
  for (const path of [
    `harian/${day}`,
    `harian/${pending}`,
    "mingguan/1",
    "mingguan/2",
    "bulanan/1",
    "jadwal/terkini",
    `arsip/${crypto.randomUUID()}`,
  ])
    for (const format of ["pdf", "xlsx"]) {
      const res = await page.request.get(
        `${BASE}/dokumen/${path}?format=${format}`,
      );
      expect([403, 404], path).toContain(res.status());
      expect(res.headers()["content-type"]).toContain("text/plain");
    }
  const empty = await page.request.get(
    `${BASE}/dokumen/lampiran?dari=${pending}&sampai=${pending}&format=xlsx`,
  );
  const book = readXlsx(await empty.body());
  expect(book.sheetNames).toHaveLength(4);
  for (const sheet of book.sheetNames)
    expect(cells(book, sheet)).toContain("Tidak ada data pada periode ini.");
  await page.goto(`${BASE}/laporan/${day}`);
  await expect(panel(page).getByText("Terbit R1")).toBeVisible();
  const { name } = await excel(page);
  expect(name).toBe(`${CODE}_Harian_${day}_R1.xlsx`);

  await page.goto(`${BASE}/dokumen?jenis=mingguan`);
  await expect(page.getByText("Kota tanda tangan")).toHaveCount(0);
  await page.getByLabel("Dari tanggal").fill(day);
  await page.getByLabel("Sampai tanggal").fill(day);
  await shots(page, "owner-dokumen");
  const pdf = await page
    .getByRole("link", { name: "Unduh PDF Lampiran" })
    .getAttribute("href");
  const file = await page.request.get(pdf ?? "");
  expect(file.status()).toBe(200);
  expect((await file.body()).subarray(0, 5).toString()).toBe("%PDF-");
});

test("hasil ukur disahkan ulang: Time Schedule lama dikenali dan diganti", async ({
  browser,
}) => {
  const page = await session(browser, "tl");
  await page.goto(`${BASE}/dokumen?jenis=jadwal`);
  const link = await page
    .getByRole("link", { name: /^Unduh Excel Time Schedule.* R1$/ })
    .getAttribute("href");
  const bytes = () =>
    Promise.all(
      ["xlsx", "pdf"].map(async (f) =>
        (await page.request.get((link ?? "").replace("xlsx", f))).body(),
      ),
    );
  const issued = await bytes();
  expect(issued.map((b) => b.length > 1000)).toEqual([true, true]);
  const has = (book: ReturnType<typeof readXlsx>, percent: number) =>
    cells(book, "TS").some((v) => Math.abs(Number(v) - percent) < 1e-9);
  expect(has(readXlsx(issued[0] ?? Buffer.alloc(0)), 33)).toBe(true);

  // Halaman dibuka sebelum koreksi, lalu dipakai menerbitkan sesudahnya.
  await page.goto(`${BASE}/jadwal`);
  await expect(panel(page).getByText("Terbit R1")).toBeVisible();
  await panel(page).getByText("Terbitkan ulang").click();
  await sealWeek(
    db,
    projectId,
    2,
    [{ id: pipeId, daily: "60", measured: "50", reason: "Ukur ulang" }],
    "Koreksi hasil ukur",
  );
  const reason = page.getByLabel("Alasan revisi dokumen");
  const publish = panel(page).getByRole("button", {
    name: "Terbitkan dokumen R2",
  });
  await reason.fill("Koreksi hasil ukur minggu 2");
  await publish.click();
  await expect(
    panel(page).getByText("Data dokumen baru saja berubah."),
  ).toBeVisible();

  await page.reload();
  await expect(panel(page).getByText("R1 memakai data lama")).toBeVisible();
  // Galian 250/500 dan pipa 150/1.000: 25% + 7,5% = 32,5%.
  const [preview] = await Promise.all([
    page.waitForEvent("download"),
    panel(page)
      .getByRole("link", { name: /^Unduh Excel.*pratinjau$/i })
      .click(),
  ]);
  const draft = readXlsx(readFileSync(await preview.path()));
  expect(has(draft, 32.5)).toBe(true);
  expect(has(draft, 33)).toBe(false);

  await reason.fill("Koreksi hasil ukur minggu 2");
  await publish.click();
  await expect(panel(page).getByText("Terbit R2")).toBeVisible();
  const { name, book } = await excel(page);
  expect(name).toBe(`${CODE}_TimeSchedule_TS02_R2.xlsx`);
  expect(has(book, 32.5)).toBe(true);
  const kept = await bytes();
  expect(kept.map((b, i) => b.equals(issued[i] ?? Buffer.alloc(0)))).toEqual([
    true,
    true,
  ]);
});
