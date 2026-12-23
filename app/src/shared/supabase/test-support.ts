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
