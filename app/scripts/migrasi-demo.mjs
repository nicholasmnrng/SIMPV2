/**
 * T16 • Pindahkan subset demonstrasi: SIM-PIPA-01 dan enam akun demo.
 *
 * node scripts/migrasi-demo.mjs ekspor   database demo (553xx), hanya baca → paket
 * node scripts/migrasi-demo.mjs muat     paket → database tujuan, satu transaksi
 * node scripts/migrasi-demo.mjs periksa  bandingkan tujuan dengan paket
 *
 * Tujuan bawaan: stack uji lokal. Untuk tujuan lain isi MIGRASI_DB_URL,
 * MIGRASI_API_URL dan MIGRASI_SECRET_KEY di terminal (jangan disimpan di repo).
 * Tujuan harus kosong dan sudah memuat semua migrasi; database demo ditolak.
 * Paket memuat hash kata sandi, sehingga disimpan di luar repository.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { API_URL, root, testEnvironment } from "./uji-env.mjs";

const PROJECT_CODE = "SIM-PIPA-01";
const ACCOUNTS = [
  "demo.admin",
  "demo.teamleader",
  "demo.pic",
  "demo.inspector",
  "demo.engineer",
  "demo.owner",
].map((name) => `${name}@simp.local`);
/** Angka yang harus tercapai di tujuan. */
const EXPECTED = {
  proyek: 1,
  akun: 6,
  pekerjaan: 8,
  laporan_disetujui: 27,
  minggu_disahkan: 5,
  rekap: 1,
  dokumen: 35,
  progres: 100,
};
const DIR = `${root}/../../paket-migrasi-sim-pipa-01`;
const SOURCE = "supabase_db_simp-v2";
const SOURCE_API = "http://127.0.0.1:55321";

const say = (text) => console.log(`• ${text}`);
const sha = (b) => createHash("sha256").update(b).digest("hex");
function ensure(ok, message) {
  if (!ok) throw new Error(message);
}
/** psql dari kontainer lokal; url kosong = database demo. */
function psql(script, url) {
  return execFileSync(
    "docker",
    [
      "exec",
      "-i",
      ...(url ? ["-e", "TUJUAN"] : []),
      SOURCE,
      ...(url
        ? ["sh", "-c", 'psql "$TUJUAN" -X -q -A -t -v ON_ERROR_STOP=1']
        : ["psql", "-U", "postgres", "-X", "-q", "-A", "-t"].concat([
            "-v",
            "ON_ERROR_STOP=1",
          ])),
    ],
    {
      input: script,
      env: { ...process.env, TUJUAN: url ?? "" },
      maxBuffer: 256 * 1024 * 1024,
      stdio: ["pipe", "pipe", "inherit"],
    },
  ).toString("utf8");
}
const bucketClient = (url, key) =>
  createClient(url, key, { auth: { persistSession: false } }).storage;
async function download(storage, f) {
  const { data, error } = await storage.from(f.bucket).download(f.path);
  if (error) throw new Error(`${f.bucket}/${f.path}: ${error.message}`);
  return Buffer.from(await data.arrayBuffer());
}
/** Beberapa permintaan sekaligus, agar tidak satu per satu lewat jaringan. */
async function each(list, task, width = 6) {
  const queue = [...list.entries()];
  await Promise.all(
    Array.from({ length: width }, async () => {
      for (let next; (next = queue.shift());) await task(next[1], next[0]);
    }),
  );
}

const quoted = (list) => list.map((v) => `'${v}'`).join(",");
const PROJECT = `(select id from public.projects where code = '${PROJECT_CODE}')`;
const USERS = `(select id from auth.users where email in (${quoted(ACCOUNTS)}))`;
function filterOf(table) {
  if (table === "auth.users" || table === "public.profiles")
    return `id in ${USERS}`;
  if (table === "auth.identities") return `user_id in ${USERS}`;
  if (table === "public.projects") return `id = ${PROJECT}`;
  // Riwayat pembuatan akun tidak bertaut ke proyek; ikut hanya untuk akun demo.
  if (table === "public.audit_events")
    return `project_id = ${PROJECT} or (project_id is null and operation = 'account.created' and changes->>'user_id' in (select id::text from auth.users where email in (${quoted(ACCOUNTS)})))`;
  return `project_id = ${PROJECT}`;
}
const hashQuery = (t) =>
  `select '${t.name}', count(*) || ':' || coalesce(md5(string_agg(h, '' order by h)), '') from (select md5(row(${t.columns.join(", ")})::text) h from ${t.name}${t.where ? ` where ${t.where}` : ""}) x;`;
