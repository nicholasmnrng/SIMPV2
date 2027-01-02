import { loadEnvConfig } from "@next/env";
import { expect, type Page, test } from "@playwright/test";
import {
  approveDay,
  cleanup,
  removeProjectFiles,
  runTag,
  seedActiveProject,
  serviceClient,
  signedInClient,
  TEST_PASSWORD,
  testCalendar,
} from "../src/shared/supabase/test-support";
import { shotDir } from "./shots";

/** T15: tombol Kembali/Maju dan formulir biasa tidak membuang isian (UX-01, U10). */
loadEnvConfig(process.cwd());
const SHOT_DIR = shotDir("T15");
const tag = runTag();
const mail = (who: string) => `${who}.${tag.toLowerCase()}@uji.simp.local`;
const CODE = `E2E-G-${tag}`;
const BASE = `/akun/proyek/${CODE}`;
const { start, requiredDays } = testCalendar();
const DAY = requiredDays(1)[0] ?? "";
let projectId = "";
let users: string[] = [];

test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 1366, height: 768 } });

test.beforeAll(async () => {
  const seeded = await seedActiveProject(serviceClient(), {
    code: CODE,
    name: "Jaringan Pipa Pengaman Isian",
    start,
    mail,
    people: {
      tl: { name: "Rina Team Leader", role: "team_leader" },
      ani: { name: "Ani Inspector", role: "inspector", pic: true },
    },
    items: [
      {
        code: "1",
        description: "Pemasangan pipa",
        unit: "m",
        volume: 1000,
        unit_price: 50_000,
      },
    ],
  });
  projectId = seeded.projectId;
  users = Object.values(seeded.userIds);
  await approveDay(await signedInClient(mail("tl")), projectId, DAY, {
    [seeded.itemIds[0] ?? ""]: "10",
  });
});

test.afterAll(async () => {
  const admin = serviceClient();
  await removeProjectFiles(admin, projectId);
  await cleanup(admin, [projectId], users);
});

async function signIn(page: Page, who: string) {
  await page.goto("/masuk");
  await page.getByLabel("Email").fill(mail(who));
  await page.getByLabel("Kata sandi").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Masuk" }).click();
  await expect(page).toHaveURL(/\/akun$/);
}

/** Catat pertanyaan; jawabannya dapat diganti di tengah tes. */
function watch(page: Page) {
  const seen = { asked: [] as string[], accept: false };
  page.on("dialog", (d) => {
    seen.asked.push(d.type());
    void (seen.accept ? d.accept() : d.dismiss());
  });
  return seen;
}

const reason = (page: Page) =>
  page
    .getByRole("region", { name: "PIC proyek" })
    .getByLabel("Alasan pergantian");

test("tombol Kembali: ditolak tetap di halaman, diterima kembali", async ({
  page,
}) => {
  await signIn(page, "tl");
  const seen = watch(page);
  await page.getByRole("link", { name: `Kelola tim ${CODE}` }).click();
  await expect(page).toHaveURL(new RegExp(`${BASE}$`));
  await reason(page).fill("Ani cuti");

  await page.evaluate(() => window.history.back());
  await expect.poll(() => seen.asked).toEqual(["confirm"]);
  await expect(page).toHaveURL(new RegExp(`${BASE}$`));
  await expect(reason(page)).toHaveValue("Ani cuti");
  await page.screenshot({ path: `${SHOT_DIR}/kembali-ditolak-1366.png` });

  // Menolak sekali tidak mematikan pengaman.
  await page.evaluate(() => window.history.back());
  await expect.poll(() => seen.asked).toHaveLength(2);
  await expect(reason(page)).toHaveValue("Ani cuti");

  seen.accept = true;
  await page.evaluate(() => window.history.back());
  await expect(page).toHaveURL(/\/akun$/);
  await expect(
    page.getByRole("heading", { name: "Rina Team Leader" }),
  ).toBeVisible();
  expect(seen.asked).toHaveLength(3);
});

