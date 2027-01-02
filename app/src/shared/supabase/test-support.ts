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

/** Foto sintetis 160 × 120 (langit, tanah, pipa) agar pratinjau dapat ditampilkan. */
const JPEG = Buffer.from(
  "/9j/2wBDABQODxIPDRQSEBIXFRQYHjIhHhwcHj0sLiQySUBMS0dARkVQWnNiUFVtVkVGZIhlbXd7gYKBTmCNl4x9lnN+gXz/2wBDARUXFx4aHjshITt8U0ZTfHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHz/wAARCAB4AKADASIAAhEBAxEB/8QAFwABAQEBAAAAAAAAAAAAAAAAAAUDBP/EABsQAQABBQEAAAAAAAAAAAAAAAAUAQNSY6Gi/8QAFwEBAQEBAAAAAAAAAAAAAAAAAAQDAv/EABkRAQADAQEAAAAAAAAAAAAAAAACE1EBEv/aAAwDAQACEQMRAD8AuANGYAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADKVZz5UlWc+VThPb1vXxRlWc+VJVnPlU4LelfFGVZz5UlWc+VTgt6V8UZVnPlSVZz5VOC3pXxRlWc+VJVnPlU4LelfFGVZz5UlWc+VTgt6V8UZVnPlSVZz5VOC3pXxRlWc+VJVnPlU4LelfFGVZz5UlWc+VTgt6V8UZVnPlSVZz5VOC3pXxxztfona/TjFFUMTWz12Ttfona/TjCqGFs9dk7X6J2v04wqhhbPXZO1+idr9OMKoYWz12Ttfona/TjCqGFs9dk7X6J2v04wqhhbPXZO1+idr9OMKoYWz12Ttfona/TjCqGFs9dk7X6J2v04wqhhbPXZO1+idr9OMKoYWz1Si2cO1ItnDtWwk9y1V4jjGLZw7Ui2cO1bB7lp4jjGLZw7Ui2cO1bB7lp4jjGLZw7Ui2cO1bB7lp4jjGLZw7Ui2cO1bB7lp4jjGLZw7Ui2cO1bB7lp4jjGLZw7Ui2cO1bB7lp4jjGLZw7Ui2cO1bB7lp4jjGLZw7Ui2cO1bB7lp4jjGLZw7Ui2cO1bB7lp4jgA5dAAAAAAAAAAAAAAAAAAP/9k=",
  "base64",
);

/**
 * Laporan harian lengkap yang dibuat, dikirim dan disetujui satu Team Leader
 * (dengan alasan K1). Tanpa volume = laporan nihil "Libur". Bila tanggalnya
 * sudah disetujui, revisi dibuka dahulu dan volume pekerjaan itu diganti.
 */
export async function approveDay(
  tl: Db,
  projectId: string,
  date: string,
  volumes: Readonly<Record<string, string>> = {},
): Promise<void> {
  const must = <T>(
    what: string,
    r: { data: T; error: { message: string } | null },
  ): NonNullable<T> => {
    if (r.error || r.data === null || r.data === undefined)
      throw new Error(`approveDay ${date} ${what}: ${r.error?.message}`);
    return r.data;
  };
  const check = (what: string, r: { error: { message: string } | null }) => {
    if (r.error)
      throw new Error(`approveDay ${date} ${what}: ${r.error.message}`);
  };
  const report = must(
    "buka",
    await tl.rpc("open_daily_report", { p_project: projectId, p_date: date }),
  );
  const row = must(
    "baca",
    await tl
      .from("daily_reports")
      .select("approved_revision_id")
      .eq("id", report)
      .single(),
  );
  if (row.approved_revision_id)
    check(
      "revisi",
      await tl.rpc("open_daily_revision", {
        p_report: report,
        p_reason: "Koreksi volume uji",
        p_operation_id: crypto.randomUUID(),
      }),
    );
  const load = async () =>
    must(
      "versi",
      await tl
        .from("daily_revisions")
        .select(
          "id, recap_version, daily_contributions(id, version, work_item_id)",
        )
        .eq("report_id", report)
        .order("revision_no", { ascending: false })
        .limit(1)
        .single(),
    );
  let rev = await load();
  const entries = Object.entries(volumes);
  const fine = { condition: "baik", start: "", end: "" };
  check(
    "rekap",
    await tl.rpc("save_daily_recap", {
      p_revision: rev.id,
      p_expected_version: rev.recap_version,
      p_recap: {
        condition: entries.length ? "ada-kegiatan" : "libur",
        condition_reason: entries.length ? "" : "Libur uji",
        work_start: entries.length ? "07:30" : "",
        work_end: entries.length ? "16:30" : "",
        has_material: false,
        has_issue: false,
        notes: "",
        workforce: entries.length ? { pekerja: 8 } : {},
        weather: { pagi: fine, siang: fine, sore: fine },
        materials: [],
        issues: [],
      },
    }),
  );
  for (const [item, volume] of entries) {
    const old = rev.daily_contributions.find((c) => c.work_item_id === item);
    const id = old?.id ?? crypto.randomUUID();
    check(
      "volume",
      await tl.rpc("save_contribution", {
        p_revision: rev.id,
        p_id: id,
        p_expected_version: old?.version ?? 0,
        p_work_item: item,
        p_location: "STA 0+100",
        p_description: "",
        p_volume: volume,
      }),
    );
    if (old) continue;
    const photo = crypto.randomUUID();
    check(
      "unggah foto",
      await tl.storage
        .from("laporan-foto")
        .upload(`${projectId}/${id}/${photo}.jpg`, JPEG, {
          contentType: "image/jpeg",
        }),
    );
    check(
      "foto",
      await tl.rpc("add_report_photo", {
        p_id: photo,
        p_contribution: id,
        p_name: "uji.jpg",
      }),
    );
  }
  rev = await load();
  check(
    "kirim",
    await tl.rpc("submit_daily_report", {
      p_revision: rev.id,
      p_expected_recap: rev.recap_version,
      p_seen: Object.fromEntries(
        rev.daily_contributions.map((c) => [c.id, c.version]),
      ),
      p_operation_id: crypto.randomUUID(),
    }),
  );
  check(
    "setujui",
    await tl.rpc("approve_daily_report", {
      p_revision: rev.id,
      p_self_reason: "Data uji sintetis",
      p_operation_id: crypto.randomUUID(),
    }),
  );
}

