import { createServer, request as forward, type Server } from "node:http";
import { loadEnvConfig } from "@next/env";
import { type Browser, expect, type Page, test } from "@playwright/test";
import {
  cleanup,
  runTag,
  seedActiveProject,
  serviceClient,
  TEST_PASSWORD,
  wibDate,
} from "../src/shared/supabase/test-support";
import { shotDir } from "./shots";

/** T13: PWA, koneksi terputus, pembaruan dan notifikasi (LH-12, U10). */
loadEnvConfig(process.cwd());
const SHOT_DIR = shotDir("T13");
const tag = runTag();
const mail = (who: string) => `${who}.${tag.toLowerCase()}@uji.simp.local`;
const CODE = `E2E-P-${tag}`;
const OTHER = `E2E-Q-${tag}`;
const TODAY = wibDate();
const LIST = `/akun/proyek/${CODE}/laporan`;
const DAY = `${LIST}/${TODAY}`;
const PHONE = { width: 360, height: 800 };
const projects: string[] = [];
const users: string[] = [];
let ani: Page;
/** Versi service worker yang ditiru; kosong = sesuai build yang berjalan. */
let nextBuild = "";
let gateway: Server;
let gatewayUrl = "";
let tl: Page;

test.describe.configure({ mode: "serial" });

/**
 * Perantara di depan aplikasi. Peramban memeriksa service worker di luar jalur
 * yang dapat dicegat Playwright, jadi build berikutnya ditiru dari sisi server.
 */
async function openGateway(target: string) {
  gateway = createServer((req, res) => {
    const up = forward(
      new URL(req.url ?? "/", target),
      {
        method: req.method,
        // Tanpa kompresi agar isi service worker dapat diganti.
        headers: { ...req.headers, "accept-encoding": "identity" },
      },
      (from) => {
        if (req.url !== "/sw.js" || !nextBuild) {
          res.writeHead(from.statusCode ?? 502, from.headers);
          from.pipe(res);
          return;
        }
        let body = "";
        from.setEncoding("utf8");
        from.on("data", (part: string) => (body += part));
        from.on("end", () => {
          res.writeHead(200, { "Content-Type": "text/javascript" });
          res.end(
            body.replace(
              /const BUILD = "[^"]+"/,
              `const BUILD = "${nextBuild}"`,
            ),
          );
        });
      },
    );
    up.on("error", () => res.destroy());
    req.pipe(up);
  });
  await new Promise<void>((done) => gateway.listen(0, "localhost", done));
  const address = gateway.address();
  if (!address || typeof address === "string")
    throw new Error("port perantara");
  gatewayUrl = `http://localhost:${address.port}`;
}

async function signIn(page: Page, who: string) {
  await page.goto("/masuk");
  await page.getByLabel("Email").fill(mail(who));
  await page.getByLabel("Kata sandi").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Masuk" }).click();
  await expect(page).toHaveURL(/\/akun$/);
}

async function session(
  browser: Browser,
  who: string,
  baseURL?: string,
): Promise<Page> {
  const context = await browser.newContext({
    ...(baseURL ? { baseURL } : {}),
    viewport: PHONE,
    locale: "id-ID",
    timezoneId: "Asia/Jakarta",
    serviceWorkers: "allow",
  });
  const page = await context.newPage();
  await signIn(page, who);
  return page;
}

const status = (page: Page) =>
  page.getByRole("region", { name: "Aksi laporan" });
const saved = (page: Page) =>
  expect(status(page)).toContainText(/Tersimpan pukul/, { timeout: 15_000 });
const bell = (page: Page) => page.getByRole("link", { name: /^Notifikasi/ });
const notes = (page: Page) => page.locator("#catatan");
/** Bagian Catatan tertutup saat halaman baru dibuka. */
async function openNotes(page: Page) {
  await saved(page);
  if (!(await notes(page).isVisible()))
    await page.getByRole("button", { name: /^Catatan/ }).click();
  await expect(notes(page)).toBeVisible();
}