test("tombol Maju dan lompatan riwayat kembali ke entri semula", async ({
  page,
}) => {
  await signIn(page, "tl");
  const seen = watch(page);
  await page.getByRole("link", { name: `Kelola tim ${CODE}` }).click();
  await expect(page).toHaveURL(new RegExp(`${BASE}$`));
  await page.locator(`a[href="${BASE}/kontrak"]`).first().click();
  await expect(page).not.toHaveURL(new RegExp(`${BASE}$`));
  const ahead = page.url();
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`${BASE}$`));
  expect(seen.asked).toEqual([]);

  await reason(page).fill("Ani cuti");
  await page.evaluate(() => window.history.forward());
  await expect.poll(() => seen.asked).toEqual(["confirm"]);
  await expect(page).toHaveURL(new RegExp(`${BASE}$`));
  await expect(reason(page)).toHaveValue("Ani cuti");
  seen.accept = true;
  await page.evaluate(() => window.history.forward());
  await expect(page).toHaveURL(ahead);
});

test("formulir biasa: tautan dan muat ulang bertanya, juga setelah ditolak server", async ({
  page,
}) => {
  await signIn(page, "tl");
  const seen = watch(page);
  await page.getByRole("link", { name: `Kelola tim ${CODE}` }).click();
  // Belum diubah: langsung pindah.
  await page.getByRole("link", { name: "Proyek saya" }).first().click();
  await expect(page).toHaveURL(/\/akun$/);
  expect(seen.asked).toEqual([]);

  await page.getByRole("link", { name: `Kelola tim ${CODE}` }).click();
  const role = page
    .getByRole("region", { name: "Tambah anggota" })
    .getByLabel("Peran");
  await role.selectOption("engineer");
  await page.getByRole("link", { name: "Proyek saya" }).first().click();
  await expect.poll(() => seen.asked).toEqual(["confirm"]);
  await expect(role).toHaveValue("engineer");
  await page.evaluate(() => window.location.reload());
  await expect.poll(() => seen.asked).toEqual(["confirm", "beforeunload"]);
  await expect(role).toHaveValue("engineer");
  await role.selectOption("inspector");

  // Ditolak server: isian dianggap belum tersimpan walau sama dengan bawaannya.
  await reason(page).fill("Ani cuti");
  await page.getByRole("button", { name: "Ganti PIC" }).click();
  await expect(page.getByRole("button", { name: "Ganti PIC" })).toBeEnabled();
  await expect(reason(page)).toHaveValue("Ani cuti");
  await page.getByRole("link", { name: "Proyek saya" }).first().click();
  await expect.poll(() => seen.asked).toHaveLength(3);
  seen.accept = true;
  await page.getByRole("link", { name: "Proyek saya" }).first().click();
  await expect(page).toHaveURL(/\/akun$/);
});

test("alasan keputusan di dialog ikut dijaga; laporan tersimpan otomatis tanpa bertanya", async ({
  page,
}) => {
  await signIn(page, "tl");
  const seen = watch(page);
  await page.getByRole("link", { name: `Kelola tim ${CODE}` }).click();
  await page.locator(`a[href="${BASE}/laporan"]`).first().click();
  await expect(page).toHaveURL(new RegExp(`${BASE}/laporan$`));
  const day = page.locator(`a[href="${BASE}/laporan/${DAY}"]`).first();
  await expect(async () => {
    if (!(await day.isVisible()))
      await page.getByRole("link", { name: /^Sebelumnya/ }).click();
    await expect(day).toBeVisible({ timeout: 1500 });
  }).toPass();
  const list = page.url();
  await day.click();
  await page.getByRole("button", { name: "Buka revisi" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("Volume dikoreksi");
  await page.evaluate(() => window.history.back());
  await expect.poll(() => seen.asked).toHaveLength(1);
  await expect(page.getByRole("dialog").getByRole("textbox")).toHaveValue(
    "Volume dikoreksi",
  );
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Buka revisi" })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const notes = page.getByLabel(/^Catatan untuk Team Leader/);
  await notes.fill("Dikirim saat tombol Kembali ditekan");
  await page.evaluate(() => window.history.back());
  await expect(page).toHaveURL(list);
  expect(seen.asked).toEqual(["confirm"]);
  await page.goto(`${BASE}/laporan/${DAY}`);
  await expect(notes).toHaveValue("Dikirim saat tombol Kembali ditekan");
});