/** Hapus berkas uji di bucket privat proyek ini. */
export async function removeProjectFiles(
  db: Db,
  projectId: string,
): Promise<void> {
  const sources = [
    ["laporan-foto", "daily_photos"],
    ["bukti-ukur", "measurement_evidence"],
    ["dokumen-kontrak", "contract_change_files"],
  ] as const;
  for (const [bucket, table] of sources) {
    const { data } = await db
      .from(table)
      .select("path")
      .eq("project_id", projectId);
    if (data?.length)
      await db.storage
        .from(bucket)
        .remove([...new Set(data.map((p) => p.path))]);
  }
  for (const bucket of ["dokumen-logo", "dokumen-terbit"]) {
    const { data } = await db.storage.from(bucket).list(projectId);
    if (data?.length)
      await db.storage
        .from(bucket)
        .remove(data.map((f) => `${projectId}/${f.name}`));
  }
}

export interface SeedItem {
  code: string;
  description: string;
  unit: string;
  volume: number;
  unit_price: number;
}

/**
 * Proyek aktif sintetis: akun per peran, kontrak 120 hari dan RAB. `people`
 * memetakan kunci (awalan email) ke nama dan peran; tanpa peran = bukan anggota.
 */
export async function seedActiveProject(
  admin: Db,
  input: {
    code: string;
    name: string;
    start: string;
    days?: number;
    mail: (who: string) => string;
    people: Record<string, { name: string; role?: ProjectRole; pic?: boolean }>;
    items: readonly SeedItem[];
    /** Target jadwal per minggu untuk setiap pekerjaan; bawaan 100% minggu 1. */
    targets?: Record<number, number>;
    /** Nilai kontrak termasuk pajak 11%; bawaan sengaja tidak cocok dengan RAB. */
    officialValue?: number;
  },
): Promise<{
  projectId: string;
  userIds: Record<string, string>;
  itemIds: string[];
}> {
  const must = (what: string, e: { message: string } | null) => {
    if (e) throw new Error(`seedActiveProject ${what}: ${e.message}`);
  };
  const projectId = await createProject(admin, input.code, input.name);
  const userIds: Record<string, string> = {};
  for (const [who, p] of Object.entries(input.people)) {
    userIds[who] = await createUser(admin, input.mail(who), p.name);
    if (p.role)
      await addMember(admin, {
        project_id: projectId,
        user_id: userIds[who],
        role: p.role,
        is_pic: p.pic ?? false,
        active_from: input.start,
      });
  }
  const end = new Date(
    Date.parse(input.start) + ((input.days ?? 120) - 1) * 86_400_000,
  )
    .toISOString()
    .slice(0, 10);
  const version = await admin
    .from("contract_versions")
    .update({
      start_date: input.start,
      end_date: end,
      official_value: input.officialValue,
    })
    .eq("project_id", projectId)
    .select("id")
    .single();
  must("versi", version.error);
  const works = await admin
    .from("work_items")
    .insert(input.items.map(() => ({ project_id: projectId })))
    .select("id");
  must("pekerjaan", works.error);
  const itemIds = (works.data ?? []).map((w) => w.id);
  const rows = await admin.from("item_versions").insert(
    input.items.map((item, position) => ({
      ...item,
      contract_version_id: version.data?.id ?? "",
      work_item_id: itemIds[position] ?? "",
      project_id: projectId,
      kind: "item" as const,
      position,
    })),
  );
  must("rab", rows.error);
  await prepareActivation(admin, projectId);
  if (input.targets) {
    const plan = await admin
      .from("plans")
      .select("id")
      .eq("project_id", projectId)
      .single();
    must("jadwal", plan.error);
    const planId = plan.data?.id ?? "";
    must(
      "hapus target",
      (await admin.from("plan_targets").delete().eq("plan_id", planId)).error,
    );
    const priced = itemIds.filter((_, i) => input.items[i]?.unit_price);
    must(
      "target",
      (
        await admin.from("plan_targets").insert(
          priced.flatMap((id) =>
            Object.entries(input.targets ?? {}).map(([week, proportion]) => ({
              plan_id: planId,
              project_id: projectId,
              work_item_id: id,
              week: Number(week),
              proportion,
            })),
          ),
        )
      ).error,
    );
  }
  // Aktivasi lewat akun Administrator sementara, sama seperti di aplikasi.
  const boss = input.mail("aktivasi");
  const bossId = await createUser(admin, boss, "Admin Aktivasi");
  // Tercatat di riwayat proyek: dihapus bersama akun lain setelah proyeknya.
  userIds.aktivasi = bossId;
  must(
    "admin",
    (await admin.from("profiles").update({ is_admin: true }).eq("id", bossId))
      .error,
  );
  const done = await (
    await signedInClient(boss)
  ).rpc("set_project_status", {
    p_project: projectId,
    p_status: "aktif",
    p_reason: "",
    p_operation_id: crypto.randomUUID(),
  });
  must("aktivasi", done.error);
  return { projectId, userIds, itemIds };
}

