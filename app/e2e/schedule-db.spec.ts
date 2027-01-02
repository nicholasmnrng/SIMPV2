import { randomUUID } from "node:crypto";
import { loadEnvConfig } from "@next/env";
import { expect, type Page, test } from "@playwright/test";
import { officeWorkbook } from "../src/features/rab/import/fixtures";
import {
  addMember,
  cleanup,
  createProject,
  createUser,
  runTag,
  serviceClient,
  signedInClient,
  TEST_PASSWORD,
  wibDate,
} from "../src/shared/supabase/test-support";
import { shotDir } from "./shots";

/** T05: Time Schedule di database, impor TS (PR-03, U01) dan acuan tetap (PR-06). */
loadEnvConfig(process.cwd());
const SHOT_DIR = shotDir("T05");

const tag = runTag();
const mail = (who: string) => `${who}.${tag.toLowerCase()}@uji.simp.local`;
const CODE = `E2E-T-${tag}`;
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
    ["adm", "Admin Jadwal"],
  ] as const)
    ids[key] = await createUser(db, mail(key), name);
  await db.from("profiles").update({ is_admin: true }).eq("id", ids.adm!);
  projectId = await createProject(db, CODE, "Jaringan Pipa Jadwal Uji");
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
      active_from: wibDate(-14),
    });
  // Periode kontrak 8 minggu Senin–Minggu, sama dengan sheet TS sintetis.
  // Identitas PR-01 sintetis lengkap kecuali nomor kontrak (diisi di tes 1).
  const { error } = await db
    .from("contract_versions")
    .update({
      start_date: "2027-01-04",
      end_date: "2027-02-28",
      document_date: "2026-12-20",
      tax_rate: 11,
      official_value: 500_000_000,
    })
    .eq("project_id", projectId);
  if (error) throw new Error(error.message);
  const contract = await db
    .from("contracts")
    .update({
      location: "Kabupaten Uji",
      fiscal_year: 2027,
      agency: "Dinas Uji",
      consultant: "Konsultan Uji",
      contractor: "Kontraktor Uji",
    })
    .eq("project_id", projectId);
  if (contract.error) throw new Error(contract.error.message);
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

/** Seluruh target mingguan tersimpan (untuk membandingkan sebelum/sesudah aktivasi). */
async function planTargets() {
  const { data, error } = await serviceClient()
    .from("plan_targets")
    .select("work_item_id, week, proportion::text")
    .eq("project_id", projectId)
    .order("work_item_id")
    .order("week");
  if (error) throw new Error(error.message);
  return data;
}

async function planState() {
  const db = serviceClient();
  const plan = await db
    .from("plans")
    .select("id, revision, status")
    .eq("project_id", projectId)
    .single();
  const cells = await db
    .from("plan_targets")
    .select("week", { count: "exact", head: true })
    .eq("project_id", projectId);
  return {
    revision: plan.data?.revision,
    status: plan.data?.status,
    cells: cells.count,
  };
}

async function openTsImport(page: Page, name: string, buffer: Buffer) {
  await page.getByRole("button", { name: "Import TS" }).click();
  const dialog = page.getByRole("dialog", {
    name: "Import jadwal dari sheet TS",
  });
  await dialog.locator("#ts-excel").setInputFiles(file(name, buffer));
  await dialog.getByRole("button", { name: "Periksa berkas" }).click();
  return dialog;
}

const firstItem = async (page: Page) =>
  (await page
    .getByRole("grid", { name: "Time Schedule" })
    .locator('tbody tr[data-kind="item"]')
    .first()
    .getAttribute("data-row"))!;

