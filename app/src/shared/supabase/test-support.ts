/**
 * Dukungan tes database dan e2e: klien layanan dan pembuatan data sintetis.
 * Hanya untuk tes pada Supabase lokal; tidak diimpor aplikasi. Kunci layanan
 * dibaca dari .env.local dan tidak pernah dikirim ke browser.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

export type Db = SupabaseClient<Database>;
export type ProjectRole = Database["public"]["Enums"]["project_role"];

export const TEST_PASSWORD = "Sintetis-2026!";

function required(name: string): string {
  const v = process.env[name]?.trim();
  if (!v)
    throw new Error(
      `${name} belum diisi. Jalankan npx supabase start lalu salin nilainya ke app/.env.local (lihat docs/history/T02.md).`,
    );
  return v;
}

export function testEnv() {
  return {
    url: required("NEXT_PUBLIC_SUPABASE_URL"),
    anonKey: required("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
    serviceKey: required("SUPABASE_SERVICE_ROLE_KEY"),
  };
}

const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

export function serviceClient(): Db {
  const env = testEnv();
  return createClient<Database>(env.url, env.serviceKey, noSession);
}

export function anonClient(): Db {
  const env = testEnv();
  return createClient<Database>(env.url, env.anonKey, noSession);
}

export async function signedInClient(email: string): Promise<Db> {
  const client = anonClient();
  const { error } = await client.auth.signInWithPassword({
    email,
    password: TEST_PASSWORD,
  });
  if (error) throw new Error(`Gagal masuk sebagai ${email}: ${error.message}`);
  return client;
}

/** Penanda unik per run agar data uji tidak bertabrakan dan mudah dibersihkan. */
export function runTag(): string {
  return `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`.toUpperCase();
}

export async function createUser(
  db: Db,
  email: string,
  fullName: string,
): Promise<string> {
  const { data, error } = await db.auth.admin.createUser({
    email,
    password: TEST_PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (error || !data.user)
    throw new Error(`Gagal membuat ${email}: ${error?.message}`);
  return data.user.id;
}

export async function createProject(
  db: Db,
  code: string,
  name: string,
): Promise<string> {
  const { data, error } = await db
    .from("projects")
    .insert({ code, name })
    .select("id")
    .single();
  if (error) throw new Error(`Gagal membuat proyek ${code}: ${error.message}`);
  return data.id;
}

export async function addMember(
  db: Db,
  row: {
    project_id: string;
    user_id: string;
    role: ProjectRole;
    is_pic?: boolean;
    active_from: string;
    active_until?: string | null;
  },
): Promise<void> {
  const { error } = await db.from("project_members").insert(row);
  if (error) throw new Error(`Gagal menambah anggota: ${error.message}`);
}

/** Hapus proyek (anggota ikut terhapus) lalu akun uji. */
export async function cleanup(
  db: Db,
  projectIds: readonly string[],
  userIds: readonly string[],
): Promise<void> {
  if (projectIds.length)
    await db
      .from("projects")
      .delete()
      .in("id", [...projectIds]);
  for (const id of userIds) await db.auth.admin.deleteUser(id);
}

/** Tanggal YYYY-MM-DD relatif terhadap hari ini di WIB. */
export function wibDate(offsetDays = 0): string {
  const now = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/**
 * Lengkapi syarat aktivasi PR-06 (T05) dengan data sintetis lewat peran
 * layanan: identitas PR-01 dan periode kontrak, RAB minimal bila kosong, dan jadwal tepat 100%
 * untuk setiap pekerjaan bernilai. Dipakai tes yang menguji aktivasi dari sisi
 * lain (PIC, RLS, status) agar tetap melewati pemeriksaan kontrak.
 */
export async function prepareActivation(db: Db, projectId: string) {
  const fail = (what: string, e: { message: string } | null) => {
    if (e) throw new Error(`prepareActivation ${what}: ${e.message}`);
  };
  const version = await db
    .from("contract_versions")
    .select(
      "id, contract_id, start_date, end_date, document_number, document_date, tax_rate, official_value",
    )
    .eq("project_id", projectId)
    .eq("status", "draf")
    .single();
  fail("versi", version.error);
  const v = version.data!;
  // Identitas PR-01 sintetis untuk isian yang masih kosong (syarat aktivasi).
  const hasPeriod = v.start_date && v.end_date;
  fail(
    "identitas versi",
    (
      await db
        .from("contract_versions")
        .update({
          start_date: hasPeriod ? v.start_date : wibDate(-7),
          end_date: hasPeriod ? v.end_date : wibDate(60),
          document_number: v.document_number ?? "UJI/AKT/001",
          document_date: v.document_date ?? wibDate(-14),
          tax_rate: v.tax_rate ?? 11,
          official_value: v.official_value ?? 1_110_000,
        })
        .eq("id", v.id)
    ).error,
  );
  const contract = await db
    .from("contracts")
    .select("location, fiscal_year, agency, consultant, contractor")
    .eq("id", v.contract_id)
    .single();
  fail("kontrak", contract.error);
  const c = contract.data!;
  fail(
    "identitas kontrak",
    (
      await db
        .from("contracts")
        .update({
          location: c.location ?? "Kabupaten Uji",
          fiscal_year: c.fiscal_year ?? 2027,
          agency: c.agency ?? "Dinas Uji",
          consultant: c.consultant ?? "Konsultan Uji",
          contractor: c.contractor ?? "Kontraktor Uji",
        })
        .eq("id", v.contract_id)
    ).error,
  );
  const items = await db
    .from("item_versions")
    .select("work_item_id, volume::text, unit_price::text")
    .eq("contract_version_id", v.id)
    .eq("kind", "item");
  fail("item", items.error);
  let rows = items.data ?? [];
  if (rows.length === 0) {
    const w = await db
      .from("work_items")
      .insert({ project_id: projectId })
      .select("id")
      .single();
    fail("pekerjaan", w.error);
    fail(
      "rab",
      (
        await db.from("item_versions").insert({
          contract_version_id: v.id,
          work_item_id: w.data!.id,
          project_id: projectId,
          kind: "item",
          position: 0,
          code: "1",
          description: "Pekerjaan uji aktivasi",
          unit: "ls",
          volume: 1,
          unit_price: 1_000_000,
        })
      ).error,
    );
    rows = [{ work_item_id: w.data!.id, volume: "1", unit_price: "1000000" }];
  }
  const plan = await db
    .from("plans")
    .select("id")
    .eq("contract_version_id", v.id)
    .single();
  fail("jadwal", plan.error);
  fail(
    "hapus target",
    (await db.from("plan_targets").delete().eq("plan_id", plan.data!.id)).error,
  );
  const targets = rows
    .filter((r) => Number(r.volume) * Number(r.unit_price) > 0)
    .map((r) => ({
      plan_id: plan.data!.id,
      project_id: projectId,
      work_item_id: r.work_item_id,
      week: 1,
      proportion: 100,
    }));
  if (targets.length)
    fail("target", (await db.from("plan_targets").insert(targets)).error);
}
