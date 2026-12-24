import { loadEnvConfig } from "@next/env";
import { expect, type Page, test } from "@playwright/test";
import { formatDateShortYear } from "../src/lib/format";
import {
  addMember,
  cleanup,
  createProject,
  createUser,
  runTag,
  prepareActivation,
  serviceClient,
  TEST_PASSWORD,
  wibDate,
} from "../src/shared/supabase/test-support";
import { shotDir } from "./shots";

/** T03: akun, proyek, penugasan, pergantian PIC dan arsip lewat antarmuka. */
loadEnvConfig(process.cwd());
const SHOT_DIR = shotDir("T03");

const tag = runTag();
const mail = (who: string) => `${who}.${tag.toLowerCase()}@uji.simp.local`;
const CODE = `E2E-T-${tag}`;
const NEW_CODE = `E2E-N-${tag}`;
const ids: Record<string, string> = {};
const projects: string[] = [];

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const db = serviceClient();
  for (const [key, name] of [
    ["admin", "Admin Kantor"],
    ["tl", "Rina Team Leader"],
    ["ani", "Ani Inspector"],
    ["budi", "Budi Inspector"],
    ["dewi", "Dewi Engineer"],
  ] as const)
    ids[key] = await createUser(db, mail(key), name);
  const { error } = await db
    .from("profiles")
    .update({ is_admin: true })
    .eq("id", ids.admin ?? "");
  if (error) throw new Error(error.message);

  const project = await createProject(db, CODE, "Jaringan Pipa Tim Uji");
  projects.push(project);
  const from = wibDate(-14);
  const member = (
    who: string,
    role: "team_leader" | "inspector",
    is_pic = false,
  ) =>
    addMember(db, {
      project_id: project,
      user_id: ids[who] ?? "",
      role,
      is_pic,
      active_from: from,
    });
  await member("tl", "team_leader");
  await member("ani", "inspector", true);
  await member("budi", "inspector");
  await prepareActivation(db, project);
  const active = await db
    .from("projects")
    .update({ status: "aktif" })
    .eq("id", project);
  if (active.error) throw new Error(active.error.message);
});

test.afterAll(async () => {
  const db = serviceClient();
  const created = await db.from("projects").select("id").eq("code", NEW_CODE);
  const users = await db.auth.admin.listUsers({ page: 1, perPage: 500 });
  const extra = (users.data.users ?? [])
    .filter((u) => u.email === mail("citra"))
    .map((u) => u.id);
  await cleanup(
    db,
    [...projects, ...(created.data ?? []).map((p) => p.id)],
    [...Object.values(ids), ...extra],
  );
});

async function signIn(page: Page, who: string) {
  await page.goto("/masuk");
  await page.getByLabel("Email").fill(mail(who));
  await page.getByLabel("Kata sandi").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Masuk" }).click();
  await expect(page).toHaveURL(/\/akun$/);
}

const today = () => formatDateShortYear(wibDate());
const alert = (page: Page, text: string) =>
  page.getByRole("alert").filter({ hasText: text });