const item = {
  code: "1",
  description: "Galian tanah",
  unit: "m",
  volume: 1000,
  unit_price: 50_000,
};

test.beforeAll(async ({ browser, baseURL }) => {
  if (!baseURL) throw new Error("baseURL belum diatur");
  await openGateway(baseURL);
  const db = serviceClient();
  const start = wibDate(-3);
  const main = await seedActiveProject(db, {
    code: CODE,
    name: "Jaringan Pipa Notifikasi Uji",
    start,
    mail,
    people: {
      tl: { name: "Rina Team Leader", role: "team_leader" },
      ani: { name: "Ani Inspector", role: "inspector", pic: true },
      oka: { name: "Oka Owner", role: "owner" },
    },
    items: [item],
  });
  projects.push(main.projectId);
  users.push(...Object.values(main.userIds));
  const other = await seedActiveProject(db, {
    code: OTHER,
    name: "Proyek Lain Uji",
    start,
    // Akun aktivasi dibuat per proyek, jadi emailnya harus berbeda.
    mail: (who) => mail(who === "aktivasi" ? "aktivasi2" : who),
    people: {
      tl2: { name: "Tio Team Leader", role: "team_leader" },
      budi: { name: "Budi Inspector", role: "inspector", pic: true },
    },
    items: [item],
  });
  projects.push(other.projectId);
  users.push(...Object.values(other.userIds));
  ani = await session(browser, "ani", gatewayUrl);
  tl = await session(browser, "tl");
});

test.afterAll(async () => {
  for (const p of [ani, tl]) await p?.context().close();
  gateway?.closeAllConnections();
  gateway?.close();
  await cleanup(serviceClient(), projects, users);
});

test("LH-12: PIC melihat laporan belum diisi miliknya, hanya proyeknya", async () => {
  await expect(bell(ani)).toHaveAccessibleName(/\d+ perlu ditindaklanjuti/);
  await expect(bell(tl)).toHaveAccessibleName("Notifikasi");
  await bell(ani).click();
  await expect(
    ani.getByRole("heading", { name: /Jaringan Pipa/ }),
  ).toBeVisible();
  await expect(ani.getByText("Proyek Lain Uji")).toHaveCount(0);
  await ani.screenshot({ path: `${SHOT_DIR}/notifikasi-pic-360.png` });
  await ani
    .getByRole("link", { name: /Belum diisi/ })
    .last()
    .click();
  await expect(ani).toHaveURL(new RegExp(`${LIST}/`));
});

test("U10: isian bertahan saat koneksi putus dan tersimpan setelah tersambung", async () => {
  await ani.goto(LIST);
  await ani.getByRole("button", { name: "Laporan Hari Ini" }).click();
  await expect(ani).toHaveURL(new RegExp(`${DAY}$`));
  await openNotes(ani);
  await ani.context().setOffline(true);
  await expect(ani.getByText(/Koneksi terputus/)).toBeVisible();
  await notes(ani).fill("Isian saat koneksi putus");
  await expect(status(ani)).toContainText("Belum tersimpan");
  await ani.screenshot({ path: `${SHOT_DIR}/koneksi-putus-360.png` });

  // Meninggalkan halaman diminta konfirmasi; menolak berarti isian tetap ada.
  // Dialog dijawab lewat pendengar karena klik menunggu sampai dialog tertutup.
  const asked: string[] = [];
  ani.once("dialog", (d) => {
    asked.push(d.message());
    void d.dismiss();
  });
  await ani.getByRole("link", { name: "Laporan harian" }).first().click();
  await expect.poll(() => asked).toHaveLength(1);
  expect(asked[0]).toContain("belum tersimpan");
  await expect(notes(ani)).toHaveValue("Isian saat koneksi putus");

  await ani.context().setOffline(false);
  await expect(ani.getByText(/Koneksi terputus/)).toHaveCount(0);
  await saved(ani);
  await ani.reload();
  await openNotes(ani);
  await expect(notes(ani)).toHaveValue("Isian saat koneksi putus");
});

