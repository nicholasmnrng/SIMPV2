import { loadEnvConfig } from "@next/env";
import { expect, type Page, test } from "@playwright/test";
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

/**
 * Regresi T06: isian yang diketik sebelum halaman aktif (HP lambat) harus ikut
 * tersimpan, atau isiannya belum dapat diketik. Tidak boleh hilang diam-diam.
 */
loadEnvConfig(process.cwd());
const tag = runTag();
const mail = (who: string) => `${who}.${tag.toLowerCase()}@uji.simp.local`;
const CODE = `E2E-H-${tag}`;
const ids: Record<string, string> = {};
let projectId = "";

test.beforeAll(async () => {
  const db = serviceClient();
  for (const [key, name] of [
    ["adm", "Admin Lambat"],
    ["ani", "Ani Inspector"],
    ["budi", "Budi Inspector"],
    ["cici", "Cici Inspector"],
  ] as const)
    ids[key] = await createUser(db, mail(key), name);
  await db.from("profiles").update({ is_admin: true }).eq("id", ids.adm!);
  projectId = await createProject(db, CODE, "Proyek Koneksi Lambat");
  await addMember(db, {
    project_id: projectId,
    user_id: ids.ani!,
    role: "inspector",
    is_pic: true,
    active_from: wibDate(-14),
  });
});

test.afterAll(async () => {
  await cleanup(serviceClient(), [projectId], Object.values(ids));
});

/** Buka halaman dengan JavaScript tertahan; kembalikan fungsi pelepasnya. */
async function openSlow(page: Page, path: string) {
  let release = () => {};
  const gate = new Promise<void>((r) => (release = r));
  await page.route(/\.js(\?|$)/, async (route) => {
    await gate;
    await route.continue();
  });
  await page.goto(path, { waitUntil: "commit" });
  return async () => {
    release();
    await page.waitForLoadState("networkidle");
  };
}

test.beforeEach(async ({ page }) => {
  await page.goto("/masuk");
  await page.getByLabel("Email").fill(mail("adm"));
  await page.getByLabel("Kata sandi").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Masuk" }).click();
  await expect(page).toHaveURL(/\/akun$/);
});

test("identitas kontrak: isian sebelum halaman aktif ikut tersimpan", async ({
  page,
}) => {
  const activate = await openSlow(page, `/akun/proyek/${CODE}/kontrak`);
  await page.getByLabel("Lokasi").fill("Kabupaten Uji");
  await page.getByLabel("Tanggal mulai").fill("2027-01-04");
  await activate();
  await expect(page.getByLabel("Lokasi")).toHaveValue("Kabupaten Uji");
  await page.getByRole("button", { name: "Simpan identitas" }).click();
  await expect
    .poll(async () => {
      const db = serviceClient();
      const c = await db
        .from("contracts")
        .select("location, contract_versions(start_date)")
        .eq("project_id", projectId)
        .single();
      return [c.data?.location, c.data?.contract_versions[0]?.start_date];
    })
    .toEqual(["Kabupaten Uji", "2027-01-04"]);
});

test("ganti PIC: tanggal mulai sebelum halaman aktif tidak hilang", async ({
  page,
}) => {
  // PIC berganti ke Budi tiga hari lagi, jadi PIC yang digantikan bergantung
  // pada tanggal yang dipilih.
  const db = serviceClient();
  await db
    .from("project_members")
    .update({ active_until: wibDate(2) })
    .eq("project_id", projectId)
    .eq("user_id", ids.ani!);
  await addMember(db, {
    project_id: projectId,
    user_id: ids.budi!,
    role: "inspector",
    is_pic: true,
    active_from: wibDate(3),
  });
  const later = wibDate(5);
  const activate = await openSlow(page, `/akun/proyek/${CODE}`);
  await page.getByLabel("Mulai bertugas").fill(later);
  await page.getByLabel("Inspector pengganti").selectOption(ids.cici!);
  await page.getByLabel("Alasan pergantian").fill("Rotasi petugas");
  await activate();
  await expect(page.getByLabel("Mulai bertugas")).toHaveValue(later);
  await page.getByRole("button", { name: "Ganti PIC" }).click();
  await expect
    .poll(async () => {
      const m = await db
        .from("project_members")
        .select("active_from")
        .eq("project_id", projectId)
        .eq("user_id", ids.cici!)
        .eq("is_pic", true);
      return m.data?.map((x) => x.active_from);
    })
    .toEqual([later]);
});