export interface SealItem {
  id: string;
  daily: string;
  measured?: string;
  reason?: string;
  allocations?: { month: number; volume: string }[];
  /** Pembagian per versi kontrak pada minggu peralihan (CC-08). */
  parts?: { version: string; volume: string }[];
}

/** K1: pengisi dan pengesah orang yang sama pada data uji. */
export const SELF_REASON = "Data uji sintetis";

/** Unggah dan catat satu bukti ukur sintetis pada draf. */
export async function attachEvidence(
  tl: Db,
  projectId: string,
  approvalId: string,
): Promise<void> {
  const id = crypto.randomUUID();
  const path = `${projectId}/${approvalId}/${id}.pdf`;
  const put = await tl.storage
    .from("bukti-ukur")
    .upload(path, new TextEncoder().encode("%PDF-1.4 uji"), {
      contentType: "application/pdf",
    });
  if (put.error) throw new Error(`bukti: ${put.error.message}`);
  const { error } = await tl.rpc("set_measurement_evidence", {
    p_id: id,
    p_approval: approvalId,
    p_path: path,
    p_name: "bukti-uji.pdf",
  });
  if (error) throw new Error(`bukti: ${error.message}`);
}

/** Isi dan sahkan hasil ukur satu minggu lewat fungsi yang sama dengan layar. */
export async function sealWeek(
  tl: Db,
  projectId: string,
  week: number,
  items: readonly SealItem[] = [],
  revisionReason = "",
): Promise<string> {
  const { data, error } = await tl
    .rpc("save_measurement", {
      p_project: projectId,
      p_week: week,
      p_expected_version: 0,
      p_revision_reason: revisionReason,
      p_items: items.map((i) => ({
        work_item_id: i.id,
        daily: i.daily,
        measured: i.measured ?? i.daily,
        reason: i.reason ?? "",
        allocations: i.allocations ?? [],
        parts: i.parts ?? [],
      })),
    })
    .single();
  if (error) throw new Error(`sealWeek ${week} simpan: ${error.message}`);
  // K3: selisih wajib berbukti.
  if (items.some((i) => (i.measured ?? i.daily) !== i.daily))
    await attachEvidence(tl, projectId, data.approval_id);
  const done = await tl.rpc("approve_measurement", {
    p_approval: data.approval_id,
    p_expected_version: data.draft_version,
    p_operation_id: crypto.randomUUID(),
    p_self_reason: SELF_REASON,
  });
  if (done.error) throw new Error(`sealWeek ${week}: ${done.error.message}`);
  return data.approval_id;
}

/**
 * Kalender uji: minggu 1 mulai Rabu (parsial), lima minggu sampai kemarin, dan
 * batas bulan kontrak 1/2 selalu jatuh di tengah minggu 5.
 */
export function testCalendar() {
  const shift = (iso: string, n: number) =>
    new Date(Date.parse(iso) + n * 86_400_000).toISOString().slice(0, 10);
  const today = wibDate();
  const monday = shift(today, -((new Date(today).getUTCDay() + 6) % 7));
  const start = shift(monday, -33);
  const requiredDays = (week: number) =>
    Array.from({ length: 6 }, (_, i) =>
      shift(monday, -35 + 7 * (week - 1) + i),
    ).filter((d) => d >= start);
  return { today, monday, start, shift, requiredDays };
}