test.describe("Administrator", () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  test("membuat akun dan proyek baru (draf)", async ({ page }) => {
    await signIn(page, "admin");
    await page.getByRole("link", { name: "Kelola pengguna" }).click();
    await expect(
      page.getByRole("heading", { name: "Kelola pengguna" }),
    ).toBeVisible();

    const form = page.getByRole("region", { name: "Akun baru" });
    await form.getByRole("button", { name: "Buat akun" }).click();
    await expect(page.getByText("Isi nama lengkap.")).toBeVisible();

    await form.getByLabel("Nama lengkap").fill("Citra Calon Inspector");
    await form.getByLabel("Email").fill(mail("citra"));
    await form.getByLabel("Kata sandi awal").fill(TEST_PASSWORD);
    await form.getByRole("button", { name: "Buat akun" }).click();
    await expect(page.getByRole("status")).toHaveText(
      "Akun Citra Calon Inspector dibuat.",
    );
    const list = page.getByRole("region", { name: /Daftar akun/ });
    await expect(list).toContainText(mail("citra"));
    await page.screenshot({ path: `${SHOT_DIR}/pengguna-1366.png` });

    // Email yang sama ditolak tanpa membuat akun kedua.
    await form.getByLabel("Nama lengkap").fill("Citra Ganda");
    await form.getByLabel("Email").fill(mail("citra"));
    await form.getByLabel("Kata sandi awal").fill(TEST_PASSWORD);
    await form.getByRole("button", { name: "Buat akun" }).click();
    await expect(alert(page, "Email sudah terdaftar.")).toBeVisible();

    await page.goto("/akun");
    await page.getByRole("link", { name: "Tambah proyek" }).click();
    await page.getByLabel("Kode proyek").fill(NEW_CODE.toLowerCase());
    await page.getByLabel("Nama proyek").fill("Gedung Baru Uji");
    await page.getByLabel("Zona waktu").selectOption("Asia/Makassar");
    await page.getByRole("button", { name: "Buat proyek" }).click();
    await expect(page).toHaveURL(new RegExp(`/akun/proyek/${NEW_CODE}$`));
    await expect(
      page.getByRole("heading", { name: "Gedung Baru Uji" }),
    ).toBeVisible();
    await expect(page.getByText(`${NEW_CODE} • WITA`)).toBeVisible();
    await expect(page.getByText("Belum ada PIC aktif hari ini.")).toBeVisible();

    // Kode ganda ditolak.
    await page.goto("/akun/proyek/baru");
    await page.getByLabel("Kode proyek").fill(NEW_CODE);
    await page.getByLabel("Nama proyek").fill("Duplikat");
    await page.getByRole("button", { name: "Buat proyek" }).click();
    await expect(alert(page, "Kode sudah dipakai.")).toBeVisible();
    await expect(page.getByLabel("Nama proyek")).toHaveValue("Duplikat");
  });
});

test.describe("Team Leader", () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  test("AK-01: mengganti PIC; formulir usang ditolak tanpa kehilangan isian", async ({
    page,
    context,
  }) => {
    await signIn(page, "tl");
    await page.getByRole("link", { name: `Kelola tim ${CODE}` }).click();
    const pic = page.getByRole("region", { name: "PIC proyek" });
    await expect(pic).toContainText("Ani Inspector • sejak");

    // Tab kedua membuka formulir yang sama sebelum PIC diganti.
    const stale = await context.newPage();
    await stale.goto(page.url());

    await pic.getByLabel("Inspector pengganti").selectOption({
      label: "Budi Inspector",
    });
    await pic.getByLabel("Alasan pergantian").fill("Ani cuti panjang");
    await pic.getByRole("button", { name: "Ganti PIC" }).click();
    await expect(pic.getByRole("status")).toHaveText(
      "PIC diganti. Riwayat pergantian tercatat.",
    );
    await expect(pic).toContainText(`Budi Inspector • sejak ${today()}`);

    const team = page.getByRole("region", { name: "Tim proyek" });
    // PIC lama: periode PIC ditutup kemarin, lanjut sebagai Inspector.
    await expect(team.locator('[data-member="Ani Inspector"]')).toHaveCount(2);
    const history = page.getByRole("region", { name: "Riwayat perubahan" });
    await expect(history).toContainText(
      `PIC berpindah dari Ani Inspector ke Budi Inspector mulai ${today()}`,
    );
    await expect(history).toContainText("Alasan: Ani cuti panjang");
    await expect(history).toContainText("Rina Team Leader");
    await page.screenshot({
      path: `${SHOT_DIR}/tim-pic-1366.png`,
      fullPage: true,
    });

    // Tab usang masih menganggap Ani sebagai PIC.
    const stalePic = stale.getByRole("region", { name: "PIC proyek" });
    await stalePic
      .getByLabel("Inspector pengganti")
      .selectOption({ label: "Citra Calon Inspector" });
    await stalePic.getByLabel("Alasan pergantian").fill("Rotasi");
    await stalePic.getByRole("button", { name: "Ganti PIC" }).click();
    await expect(
      alert(stale, "Data tim telah berubah. Muat ulang halaman"),
    ).toBeVisible();
    await expect(stalePic.getByLabel("Alasan pergantian")).toHaveValue(
      "Rotasi",
    );
    await stale.screenshot({ path: `${SHOT_DIR}/tim-usang-1366.png` });
    await stalePic.getByRole("button", { name: "Muat ulang data tim" }).click();
    await expect(stalePic).toContainText("Budi Inspector • sejak");
    await stale.close();
  });
});