test("UX-01: pindah halaman menunggu isian tersimpan tanpa bertanya", async () => {
  await notes(ani).fill("Disimpan sebelum pindah");
  await ani.getByRole("link", { name: "Laporan harian" }).first().click();
  await expect(ani).toHaveURL(new RegExp(`${LIST}$`));
  await ani.goto(DAY);
  await openNotes(ani);
  await expect(notes(ani)).toHaveValue("Disimpan sebelum pindah");
});

test("Cache hanya berisi aset statis publik; tanpa koneksi tampil halaman umum", async () => {
  await ani.evaluate(() => navigator.serviceWorker.ready);
  await ani.goto("/akun");
  await ani.goto(DAY);
  await saved(ani);
  const cached = () =>
    ani.evaluate(async () => {
      const urls: string[] = [];
      for (const name of await caches.keys())
        for (const r of await (await caches.open(name)).keys())
          urls.push(new URL(r.url).pathname);
      return urls;
    });
  await expect.poll(async () => (await cached()).length).toBeGreaterThan(3);
  for (const path of await cached())
    expect(path).toMatch(/^\/(_next\/static\/|icons\/|offline\.html$)/);

  // Mulai ulang tanpa koneksi, lalu tersambung kembali dengan sesi yang sama.
  const context = ani.context();
  await ani.close();
  await context.setOffline(true);
  ani = await context.newPage();
  await ani.goto("/");
  await expect(
    ani.getByRole("heading", { name: "Tidak ada koneksi" }),
  ).toBeVisible();
  await expect(ani.getByText("Jaringan Pipa")).toHaveCount(0);
  await ani.screenshot({ path: `${SHOT_DIR}/tanpa-koneksi-360.png` });
  await context.setOffline(false);
  await expect(ani).toHaveURL(/\/akun$/);
  await expect(
    ani.getByRole("heading", { name: "Ani Inspector" }),
  ).toBeVisible();
});

test("Pembaruan ditahan sampai isian tersimpan, lalu memuat versi baru", async () => {
  await ani.goto(DAY);
  await openNotes(ani);
  nextBuild = "versi-uji";
  await ani.evaluate(async () => {
    await (await navigator.serviceWorker.ready).update();
  });
  const banner = ani.getByRole("region", { name: "Pembaruan aplikasi" });
  await expect(banner).toContainText("Versi baru SIMP tersedia");

  await ani.context().setOffline(true);
  await notes(ani).fill("Isian menjelang pembaruan");
  await expect(status(ani)).toContainText("Belum tersimpan");
  await banner.getByRole("button", { name: "Perbarui" }).click();
  await expect(banner).toContainText("Pembaruan ditunda");
  await expect(notes(ani)).toHaveValue("Isian menjelang pembaruan");
  await ani.screenshot({ path: `${SHOT_DIR}/pembaruan-ditunda-360.png` });

  await ani.context().setOffline(false);
  await saved(ani);
  const loaded = ani.waitForEvent("load");
  await banner.getByRole("button", { name: "Perbarui" }).click();
  await loaded;
  await openNotes(ani);
  await expect(notes(ani)).toHaveValue("Isian menjelang pembaruan");
  await expect
    .poll(() =>
      ani.evaluate(async () =>
        (await caches.keys()).includes("simp-statis-versi-uji"),
      ),
    )
    .toBe(true);
});