test.describe("Team Leader di laptop", () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  test("PR-03: RAB lalu TS dari Excel; minggu dipetakan ke tanggal, selisih Excel tampil, tersimpan", async ({
    page,
  }) => {
    await signIn(page, "tl");
    await page.goto(`/akun/proyek/${CODE}/rab`);
    await page.getByRole("button", { name: "Import Excel" }).click();
    const rab = page.getByRole("dialog", { name: "Import RAB dari Excel" });
    await rab
      .locator("#rab-excel")
      .setInputFiles(file("rab.xlsx", officeWorkbook({ schedule: false })));
    await rab.getByRole("button", { name: "Periksa berkas" }).click();
    await rab.getByRole("button", { name: "Simpan impor" }).click();
    await expect(rab).toBeHidden();

    await page
      .getByRole("navigation", { name: "Menu proyek" })
      .getByRole("link", { name: "Jadwal" })
      .click();
    const readiness = page.getByRole("region", {
      name: "Kesiapan aktivasi proyek",
    });
    await expect(readiness).toContainText(
      "8 pekerjaan belum dijadwalkan tepat 100%",
    );
    await expect(page.getByTestId("kesiapan")).toHaveText(
      "Belum siap diaktivasi",
    );

    const dialog = await openTsImport(
      page,
      "ts-kantor.xlsx",
      officeWorkbook({ rab: false }),
    );
    const status = dialog.getByRole("status");
    await expect(status).toContainText("Siap diimpor tanpa kesalahan");
    await expect(status).toContainText(
      "8 pekerjaan dijadwalkan tepat 100% progres item",
    );
    await expect(status).toContainText("Mg 1 (kolom F) = 4 – 10 Jan 2027");
    await expect(status).toContainText(
      "Setelah disimpan, jadwal siap diaktivasi.",
    );
    const compare = dialog.getByRole("table", {
      name: "Pembanding rencana dengan Excel",
    });
    await expect(compare.locator("tbody tr")).toHaveCount(8);
    await expect(compare.locator("tbody tr").last()).toContainText("100,00");
    await page.screenshot({ path: `${SHOT_DIR}/impor-ts-pratinjau-1366.png` });

    await dialog.getByRole("button", { name: "Simpan impor" }).click();
    await expect(dialog).toBeHidden();
    // Jadwal lengkap, tetapi identitas PR-01 belum: aktivasi tetap tertahan.
    await expect(page.getByTestId("kesiapan")).toHaveText(
      "Belum siap diaktivasi",
    );
    await expect(readiness).toContainText(
      "Lengkapi identitas kontrak: Nomor kontrak.",
    );
    await page.getByTestId("kesiapan").click();
    await expect(
      page.getByRole("list", { name: "Alasan belum siap" }),
    ).toContainText("Lengkapi identitas kontrak: Nomor kontrak.");
    await page.keyboard.press("Escape");
    await expect(
      page
        .getByText(
          "Jadwal 8 pekerjaan × 8 minggu diimpor dari ts-kantor.xlsx (sheet TS).",
        )
        .first(),
    ).toBeVisible();
    expect(await planState()).toEqual({
      revision: 1,
      status: "draf",
      cells: 16,
    });
    // Identitas dilengkapi: jadwal yang sama kini siap diaktivasi.
    const { error } = await serviceClient()
      .from("contract_versions")
      .update({ document_number: "UJI/JDW/001" })
      .eq("project_id", projectId);
    expect(error).toBeNull();
    await page.reload();
    await expect(page.getByTestId("kesiapan")).toHaveText("Siap diaktivasi");
    await expect(readiness).toContainText("siap diaktivasi");
    await page.screenshot({ path: `${SHOT_DIR}/jadwal-db-1366.png` });
  });

  test("U01: TS dengan target 95% ditolak dengan sel; batal tanpa perubahan", async ({
    page,
  }) => {
    await signIn(page, "tl");
    await page.goto(`/akun/proyek/${CODE}/jadwal`);
    const dialog = await openTsImport(
      page,
      "ts-salah.xlsx",
      officeWorkbook({ rab: false, schedule: { "II.A.2": 95 } }),
    );
    const alert = dialog.getByRole("alert");
    await expect(alert).toContainText("Impor dibatalkan seluruhnya");
    const table = alert.getByRole("table", { name: "Kesalahan impor jadwal" });
    await expect(table).toContainText("TS!E22");
    await expect(table).toContainText(
      "Target pekerjaan II.A.2 baru 95% (harus 100%)",
    );
    await expect(
      dialog.getByRole("button", { name: "Simpan impor" }),
    ).toBeDisabled();
    await page.screenshot({ path: `${SHOT_DIR}/impor-ts-salah-1366.png` });
    await dialog.getByRole("button", { name: "Batal" }).click();
    await expect(dialog).toBeHidden();
    expect(await planState()).toEqual({
      revision: 1,
      status: "draf",
      cells: 16,
    });
  });

  test("edit sel di editor T01, simpan ke database dan tetap setelah muat ulang", async ({
    page,
  }) => {
    await signIn(page, "tl");
    await page.goto(`/akun/proyek/${CODE}/jadwal`);
    const id = await firstItem(page);
    const cell = (w: number) =>
      page.locator(`td[data-row-id="${id}"][data-week="${w}"]`);
    await page
      .getByRole("radio", { name: /Progres Item/ })
      .first()
      .click();
    await expect(cell(1)).toHaveText("50,00");
    for (const [w, v] of [
      [1, "40"],
      [3, "10"],
    ] as const) {
      await cell(w).click();
      await page.keyboard.type(v);
      await page.keyboard.press("Enter");
    }
    await expect(cell(3)).toHaveText("10,00");
    await page.getByRole("button", { name: "Simpan draf" }).click();
    await expect(page.getByTestId("status-simpan")).toHaveText(
      /Semua perubahan tersimpan|Tersimpan/,
    );
    await expect(
      page.getByText(/Draf jadwal tersimpan pukul/).first(),
    ).toBeVisible();
    expect(await planState()).toEqual({
      revision: 2,
      status: "draf",
      cells: 17,
    });
    await page.reload();
    await page
      .getByRole("radio", { name: /Progres Item/ })
      .first()
      .click();
    await expect(cell(1)).toHaveText("40,00");
    await expect(cell(3)).toHaveText("10,00");
    await expect(page.getByTestId("kesiapan")).toHaveText("Siap diaktivasi");
  });

  test("isian di sekitar Simpan draf tidak hilang setelah jadwal dimuat ulang", async ({
    page,
  }) => {
    await signIn(page, "tl");
    await page.goto(`/akun/proyek/${CODE}/jadwal`);
    const id = await firstItem(page);
    const cell = (w: number) =>
      page.locator(`td[data-row-id="${id}"][data-week="${w}"]`);
    const type = async (w: number, v: string) => {
      await cell(w).click();
      await page.keyboard.type(v);
      await page.keyboard.press("Enter");
    };
    const save = page.getByRole("button", { name: "Simpan draf" });
    const done = page.getByText(/Draf jadwal tersimpan pukul/).first();
    await page
      .getByRole("radio", { name: /Progres Item/ })
      .first()
      .click();

    // Jawaban server ditahan; pengguna terus mengisi sesudah Simpan.
    let release = () => {};
    const held = new Promise<void>((r) => (release = r));
    await page.route("**/jadwal", async (route) => {
      if (route.request().method() === "POST") await held;
      await route.continue();
    });
    await type(1, "30");
    await type(3, "20");
    await save.click();
    await expect(page.getByText("Menyimpan…").first()).toBeVisible();
    await type(1, "40");
    const shown = await cell(1).innerText();
    release();
    await expect(done).toBeVisible();
    await page.waitForTimeout(500);
    // Yang terlihat diterima layar harus tetap ada.
    await expect(cell(1)).toHaveText(shown);
    await page.unroute("**/jadwal");

    // Sesudah tersimpan, tabel dapat diisi lagi.
    await type(1, "40");
    await type(3, "10");
    await save.click();
    await expect(page.getByTestId("status-simpan")).toHaveText(
      "Semua perubahan tersimpan",
    );
    await page.reload();
    await page
      .getByRole("radio", { name: /Progres Item/ })
      .first()
      .click();
    await expect(cell(1)).toHaveText("40,00");
    await expect(cell(3)).toHaveText("10,00");
    expect(await planState()).toEqual({
      revision: 4,
      status: "draf",
      cells: 17,
    });
  });
});