const parseHashes = (out) =>
  Object.fromEntries(
    out
      .trim()
      .split(/\r?\n/)
      .map((l) => l.split("|")),
  );
const SETTINGS =
  "set local timezone = 'UTC'; set local datestyle = 'ISO, YMD'; set local extra_float_digits = 1;";

async function exportSubset() {
  // Tanpa kolom generated; nama kolom dibawa agar tidak bergantung urutan.
  const tables = JSON.parse(
    psql(`select json_agg(json_build_object('name', t, 'columns', c) order by t) from (
      select format('%I.%I', k.table_schema, k.table_name) t, json_agg(quote_ident(column_name) order by ordinal_position) c
      from information_schema.columns k join information_schema.tables b using (table_schema, table_name)
      where b.table_type = 'BASE TABLE' and is_generated = 'NEVER'
        and (k.table_schema = 'public' or (k.table_schema = 'auth' and k.table_name in ('users', 'identities')))
      group by 1) x;`),
  ).map((t) => ({ ...t, where: filterOf(t.name) }));
  const copy = tables
    .map(
      (t) =>
        `\\echo 'copy ${t.name} (${t.columns.join(", ")}) from stdin;'\ncopy (select ${t.columns.join(", ")} from ${t.name} where ${t.where}) to stdout;\n\\echo '\\\\.'`,
    )
    .join("\n");
  const SEP = "--PISAH--";
  const [data, hashes, meta] = psql(
    `begin isolation level repeatable read read only; ${SETTINGS}
${copy}
\\echo ${SEP}
${tables.map(hashQuery).join("\n")}
\\echo ${SEP}
select json_build_object(
  'token', (select count(*) from auth.users where id in ${USERS} and coalesce(confirmation_token, '') || coalesce(recovery_token, '') || coalesce(email_change_token_new, '') || coalesce(email_change_token_current, '') || coalesce(reauthentication_token, '') <> ''),
  'urut', (select last_value from public.audit_events_id_seq),
  'migrasi', (select json_agg(version order by version) from supabase_migrations.schema_migrations),
  'berkas', (select json_agg(json_build_object('bucket', bucket_id, 'path', name, 'type', metadata->>'mimetype') order by bucket_id, name) from storage.objects where name like ${PROJECT}::text || '/%'),
  'arsip', (select json_agg(json_build_object('id', id, 'pdf', pdf_sha256, 'xlsx', xlsx_sha256)) from public.publications where project_id = ${PROJECT}),
  'proyek', ${PROJECT});
rollback;`,
  ).split(new RegExp(`${SEP}\\r?\\n`));
  const info = JSON.parse(meta);
  ensure(info.token === 0, "Akun masih memuat token sekali pakai.");
  const env = readFileSync(`${root}/.env.local`, "utf8");
  const key = /^SUPABASE_SERVICE_ROLE_KEY=["']?([^"'\r\n]+)/m.exec(env)?.[1];
  ensure(env.includes(SOURCE_API) && key, "Kunci database demo tidak ada.");
  const storage = bucketClient(SOURCE_API, key);
  mkdirSync(`${DIR}/berkas`, { recursive: true });
  // Paket berada di dalam folder rumah yang juga repo Git lain.
  writeFileSync(`${DIR}/.gitignore`, "*\n");
  await each(info.berkas, async (f, i) => {
    const body = await download(storage, f);
    Object.assign(f, { file: String(i), size: body.length, sha256: sha(body) });
    writeFileSync(`${DIR}/berkas/${i}`, body);
  });
  checkArchive(info);
  const manifest = {
    ...info,
    tables: tables.map(({ name, columns }) => ({ name, columns })),
    isi: parseHashes(hashes),
    dataSha256: sha(data),
  };
  writeFileSync(`${DIR}/data.sql`, data);
  writeFileSync(`${DIR}/manifest.json`, JSON.stringify(manifest, null, 1));
  summary("Paket", manifest);
}

/** Setiap dokumen terbit: sidik PDF dan Excel sama dengan isi berkasnya. */
function checkArchive({ arsip, berkas, proyek }) {
  const byPath = new Map(berkas.map((f) => [f.path, f]));
  let matched = 0;
  for (const p of arsip)
    for (const ext of ["pdf", "xlsx"]) {
      const f = byPath.get(`${proyek}/${p.id}.${ext}`);
      ensure(f?.sha256 === p[ext], `Sidik arsip berbeda: ${p.id}.${ext}`);
      matched++;
    }
  say(`Sidik arsip cocok: ${matched}`);
  ensure(matched === EXPECTED.dokumen * 2, "Jumlah sidik arsip tidak sesuai.");
}
function summary(label, m) {
  const counts = Object.entries(m.isi).map(([t, v]) => [t, parseInt(v, 10)]);
  const filled = counts.filter(([, n]) => n > 0);
  say(
    `${label}: ${counts.length} tabel (${filled.length} terisi), ${counts.reduce((n, [, c]) => n + c, 0)} baris, ${m.berkas.length} berkas (${m.berkas.reduce((n, f) => n + f.size, 0)} byte)`,
  );
  say(filled.map(([t, n]) => `${t.replace("public.", "")} ${n}`).join(", "));
}
function readPackage() {
  ensure(existsSync(`${DIR}/manifest.json`), "Paket belum ada.");
  const manifest = JSON.parse(readFileSync(`${DIR}/manifest.json`, "utf8"));
  const data = readFileSync(`${DIR}/data.sql`, "utf8");
  ensure(sha(data) === manifest.dataSha256, "Data paket berubah.");
  ensure(
    readdirSync(`${DIR}/berkas`).length === manifest.berkas.length,
    "Jumlah berkas paket berubah.",
  );
  return { manifest, data };
}
function target() {
  const url = process.env.MIGRASI_DB_URL;
  if (!url)
    return {
      name: "stack uji lokal",
      db: "postgresql://postgres:postgres@host.docker.internal:56322/postgres",
      api: API_URL,
      key: testEnvironment().SUPABASE_SERVICE_ROLE_KEY,
    };
  const api = process.env.MIGRASI_API_URL;
  const key = process.env.MIGRASI_SECRET_KEY;
  ensure(api && key, "MIGRASI_API_URL dan MIGRASI_SECRET_KEY wajib diisi.");
  ensure(!/:553\d\d\b/.test(url + api), "Database demo tidak boleh ditimpa.");
  return { name: new URL(api).host, db: url, api, key };
}

/** Semua foreign key diperiksa dari katalog karena mode replica melewatinya. */
const CHECK_RELATIONS = `do $$
declare c record; bad bigint; n int := 0;
begin
  for c in
    select con.conrelid::regclass child, con.confrelid::regclass parent, con.conname,
      string_agg(format('a.%I is not null', x.attname), ' and ') filled,
      string_agg(format('b.%I = a.%I', y.attname, x.attname), ' and ') matched
    from pg_constraint con
    cross join lateral unnest(con.conkey, con.confkey) as k(child_no, parent_no)
    join pg_attribute x on x.attrelid = con.conrelid and x.attnum = k.child_no
    join pg_attribute y on y.attrelid = con.confrelid and y.attnum = k.parent_no
    where con.contype = 'f' and (con.connamespace = 'public'::regnamespace
      or con.conrelid = 'auth.identities'::regclass)
    group by con.oid, con.conrelid, con.confrelid, con.conname
  loop
    execute format('select count(*) from %s a where %s and not exists (select 1 from %s b where %s)',
      c.child, c.filled, c.parent, c.matched) into bad;
    if bad > 0 then raise exception 'Relasi % pada %: % baris tanpa induk', c.conname, c.child, bad; end if;
    n := n + 1;
  end loop;
  if n = 0 or n <> (select count(*) from pg_constraint where contype = 'f'
    and (connamespace = 'public'::regnamespace or conrelid = 'auth.identities'::regclass))
  then raise exception 'Hanya % relasi diperiksa', n; end if;
  perform set_config('migrasi.relasi', n::text, true);
end $$;`;
const TARGETS = `select json_build_object(
  'proyek', (select count(*) from public.projects where code = '${PROJECT_CODE}' and status = 'aktif'),
  'akun', (select count(*) from auth.users u join public.profiles using (id) join auth.identities i on i.user_id = u.id where u.email in (${quoted(ACCOUNTS)})),
  'pekerjaan', (select count(*) from public.item_versions where kind = 'item'),
  'laporan_disetujui', (select count(*) from public.daily_reports where approved_revision_id is not null),
  'minggu_disahkan', (select count(*) from public.measurement_periods where active_approval_id is not null),
  'rekap', (select count(*) from public.monthly_recaps),
  'dokumen', (select count(*) from public.publications),
  'progres', (select round(100 * sum(m.v * i.unit_price) / (select sum(volume * unit_price) from public.item_versions where kind = 'item'), 6)::float
    from (select work_item_id, sum(measured_volume) v from public.measured_items
      join public.measurement_periods p on p.active_approval_id = approval_id group by 1) m
    join public.item_versions i using (work_item_id)));`;
function checkTargets(found) {
  for (const [k, v] of Object.entries(EXPECTED))
    ensure(found[k] === v, `${k}: ${found[k]}, seharusnya ${v}`);
  say(`Target cocok: ${JSON.stringify(found)}`);
}
function checkContents(found, manifest) {
  const different = Object.keys({ ...found, ...manifest.isi }).filter(
    (t) => found[t] !== manifest.isi[t],
  );
  ensure(!different.length, `Isi tabel berbeda: ${different.join(", ")}`);
}

async function load() {
  const { manifest, data } = readPackage();
  const to = target();
  say(`Tujuan: ${to.name}`);
  const names = manifest.tables.map((t) => t.name);
  const state = JSON.parse(
    psql(
      `select json_build_object('versi', current_setting('server_version_num')::int / 10000,
        'migrasi', (select json_agg(version order by version) from supabase_migrations.schema_migrations),
        'baris', (${names.map((n) => `(select count(*) from ${n})`).join(" + ")}),
        'berkas', (select count(*) from storage.objects));`,
      to.db,
    ),
  );
  ensure(state.versi === 17, `PostgreSQL ${state.versi}, seharusnya 17.`);
  ensure(
    JSON.stringify(state.migrasi) === JSON.stringify(manifest.migrasi),
    "Migrasi tujuan tidak sama dengan sumber.",
  );
  ensure(
    !state.baris && !state.berkas,
    `Tujuan tidak kosong: ${state.baris} baris, ${state.berkas} berkas.`,
  );
  // Isi dan relasi diperiksa sebelum commit; satu selisih membatalkan semuanya.
  const values = Object.entries(manifest.isi)
    .map(([t, v]) => `('${t}', '${v}')`)
    .join(",");
  const out = psql(
    `begin; ${SETTINGS}
set local session_replication_role = replica;
${data}
select setval('public.audit_events_id_seq', ${Number(manifest.urut)}) \\g /dev/null
set local session_replication_role = origin;
create temp table hasil (t text, v text) on commit drop;
${manifest.tables.map((t) => hashQuery(t).replace(/^/, "insert into hasil ")).join("\n")}
do $$ declare beda text; begin
  select string_agg(coalesce(h.t, s.t), ', ') into beda from hasil h
    full join (values ${values}) s(t, v) on s.t = h.t where h.v is distinct from s.v;
  if beda is not null then raise exception 'Isi tabel berbeda: %', beda; end if;
end $$;
${CHECK_RELATIONS}
select current_setting('migrasi.relasi');
commit;`,
    to.db,
  );
  say(`Transaksi disimpan; ${out.trim()} relasi valid, isi setiap tabel sama`);
  const storage = bucketClient(to.api, to.key);
  await each(manifest.berkas, async (f) => {
    const { error } = await storage
      .from(f.bucket)
      .upload(f.path, readFileSync(`${DIR}/berkas/${f.file}`), {
        contentType: f.type,
      });
    if (error) throw new Error(`${f.bucket}/${f.path}: ${error.message}`);
  });
  say(`${manifest.berkas.length} berkas diunggah`);
  await verify();
}

async function verify() {
  const { manifest } = readPackage();
  const to = target();
  checkContents(
    parseHashes(
      psql(
        `begin read only; ${SETTINGS}\n${manifest.tables.map(hashQuery).join("\n")}\nrollback;`,
        to.db,
      ),
    ),
    manifest,
  );
  psql(`begin; ${CHECK_RELATIONS} rollback;`, to.db);
  checkTargets(JSON.parse(psql(TARGETS, to.db)));
  const stored = JSON.parse(
    psql(
      "select coalesce(json_agg(json_build_object('bucket', bucket_id, 'path', name, 'type', metadata->>'mimetype') order by bucket_id, name), '[]') from storage.objects;",
      to.db,
    ),
  );
  const storage = bucketClient(to.api, to.key);
  await each(stored, async (f) => {
    const body = await download(storage, f);
    Object.assign(f, { size: body.length, sha256: sha(body) });
  });
  const key = (f) => [f.bucket, f.path, f.type, f.size, f.sha256].join("|");
  ensure(
    stored.map(key).sort().join("\n") ===
      manifest.berkas.map(key).sort().join("\n"),
    "Berkas di tujuan berbeda dari paket.",
  );
  checkArchive({ ...manifest, berkas: stored });
  summary("Tujuan", { ...manifest, berkas: stored });
}

const run = { ekspor: exportSubset, muat: load, periksa: verify }[
  process.argv[2]
];
try {
  ensure(run, "Gunakan: ekspor, muat atau periksa.");
  await run();
} catch (e) {
  console.error(`Gagal: ${e instanceof Error ? e.message : e}`);
  process.exitCode = 1;
}
