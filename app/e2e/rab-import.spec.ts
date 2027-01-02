import { loadEnvConfig } from "@next/env";
import { expect, type Page, test } from "@playwright/test";
import { officeWorkbook, withRow } from "../src/features/rab/import/fixtures";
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

/** T04: identitas kontrak, impor Excel kantor (U01) dan RAB di database. */
loadEnvConfig(process.cwd());
const SHOT_DIR = shotDir("T04");

const tag = runTag();
const mail = (who: string) => `${who}.${tag.toLowerCase()}@uji.simp.local`;
const CODE = `E2E-R-${tag}`;
const ids: Record<string, string> = {};
let projectId = "";

const XLSX =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const file = (name: string, buffer: Buffer) => ({
  name,
  mimeType: XLSX,
  buffer,
});

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const db = serviceClient();
  for (const [key, name] of [
    ["tl", "Rina Team Leader"],
    ["ani", "Ani Inspector"],
    ["dewi", "Dewi Engineer"],
  ] as const)
    ids[key] = await createUser(db, mail(key), name);
  projectId = await createProject(db, CODE, "Jaringan Pipa RAB Uji");
  const from = wibDate(-14);
  for (const [who, role, pic] of [
    ["tl", "team_leader", false],
    ["ani", "inspector", true],
    ["dewi", "engineer", false],
  ] as const)
    await addMember(db, {
      project_id: projectId,
      user_id: ids[who] ?? "",
      role,
      is_pic: pic,
      active_from: from,
    });
});

test.afterAll(async () => {
  await cleanup(serviceClient(), [projectId], Object.values(ids));
});

async function signIn(page: Page, who: string) {
  await page.goto("/masuk");
  await page.getByLabel("Email").fill(mail(who));
  await page.getByLabel("Kata sandi").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Masuk" }).click();
  await expect(page).toHaveURL(/\/akun$/);
}

async function itemCount(): Promise<{ items: number; works: number }> {
  const db = serviceClient();
  const items = await db
    .from("item_versions")
    .select("work_item_id", { count: "exact", head: true })
    .eq("project_id", projectId);
  const works = await db
    .from("work_items")
    .select("id", { count: "exact", head: true })
    .eq("project_id", projectId);
  return { items: items.count ?? -1, works: works.count ?? -1 };
}

async function openImport(page: Page, name: string, buffer: Buffer) {
  await page.getByRole("button", { name: "Import Excel" }).click();
  const dialog = page.getByRole("dialog", { name: "Import RAB dari Excel" });
  await dialog.locator("#rab-excel").setInputFiles(file(name, buffer));
  await dialog.getByRole("button", { name: "Periksa berkas" }).click();
  return dialog;
}