test.describe("Peran baca dan acuan tetap", () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  test("Engineer hanya membaca jadwal", async ({ page }) => {
    await signIn(page, "dewi");
    await page.goto(`/akun/proyek/${CODE}/jadwal`);
    await expect(page.getByTestId("kesiapan")).toHaveText(
      "Jadwal • hanya baca",
    );
    await expect(page.getByRole("button", { name: "Import TS" })).toHaveCount(
      0,
    );
    await expect(page.getByRole("button", { name: "Simpan draf" })).toHaveCount(
      0,
    );
    await expect(
      page.getByRole("grid", { name: "Time Schedule" }),
    ).toHaveAttribute("aria-readonly", "true");
  });

  test("PR-06: aktivasi membekukan kontrak dan jadwal awal sebagai acuan tetap", async ({
    page,
  }) => {
    // Jadwal terakhir (hasil edit: I.1 = 40/50/10), bukan hasil impor TS.
    const before = await planTargets();
    expect(before).toHaveLength(17);
    const admin = await signedInClient(mail("adm"));
    const { error } = await admin.rpc("set_project_status", {
      p_project: projectId,
      p_status: "aktif",
      p_reason: "",
      p_operation_id: randomUUID(),
    });
    expect(error).toBeNull();
    expect(await planState()).toEqual({
      revision: 4,
      status: "acuan",
      cells: 17,
    });
    expect(await planTargets()).toEqual(before);

    await signIn(page, "tl");
    await page.goto(`/akun/proyek/${CODE}/jadwal`);
    await expect(page.getByTestId("kesiapan")).toHaveText(
      "Jadwal awal • acuan tetap",
    );
    const id = await firstItem(page);
    await page
      .getByRole("radio", { name: /Progres Item/ })
      .first()
      .click();
    for (const [w, v] of [
      [1, "40,00"],
      [2, "50,00"],
      [3, "10,00"],
    ] as const)
      await expect(
        page.locator(`td[data-row-id="${id}"][data-week="${w}"]`),
      ).toHaveText(v);
    await expect(
      page.getByText("Jadwal awal menjadi acuan tetap pada"),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Import TS" })).toHaveCount(
      0,
    );
    await page.getByTestId("kesiapan").click();
    await expect(page.getByRole("dialog")).toContainText(
      "Jadwal awal sudah menjadi acuan tetap sejak aktivasi.",
    );
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
    await page.screenshot({ path: `${SHOT_DIR}/jadwal-acuan-1366.png` });

    await page.setViewportSize({ width: 360, height: 780 });
    await page.reload();
    await expect(page.getByTestId("kesiapan")).toHaveText(
      "Jadwal awal • acuan tetap",
    );
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      ),
    ).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `${SHOT_DIR}/jadwal-acuan-360.png` });
  });
});