test.describe("Team Leader di HP", () => {
  test.use({ viewport: { width: 360, height: 800 } });

  test("menambah Engineer lalu mengakhiri penugasannya; riwayat tetap", async ({
    page,
  }) => {
    await signIn(page, "tl");
    await page.goto(`/akun/proyek/${CODE}`);
    const add = page.getByRole("region", { name: "Tambah anggota" });
    // Team Leader hanya menawarkan Inspector dan Engineer.
    await expect(add.getByLabel("Peran").locator("option")).toHaveText([
      "Inspector",
      "Engineer",
    ]);
    await add.getByLabel("Orang").selectOption({ label: "Dewi Engineer" });
    await add.getByLabel("Peran").selectOption("engineer");
    await add.getByRole("button", { name: "Tambah anggota" }).click();
    await expect(add.getByRole("status")).toHaveText(
      "Anggota ditambahkan ke tim.",
    );

    const dewi = page.locator('[data-member="Dewi Engineer"]');
    await expect(dewi).toContainText(`Engineer • Mulai ${today()}`);
    await dewi
      .getByRole("button", { name: "Akhiri penugasan Dewi Engineer" })
      .click();
    await expect(dewi).toContainText(`Engineer • ${today()} – ${today()}`);
    // Baris PIC tidak dapat diakhiri langsung (gunakan Ganti PIC).
    await expect(
      page
        .locator('[data-member="Budi Inspector"]')
        .getByRole("button", { name: /Akhiri/ }),
    ).toHaveCount(0);
    const history = page.getByRole("region", { name: "Riwayat perubahan" });
    await expect(history).toContainText(
      `Penugasan Dewi Engineer (Engineer) berakhir ${today()}`,
    );
    await page.screenshot({ path: `${SHOT_DIR}/tim-360.png`, fullPage: true });
  });
});

test.describe("Arsip", () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  test("Administrator mengarsipkan dengan alasan; proyek menjadi hanya baca", async ({
    page,
  }) => {
    await signIn(page, "admin");
    await page.goto(`/akun/proyek/${CODE}`);
    const status = page.getByRole("region", { name: "Status proyek" });
    await status.getByRole("button", { name: "Arsipkan proyek" }).click();
    await expect(
      status.getByText("Isi alasan perubahan status."),
    ).toBeVisible();
    await status.getByLabel("Alasan").fill("Pekerjaan selesai, serah terima");
    await status.getByRole("button", { name: "Arsipkan proyek" }).click();

    await expect(page.getByRole("note")).toContainText(
      "Proyek diarsipkan dan hanya dapat dibaca",
    );
    await expect(
      page.getByRole("region", { name: "Tambah anggota" }),
    ).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Ganti PIC" })).toHaveCount(
      0,
    );
    await expect(page.getByRole("button", { name: /Akhiri/ })).toHaveCount(0);
    await expect(
      status.getByRole("button", { name: "Pulihkan dari arsip" }),
    ).toBeVisible();
    const history = page.getByRole("region", { name: "Riwayat perubahan" });
    await expect(history).toContainText("Status proyek Aktif → Arsip");
    await expect(history).toContainText(
      "Alasan: Pekerjaan selesai, serah terima",
    );
    await page.screenshot({
      path: `${SHOT_DIR}/arsip-1366.png`,
      fullPage: true,
    });

    // Team Leader tetap membaca tim, tanpa formulir perubahan.
    await page.goto("/akun");
    await page.getByRole("button", { name: "Keluar" }).click();
    await expect(page).toHaveURL(/\/masuk$/);
    await signIn(page, "tl");
    await page.goto(`/akun/proyek/${CODE}`);
    await expect(page.getByRole("note")).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Tim proyek" }).getByRole("listitem"),
    ).toHaveCount(6);
    await expect(page.getByRole("button", { name: "Ganti PIC" })).toHaveCount(
      0,
    );
  });
});
