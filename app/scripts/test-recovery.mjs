/**
 * U11 • Skema dari nol dua kali dan pemulihan cadangan, hanya pada stack uji
 * `simp-v2-uji` (563xx). Database uji dikosongkan; database lain tidak disentuh.
 * Stack harus sudah berjalan: npx supabase start --workdir .supabase-uji
 *
 * npm run test:recovery
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import {
  PROJECT,
  root,
  supabase,
  testEnvironment,
  WORKDIR,
} from "./uji-env.mjs";

const DIR = `${root}/${WORKDIR}/pemulihan`;
const env = { ...testEnvironment(), RECOVERY_DIR: DIR };
mkdirSync(DIR, { recursive: true });

const inDb = (command, input) =>
  execFileSync("docker", ["exec", "-i", `supabase_db_${PROJECT}`, ...command], {
    input,
    maxBuffer: 256 * 1024 * 1024,
  });
const sql = (query, user = "postgres") =>
  inDb(
    ["psql", "-U", user, "-d", "postgres", "-X", "-q", "-A", "-t", "-1"].concat(
      ["-v", "ON_ERROR_STOP=1"],
    ),
    query,
  )
    .toString("utf8")
    .trim();
const dump = (...args) =>
  inDb(["pg_dump", "-U", "postgres", "-d", "postgres", ...args]);
const sha = (b) => createHash("sha256").update(b).digest("hex");
const say = (text) => console.log(`• ${text}`);
function ensure(ok, message) {
  if (!ok) throw new Error(message);
}

const storage = () =>
  createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  }).storage;

const tables = () =>
  sql(
    "select format('%I.%I', schemaname, tablename) from pg_tables where schemaname = 'public' union all values ('auth.users'), ('auth.identities') order by 1",
  ).split(/\r?\n/);
/** Jumlah dan sidik isi setiap tabel, tidak bergantung urutan baris. */
const contents = () =>
  JSON.parse(
    sql(
      `select json_object_agg(t, v) from (${tables()
        .map(
          (t) =>
            `select '${t}' t, count(*) || ':' || coalesce(md5(string_agg(md5(r::text), '' order by md5(r::text))), '') v from ${t} r`,
        )
        .join(" union all ")}) x`,
    ),
  );
const files = () =>
  JSON.parse(
    sql(
      "select coalesce(json_agg(json_build_object('bucket', bucket_id, 'path', name, 'type', metadata->>'mimetype') order by bucket_id, name), '[]') from storage.objects",
    ),
  );

/** Reset memulai ulang layanan; tunggu akun dan penyimpanan menjawab lagi. */
async function ready() {
  const headers = { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY };
  for (const path of ["auth/v1/health", "storage/v1/status", "rest/v1/"]) {
    const until = Date.now() + 60_000;
    for (;;) {
      const res = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/${path}`, {
        headers,
      }).catch(() => null);
      if (res && res.status < 500) break;
      ensure(Date.now() < until, `Layanan ${path} tidak siap setelah reset.`);
      await new Promise((done) => setTimeout(done, 500));
    }
  }
}

async function fromZero(label) {
  supabase("db reset", ["ignore", "ignore", "ignore"]);
  await ready();
  const filled = Object.entries(contents()).filter(
    ([, v]) => !v.startsWith("0:"),
  );
  ensure(!filled.length, `Tabel tidak kosong: ${JSON.stringify(filled)}`);
  ensure(!files().length, "Penyimpanan berkas tidak kosong.");
  // pg_dump menulis token acak \restrict pada setiap keluaran.
  const schema = dump("--schema-only", "-n", "public")
    .toString("utf8")
    .replace(/^\\(un)?restrict .*$/gm, "");
  say(
    `${label}: ${tables().length} tabel kosong, skema ${sha(schema).slice(0, 12)}`,
  );
  return schema;
}

function phase(name) {
  execFileSync(
    process.execPath,
    [
      "node_modules/vitest/vitest.mjs",
      "run",
      "--config",
      "vitest.recovery.config.mts",
    ],
    { cwd: root, stdio: "inherit", env: { ...env, RECOVERY_PHASE: name } },
  );
}

const first = await fromZero("Dari nol ke-1");
phase("isi");

// Cadangan: data aplikasi dan akun dari database, isi berkas dari penyimpanan.
const before = contents();
const data = Buffer.concat([
  dump("--data-only", "-t", "auth.users", "-t", "auth.identities"),
  dump("--data-only", "-n", "public"),
]);
writeFileSync(`${DIR}/data.sql`, data);
const saved = [];
for (const f of files()) {
  const { data: blob, error } = await storage().from(f.bucket).download(f.path);
  if (error) throw new Error(`${f.path}: ${error.message}`);
  saved.push({ ...f, body: Buffer.from(await blob.arrayBuffer()) });
}
say(`Cadangan: ${data.length} byte data, ${saved.length} berkas`);

ensure(
  (await fromZero("Dari nol ke-2")) === first,
  "Skema dua kali dari nol berbeda.",
);

// Pemicu dimatikan hanya selama memuat: data lama tidak diproses ulang.
sql(`set session_replication_role = replica;\n${data.toString("utf8")}`);
for (const f of saved) {
  const { error } = await storage()
    .from(f.bucket)
    .upload(f.path, f.body, { contentType: f.type });
  if (error) throw new Error(`${f.path}: ${error.message}`);
}
const after = contents();
const different = Object.keys({ ...before, ...after }).filter(
  (t) => before[t] !== after[t],
);
ensure(!different.length, `Isi tabel berbeda: ${different.join(", ")}`);
for (const f of saved) {
  const { data: blob, error } = await storage().from(f.bucket).download(f.path);
  ensure(
    !error && sha(Buffer.from(await blob.arrayBuffer())) === sha(f.body),
    `Berkas berbeda: ${f.path}`,
  );
}
const rows = Object.values(after).reduce((n, v) => n + parseInt(v, 10), 0);
say(
  `Dipulihkan: ${rows} baris di ${Object.keys(after).length} tabel dan ${saved.length} berkas, semuanya sama`,
);
phase("periksa");
// Tes database lain mengharapkan database uji yang kosong.
await fromZero("Dibersihkan");
say("U11 lulus.");