test.describe("Team Leader di laptop", () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  test("U01: berkas salah ditolak dengan sel, batal tanpa data parsial", async ({
    page,
  }) => {
    await signIn(page, "tl");
    await page.getByRole("link", { name: `Kontrak dan RAB ${CODE}` }).click();
    await expect(page).toHaveURL(new RegExp(`/akun/proyek/${CODE}/rab$`));
    await expect(
      page.getByRole("heading", { name: "Jaringan Pipa RAB Uji" }),
    ).toBeVisible();

    // Kode ganda di II.A dan target 95% pada TS.
    const bad = officeWorkbook({
      rows: withRow(7, { code: 2 }),
      schedule: { "II.A.2": 95 },
    });
    const dialog = await openImport(page, "rab-salah.xlsx", bad);
    const alert = dialog.getByRole("alert");
    await expect(alert).toContainText(
      "Impor dibatalkan seluruhnya: 4 kesalahan",
    );
    const table = alert.getByRole("table", { name: "Kesalahan impor" });
    await expect(table).toContainText("M1!B26");
    await expect(table).toContainText(
      "Kode ganda “2” di II.A, sama dengan baris 25",
    );
    await expect(table).toContainText("TS!E22");
    await expect(table).toContainText(
      "Target pekerjaan II.A.2 baru 95% (harus 100%)",
    );
    await expect(
      dialog.getByRole("button", { name: "Simpan impor" }),
    ).toBeDisabled();
    await page.screenshot({ path: `${SHOT_DIR}/impor-salah-1366.png` });

    await dialog.getByRole("button", { name: "Batal" }).click();
    await expect(dialog).toBeHidden();
    expect(await itemCount()).toEqual({ items: 0, works: 0 });

    // Berkas hanya TS: minta file RAB pendamping.
    const tsOnly = await openImport(
      page,
      "jadwal-saja.xlsx",
      officeWorkbook({ rab: false }),
    );
    await expect(tsOnly.getByRole("alert")).toContainText(
      "file RAB pendamping",
    );
    await tsOnly.getByRole("button", { name: "Batal" }).click();
    expect(await itemCount()).toEqual({ items: 0, works: 0 });
  });

  test("U01: berkas valid dipetakan, disimpan dan unggah ulang tidak menggandakan", async ({
    page,
  }) => {
    await signIn(page, "tl");
    await page.goto(`/akun/proyek/${CODE}/rab`);
    const valid = officeWorkbook();
    const dialog = await openImport(page, "rab-valid.xlsx", valid);
    const status = dialog.getByRole("status");
    await expect(status).toContainText("Siap diimpor tanpa kesalahan");
    await expect(status).toContainText(
      "8 pekerjaan dalam 5 kelompok (sheet M1)",
    );
    await expect(status).toContainText(
      "Nilai pekerjaan hasil hitung Rp421.946.730,01",
    );
    await expect(status).toContainText(
      "Sheet TS: 8 target pekerjaan lengkap 100%",
    );
    const preview = dialog.getByRole("table", { name: "Pratinjau baris RAB" });
    await expect(preview).toContainText("II.A.1");
    await expect(preview).toContainText("Galian tanah pipa");
    await page.screenshot({ path: `${SHOT_DIR}/impor-pratinjau-1366.png` });

    await dialog.getByRole("button", { name: "Simpan impor" }).click();
    await expect(dialog).toBeHidden();
    const table = page.getByRole("region", { name: "Tabel RAB" });
    await expect(table.getByRole("status")).toHaveText(
      "13 baris diimpor dari rab-valid.xlsx (sheet M1).",
    );
    await expect(table.getByLabel("Uraian pekerjaan II.A.1")).toHaveValue(
      "Galian tanah pipa",
    );
    await expect(
      page.getByText("Impor terakhir: rab-valid.xlsx oleh Rina Team Leader"),
    ).toBeVisible();
    expect(await itemCount()).toEqual({ items: 13, works: 13 });
    await page.screenshot({ path: `${SHOT_DIR}/rab-db-1366.png` });

    // Unggah ulang berkas yang sama.
    const again = await openImport(page, "rab-valid.xlsx", valid);
    await expect(again.getByRole("status")).toContainText(
      "Mengganti 13 baris RAB tersimpan",
    );
    await again.getByRole("button", { name: "Simpan impor" }).click();
    await expect(again).toBeHidden();
    expect(await itemCount()).toEqual({ items: 13, works: 13 });
  });

  test("simpan dari tabel ke database; revisi usang ditolak tanpa kehilangan isian", async ({
    page,
  }) => {
    await signIn(page, "tl");
    await page.goto(`/akun/proyek/${CODE}/rab`);
    const table = page.getByRole("region", { name: "Tabel RAB" });
    const volume = table.getByLabel("Volume III.1");
    await volume.fill("2");
    await table.getByRole("button", { name: "Simpan" }).click();
    await expect(table.getByRole("status")).toContainText(
      "Draf RAB tersimpan pukul",
    );
    const db = serviceClient();
    const { data } = await db
      .from("item_versions")
      .select("volume::text")
      .eq("project_id", projectId)
      .eq("description", "Penerapan SMKK")
      .single();
    expect(data?.volume).toBe("2.000000");

    // Pengguna lain menyimpan lebih dulu (revisi naik).
    const v = await db
      .from("contract_versions")
      .select("id, rab_revision")
      .eq("project_id", projectId)
      .single();
    await db
      .from("contract_versions")
      .update({ rab_revision: (v.data?.rab_revision ?? 0) + 1 })
      .eq("id", v.data?.id ?? "");
    await table.getByLabel("Volume III.1").fill("3");
    await table.getByRole("button", { name: "Simpan" }).click();
    await expect(table.getByRole("status")).toHaveText(
      "RAB telah diubah pengguna lain. Muat ulang halaman lalu periksa kembali.",
    );
    await expect(table.getByLabel("Volume III.1")).toHaveValue("3");
  });

  test("ketikan di sekitar Simpan tidak hilang setelah tabel dimuat ulang", async ({
    page,
  }) => {
    await signIn(page, "tl");
    await page.goto(`/akun/proyek/${CODE}/rab`);
    const table = page.getByRole("region", { name: "Tabel RAB" });
    const volume = table.getByLabel("Volume III.1");
    const save = table.getByRole("button", { name: "Simpan" });
    const done = table.getByText(/^Draf RAB tersimpan pukul/);

    // Jawaban server ditahan; pengguna terus mengetik sesudah Simpan.
    let release = () => {};
    const held = new Promise<void>((r) => (release = r));
    await page.route("**/rab", async (route) => {
      if (route.request().method() === "POST") await held;
      await route.continue();
    });
    await volume.fill("5");
    await save.click();
    await expect(table.getByText("Menyimpan…").first()).toBeVisible();
    await volume.press("End");
    await page.keyboard.type("7");
    const shown = await volume.inputValue();
    release();
    await expect(done).toBeVisible();
    await page.waitForTimeout(500);
    // Yang terlihat diterima layar harus tetap ada.
    await expect(volume).toHaveValue(shown);
    await page.unroute("**/rab");

    // Mengetik tepat saat pesan berhasil muncul, sebelum tabel selesai diganti.
    await volume.fill("6");
    await page.evaluate(() => {
      const type = () => {
        const el = document.querySelector<HTMLInputElement>(
          'input[aria-label="Volume III.1"]',
        );
        if (!el || el.readOnly) return false;
        Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value",
        )?.set?.call(el, "8");
        el.dispatchEvent(new Event("input", { bubbles: true }));
        return true;
      };
      const seen = new MutationObserver(() => {
        const ok = [...document.querySelectorAll("[role=status]")].some((n) =>
          n.textContent?.startsWith("Draf RAB tersimpan pukul"),
        );
        if (ok && type()) seen.disconnect();
      });
      // Pesan lama masih tampil sampai Simpan ditekan.
      document.addEventListener(
        "click",
        () =>
          setTimeout(() =>
            seen.observe(document.body, {
              childList: true,
              subtree: true,
              characterData: true,
            }),
          ),
        { once: true },
      );
    });
    await save.click();
    await expect(volume).toHaveValue("8");
    await page.waitForTimeout(1000);
    await expect(volume).toHaveValue("8");
    await save.click();
    await expect(done).toBeVisible();
    await page.reload();
    await expect(volume).toHaveValue("8");
  });

  test("PR-01: identitas kontrak bertahap, durasi inklusif dan isian tetap saat salah", async ({
    page,
  }) => {
    await signIn(page, "tl");
    await page.goto(`/akun/proyek/${CODE}/kontrak`);
    const form = page.getByRole("form", { name: "Identitas kontrak" });
    await expect(
      page.getByText(/Masih perlu dilengkapi: Lokasi/),
    ).toBeVisible();
    await form.getByLabel("Lokasi").fill("Kabupaten Contoh");
    await form.getByLabel("Tanggal mulai").fill("2026-07-16");
    await form.getByLabel("Tanggal selesai").fill("2026-07-01");
    await form.getByRole("button", { name: "Simpan identitas" }).click();
    await expect(
      form.getByText("Tanggal selesai tidak boleh sebelum tanggal mulai."),
    ).toBeVisible();
    await expect(form.getByLabel("Lokasi")).toHaveValue("Kabupaten Contoh");

    await form.getByLabel("Tanggal selesai").fill("2026-12-12");
    await form.getByLabel("Tarif PPN").fill("11");
    await form.getByLabel("Nilai kontrak awal").fill("468.360.870,31");
    await form
      .getByLabel("Nomor kontrak")
      .fill("027/KONTRAK-SINTETIS/VII/2026");
    await form.getByRole("button", { name: "Simpan identitas" }).click();
    await expect(form.getByRole("status")).toHaveText(
      "Identitas kontrak tersimpan.",
    );
    await expect(page.getByText("150 hari kalender")).toBeVisible();
    await expect(form.getByLabel("Nilai kontrak awal")).toHaveValue(
      "468.360.870,31",
    );
    await page.screenshot({
      path: `${SHOT_DIR}/kontrak-1366.png`,
      fullPage: true,
    });

    // Nilai resmi dan pajak dipakai ringkasan RAB.
    await page.getByRole("link", { name: "RAB", exact: true }).click();
    await expect(
      page.getByRole("region", { name: "Ringkasan RAB" }),
    ).toContainText("11");
  });
});

test.describe("HP dan peran baca", () => {
  test("Team Leader di HP 360 melihat RAB tersimpan", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await signIn(page, "tl");
    await page.goto(`/akun/proyek/${CODE}/rab`);
    await expect(
      page.getByRole("button", { name: "Import Excel" }),
    ).toBeVisible();
    await expect(page.getByText("Penerapan SMKK").first()).toBeVisible();
    await page.screenshot({ path: `${SHOT_DIR}/rab-360.png` });
  });

  test("Engineer hanya membaca RAB dan identitas", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await signIn(page, "dewi");
    await page.getByRole("link", { name: `Kontrak dan RAB ${CODE}` }).click();
    await expect(
      page.getByText(
        "Hanya Administrator dan Team Leader proyek ini yang dapat mengubah kontrak dan RAB.",
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Import Excel" }),
    ).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Simpan" })).toHaveCount(0);
    await page.getByRole("link", { name: "Identitas kontrak" }).click();
    await expect(
      page.getByRole("form", { name: "Identitas kontrak" }),
    ).toHaveCount(0);
    await expect(page.getByText("Kabupaten Contoh")).toBeVisible();
  });
});
