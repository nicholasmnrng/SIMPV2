import { loadEnvConfig } from "@next/env";
import { expect, test } from "@playwright/test";
import {
  addMember,
  cleanup,
  createProject,
  createUser,
  runTag,
  serviceClient,
  TEST_PASSWORD,
  wibDate,
} from "../src/shared/supabase/test-support";
import { shotDir } from "./shots";

/** T02: masuk/keluar dengan Supabase Auth lokal dan daftar proyek sesuai RLS. */
loadEnvConfig(process.cwd());
const SHOT_DIR = shotDir("T02");

const tag = runTag();
const email = `tl.${tag.toLowerCase()}@uji.simp.local`;
const ownerEmail = `owner.${tag.toLowerCase()}@uji.simp.local`;
const ids: string[] = [];
const projects: string[] = [];

test.beforeAll(async () => {
  const db = serviceClient();
  const tl = await createUser(db, email, "Rina Team Leader");
  const owner = await createUser(db, ownerEmail, "Bagus Owner");
  ids.push(tl, owner);
  const a = await createProject(db, `E2E-A-${tag}`, "Jaringan Pipa Uji A");
  const b = await createProject(db, `E2E-B-${tag}`, "Gedung Uji B");
  projects.push(a, b);
  const from = wibDate(-7);
  await addMember(db, {
    project_id: a,
    user_id: tl,
    role: "team_leader",
    active_from: from,
  });
  await addMember(db, {
    project_id: b,
    user_id: tl,
    role: "team_leader",
    active_from: from,
  });
  await addMember(db, {
    project_id: a,
    user_id: owner,
    role: "owner",
    active_from: from,
  });
});

test.afterAll(async () => {
  await cleanup(serviceClient(), projects, ids);
});

async function signIn(page: import("@playwright/test").Page, who: string) {
  await page.goto("/masuk");
  await page.getByLabel("Email").fill(who);
  await page.getByLabel("Kata sandi").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Masuk" }).click();
  await expect(page).toHaveURL(/\/akun$/);
}

for (const vp of [
  { name: "360", width: 360, height: 800 },
  { name: "1366", width: 1366, height: 768 },
]) {
  test.describe(`masuk dan keluar ${vp.name}px`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test("validasi, kata sandi salah, masuk, muat ulang dan keluar", async ({
      page,
    }) => {
      // Halaman akun tertutup sebelum masuk.
      await page.goto("/akun");
      await expect(page).toHaveURL(/\/masuk$/);

      await page.getByRole("button", { name: "Masuk" }).click();
      await expect(page.getByText("Isi email.")).toBeVisible();
      await expect(page.getByLabel("Email")).toHaveAttribute(
        "aria-invalid",
        "true",
      );

      await page.getByLabel("Email").fill(email);
      await page.getByLabel("Kata sandi").fill("salah-sekali");
      await page.getByRole("button", { name: "Masuk" }).click();
      // Pesan form (role=alert); pengumum rute Next juga ber-role alert namun kosong.
      await expect(
        page
          .getByRole("alert")
          .filter({ hasText: "Email atau kata sandi salah." }),
      ).toHaveText("Email atau kata sandi salah.");
      await expect(page.getByLabel("Email")).toHaveValue(email);
      await page.screenshot({ path: `${SHOT_DIR}/masuk-salah-${vp.name}.png` });

      await page.getByLabel("Kata sandi").fill(TEST_PASSWORD);
      await page.getByRole("button", { name: "Masuk" }).click();
      await expect(page).toHaveURL(/\/akun$/);
      await expect(
        page.getByRole("heading", { name: "Rina Team Leader" }),
      ).toBeVisible();
      const list = page.getByRole("region", { name: "Proyek saya" });
      await expect(list.getByRole("listitem")).toHaveCount(2);
      await expect(list).toContainText(`E2E-A-${tag} • Team Leader`);

      // Sesi bertahan saat dimuat ulang; /masuk mengarahkan kembali ke akun.
      await page.reload();
      await expect(
        page.getByRole("heading", { name: "Rina Team Leader" }),
      ).toBeVisible();
      await page.goto("/masuk");
      await expect(page).toHaveURL(/\/akun$/);
      await expect(
        page.getByRole("region", { name: "Proyek saya" }).getByRole("listitem"),
      ).toHaveCount(2);
      await page.screenshot({ path: `${SHOT_DIR}/akun-${vp.name}.png` });

      await page.getByRole("button", { name: "Keluar" }).click();
      await expect(page).toHaveURL(/\/masuk$/);
      await page.goto("/akun");
      await expect(page).toHaveURL(/\/masuk$/);
      const cookies = await page.context().cookies();
      expect(cookies.filter((c) => c.name.includes("auth-token"))).toEqual([]);
    });
  });
}

test.describe("akses per proyek setelah masuk", () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  test("Owner hanya melihat proyek yang ditugaskan", async ({ page }) => {
    await signIn(page, ownerEmail);
    const list = page.getByRole("region", { name: "Proyek saya" });
    await expect(list.getByRole("listitem")).toHaveCount(1);
    await expect(list).toContainText(`E2E-A-${tag} • Owner`);
    await expect(list).not.toContainText(`E2E-B-${tag}`);
    await page.screenshot({ path: `${SHOT_DIR}/akun-owner-1366.png` });
  });

  test("halaman prototipe simulasi T01 tetap terbuka tanpa masuk", async ({
    page,
  }) => {
    await page.goto("/proyek/spam-zona-timur");
    await expect(
      page.getByRole("region", { name: "Ringkasan progres" }),
    ).toBeVisible();
  });
});