test("LH-12: antrean dan permintaan revisi muncul lalu hilang setelah ditangani", async () => {
  const before = async (page: Page) => {
    await page.goto("/akun/notifikasi");
    await expect(
      page.getByRole("heading", { name: "Notifikasi", exact: true }),
    ).toBeVisible();
  };
  // Laporan nihil dikirim oleh PIC.
  await ani.goto(DAY);
  await ani.locator('label[for="kondisi-tidak-ada-kegiatan"]').click();
  await ani
    .getByLabel(/Alasan/)
    .first()
    .fill("Lokasi tergenang");
  for (const p of ["pagi", "siang", "sore"])
    await ani.locator(`label[for="cuaca-${p}-baik"]`).click();
  await ani.locator('label[for="material-tidak"]').click();
  await ani.locator('label[for="masalah-tidak"]').click();
  await saved(ani);
  await ani.getByRole("button", { name: "Preview Laporan" }).click();
  await ani.getByRole("button", { name: "Kirim laporan" }).click();
  await expect(
    ani.getByRole("status").filter({ hasText: "Menunggu persetujuan" }).first(),
  ).toBeVisible();

  await before(tl);
  await expect(bell(tl)).toHaveAccessibleName(/1 perlu ditindaklanjuti/);
  await tl.getByRole("link", { name: /Menunggu persetujuan/ }).click();
  await expect(tl).toHaveURL(new RegExp(`${DAY}$`));
  await tl.getByRole("button", { name: "Minta revisi" }).click();
  await tl.getByRole("dialog").getByRole("textbox").fill("Lengkapi alasan");
  await tl
    .getByRole("dialog")
    .getByRole("button", { name: "Kirim permintaan" })
    .click();
  await expect(bell(tl)).toHaveAccessibleName("Notifikasi");
  await before(tl);
  await expect(
    tl.getByText("Tidak ada yang perlu ditindaklanjuti."),
  ).toBeVisible();

  await before(ani);
  const revise = ani.getByRole("link", {
    name: /Perlu revisi.*Lengkapi alasan/s,
  });
  await expect(revise).toBeVisible();
  await revise.click();
  await expect(ani).toHaveURL(new RegExp(`${DAY}$`));
  await ani.getByRole("button", { name: "Preview Laporan" }).click();
  await ani.getByRole("button", { name: /^Kirim/ }).click();
  await expect(
    ani.getByRole("status").filter({ hasText: "Menunggu persetujuan" }).first(),
  ).toBeVisible();
  await before(ani);
  await expect(ani.getByText(/Perlu revisi/)).toHaveCount(0);
});

test("U10: Owner dan akun lain tidak menerima notifikasi proyek ini", async ({
  browser,
}) => {
  const oka = await session(browser, "oka");
  await oka.goto("/akun/notifikasi");
  await expect(
    oka.getByText("Tidak ada yang perlu ditindaklanjuti."),
  ).toBeVisible();
  await expect(bell(oka)).toHaveCount(0);
  const res = await oka.request.get("/akun/notifikasi/jumlah");
  expect(res.headers()["cache-control"]).toContain("no-store");
  expect(await res.json()).toMatchObject({ count: null });
  await oka.context().close();

  const tl2 = await session(browser, "tl2");
  await tl2.goto("/akun/notifikasi");
  await expect(
    tl2.getByText("Tidak ada yang perlu ditindaklanjuti."),
  ).toBeVisible();
  await tl2.context().close();
});

test("Isian akun lama tidak tercatat atas nama akun baru di tab lain", async () => {
  await ani.goto(`${LIST}/${wibDate(-1)}`);
  await ani.getByRole("button", { name: "Buat laporan" }).click();
  await openNotes(ani);
  const second = await ani.context().newPage();
  await second.goto("/akun");
  await second.getByRole("button", { name: "Keluar" }).click();
  await expect(second).toHaveURL(/\/masuk$/);
  await second.getByLabel("Email").fill(mail("tl"));
  await second.getByLabel("Kata sandi").fill(TEST_PASSWORD);
  await second.getByRole("button", { name: "Masuk" }).click();
  await expect(
    second.getByRole("heading", { name: "Rina Team Leader" }),
  ).toBeVisible();
  await notes(ani).fill("Milik Ani");
  await expect(status(ani)).toContainText(
    "Akun di perangkat ini sudah berganti",
  );
  await expect(notes(ani)).toHaveValue("Milik Ani");
});
