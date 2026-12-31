/**
 * Dukungan data demonstrasi: kredensial lokal, klien per peran, foto simulasi dan
 * laporan harian. Perubahan bisnis memakai akun perannya sendiri lewat fungsi
 * yang sama dengan aplikasi, sehingga RLS dan validasi tetap berlaku. Kunci
 * layanan hanya membaca status dan membuat Administrator pertama.
 */
import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import PDFDocument from "pdfkit";
import sharp from "sharp";
import {
  anonClient,
  type Db,
  serviceClient,
  testEnv,
} from "../src/shared/supabase/test-support";
import {
  CODE,
  type Day,
  type Item,
  ITEMS,
  NAME,
  PEOPLE,
  WHO,
  type Who,
} from "./data";

/** DEMO_ULANG=1: stack terpisah 573xx untuk mengulang alur; demo utama tidak disentuh. */
export const RERUN = process.env.DEMO_ULANG === "1";
const DB_PORT = RERUN ? "57321" : "55321";

/** Hanya database demonstrasi lokal; alamat lain ditolak. */
export function assertLocal(): void {
  const { hostname, port } = new URL(testEnv().url);
  if (!["127.0.0.1", "localhost"].includes(hostname) || port !== DB_PORT)
    throw new Error(
      `Seed demonstrasi hanya untuk Supabase lokal port ${DB_PORT}.`,
    );
}

export function must<T>(
  what: string,
  r: { data: T; error: { message: string } | null },
): NonNullable<T> {
  if (r.error || r.data === null || r.data === undefined)
    throw new Error(`${what}: ${r.error?.message ?? "data kosong"}`);
  return r.data;
}
const check = (what: string, r: { error: { message: string } | null }) => {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
};

const CREDENTIALS = RERUN ? ".env.demo-ulang.local" : ".env.demo.local";

/** Kata sandi acak per akun di berkas yang diabaikan Git; dibuat sekali. */
export function passwords(): Record<Who, string> {
  const key = (who: Who) => `DEMO_${who.toUpperCase()}_PASSWORD`;
  const text = existsSync(CREDENTIALS) ? readFileSync(CREDENTIALS, "utf8") : "";
  const found = new Map(
    text
      .split(/\r?\n/)
      .filter((l) => /^DEMO_\w+=/.test(l))
      .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
  );
  const out = Object.fromEntries(
    WHO.map((who) => [
      who,
      found.get(key(who)) ?? `Demo-${randomBytes(9).toString("base64url")}`,
    ]),
  ) as Record<Who, string>;
  if (WHO.some((who) => !found.has(key(who))))
    writeFileSync(
      CREDENTIALS,
      [
        "# Akun demonstrasi SIM-PIPA-01 di Supabase lokal. Jangan dibagikan atau di-commit.",
        ...WHO.flatMap((who) => [
          "",
          `# ${PEOPLE[who].name} • ${PEOPLE[who].email}`,
          `${key(who)}=${out[who]}`,
        ]),
        "",
      ].join("\n"),
    );
  return out;
}

const clients: Partial<Record<Who, Db>> = {};
/** Klien dengan sesi pengguna itu sendiri (RLS berlaku). */
export async function clientFor(who: Who): Promise<Db> {
  const old = clients[who];
  if (old) return old;
  const db = anonClient();
  const { error } = await db.auth.signInWithPassword({
    email: PEOPLE[who].email,
    password: passwords()[who],
  });
  if (error)
    throw new Error(
      `Gagal masuk sebagai ${PEOPLE[who].email}: ${error.message}. Periksa app/${CREDENTIALS}.`,
    );
  clients[who] = db;
  return db;
}

/** Akun yang sudah ada: kunci → id. */
export async function accounts(): Promise<Partial<Record<Who, string>>> {
  const { data, error } = await serviceClient().auth.admin.listUsers({
    page: 1,
    perPage: 1000,
  });
  if (error) throw new Error(error.message);
  const out: Partial<Record<Who, string>> = {};
  for (const who of WHO) {
    const id = data.users.find((u) => u.email === PEOPLE[who].email)?.id;
    if (id) out[who] = id;
  }
  return out;
}

/** Administrator pertama hanya dapat dibuat lewat peran layanan. */
export async function ensureAdmin(): Promise<void> {
  if ((await accounts()).admin) return;
  const db = serviceClient();
  const made = await db.auth.admin.createUser({
    email: PEOPLE.admin.email,
    password: passwords().admin,
    email_confirm: true,
    user_metadata: { full_name: PEOPLE.admin.name },
  });
  check("akun Administrator", made);
  check(
    "hak Administrator",
    await db
      .from("profiles")
      .update({ is_admin: true })
      .eq("id", made.data.user?.id ?? ""),
  );
}

export async function project() {
  const { data, error } = await serviceClient()
    .from("projects")
    .select("id, name, status")
    .eq("code", CODE)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (data && data.name !== NAME)
    throw new Error(
      `Kode ${CODE} dipakai proyek lain. Seed dihentikan tanpa perubahan.`,
    );
  return data;
}
export async function projectId(): Promise<string> {
  const p = await project();
  if (!p) throw new Error(`Proyek ${CODE} belum dibuat.`);
  return p.id;
}

let itemIds: Map<string, string> | null = null;
export async function itemId(item: Item): Promise<string> {
  if (!itemIds) {
    const db = serviceClient();
    const v = must(
      "versi kontrak",
      await db
        .from("contract_versions")
        .select("id")
        .eq("project_id", await projectId())
        .single(),
    );
    const rows = must(
      "RAB",
      await db.rpc("contract_item_paths", { p_version: v.id }),
    );
    itemIds = new Map(rows.map((r) => [r.path, r.work_item_id]));
  }
  const id = itemIds.get(ITEMS[item].path);
  if (!id) throw new Error(`Pekerjaan ${ITEMS[item].path} tidak ada di RAB.`);
  return id;
}

/** ID tetap agar pengulangan melanjutkan data yang sama. */
function stableId(...parts: string[]): string {
  const h = createHash("sha256").update(parts.join("|")).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** Status laporan satu tanggal menurut database. */
export async function dayState(date: string) {
  const { data, error } = await serviceClient()
    .from("daily_reports")
    .select(
      "id, approved_revision_id, daily_revisions!daily_revisions_report_id_project_id_fkey(id, revision_no, status, closed_as, recap_version, daily_contributions(id, version), daily_notes(id))",
    )
    .eq("project_id", await projectId())
    .eq("report_date", date)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const revisions = [...data.daily_revisions].sort(
    (a, b) => a.revision_no - b.revision_no,
  );
  return {
    id: data.id,
    approved: data.approved_revision_id !== null,
    revisions,
    latest: revisions.at(-1),
    notes: revisions.reduce((n, r) => n + r.daily_notes.length, 0),
  };
}

const CREW = { pelaksana: 1, mandor: 1, operator: 1, tukang: 3, pekerja: 8 };

/** Laporan harian lengkap: dua Inspector mengisi, PIC mengirim, Team Leader menyetujui. */
export async function reportDay(day: Day): Promise<void> {
  const at = `Laporan ${day.date}`;
  if ((await dayState(day.date))?.approved) return;
  const pic = await clientFor("pic");
  const ins = await clientFor("ins");
  const tl = await clientFor("tl");
  const project = await projectId();
  must(
    `${at} buka`,
    await pic.rpc("open_daily_report", {
      p_project: project,
      p_date: day.date,
    }),
  );
  let rev = (await dayState(day.date))?.latest;
  if (!rev) throw new Error(`${at}: revisi tidak ditemukan`);
  if (rev.status !== "menunggu-persetujuan") {
    for (const [i, work] of day.works.entries()) {
      const db = work.by === "pic" ? pic : ins;
      const id = stableId(project, day.date, String(i));
      if (!rev.daily_contributions.some((c) => c.id === id))
        check(
          `${at} pekerjaan`,
          await db.rpc("save_contribution", {
            p_revision: rev.id,
            p_id: id,
            p_expected_version: 0,
            p_work_item: await itemId(work.item),
            p_location: work.location,
            p_description: work.text,
            p_volume: work.volume,
          }),
        );
      const photo = stableId(id, "foto");
      const up = await db.storage
        .from("laporan-foto")
        .upload(
          `${project}/${id}/${photo}.jpg`,
          await photoFor(work.item, day.date, work.location),
          { contentType: "image/jpeg" },
        );
      if (up.error && !/exists/i.test(up.error.message))
        throw new Error(`${at} unggah foto: ${up.error.message}`);
      check(
        `${at} foto`,
        await db.rpc("add_report_photo", {
          p_id: photo,
          p_contribution: id,
          p_name: `${work.item}-${day.date}.jpg`,
        }),
      );
    }
    const idle = day.works.length === 0;
    const [pagi, siang, sore] = (day.weather ?? ["baik", "baik", "baik"]).map(
      (condition) => ({ condition, start: "", end: "" }),
    );
    check(
      `${at} rekap`,
      await pic.rpc("save_daily_recap", {
        p_revision: rev.id,
        p_expected_version: rev.recap_version,
        p_recap: {
          condition: idle ? "dihentikan" : "ada-kegiatan",
          condition_reason: day.stopped ?? "",
          work_start: idle ? "" : "08:00",
          work_end: idle ? "" : "16:30",
          has_material: Boolean(day.materials),
          has_issue: Boolean(day.issues),
          notes: day.notes ?? "",
          workforce: idle ? {} : (day.workforce ?? CREW),
          weather: { pagi, siang, sore },
          materials: (day.materials ?? []).map((m) => ({ reason: "", ...m })),
          issues: day.issues ?? [],
        },
      }),
    );
    rev = (await dayState(day.date))?.latest;
    if (!rev) throw new Error(`${at}: revisi tidak ditemukan`);
    check(
      `${at} kirim`,
      await pic.rpc("submit_daily_report", {
        p_revision: rev.id,
        p_expected_recap: rev.recap_version,
        p_seen: Object.fromEntries(
          rev.daily_contributions.map((c) => [c.id, c.version]),
        ),
        p_operation_id: stableId(rev.id, "kirim"),
      }),
    );
  }
  check(
    `${at} setujui`,
    await tl.rpc("approve_daily_report", {
      p_revision: rev.id,
      p_self_reason: "",
      p_operation_id: stableId(rev.id, "setujui"),
    }),
  );
}

const trench = `<path d="M0 960 L520 560 L760 560 L1280 960 Z" fill="#5b3f2a"/><path d="M170 960 L570 590 L710 590 L1110 960 Z" fill="#3c2918"/>`;
const pipe = (x: number) =>
  `<path d="M${x} 960 L${620 + (x - 560) / 12} 585" stroke="#151a20" stroke-width="54" stroke-linecap="round"/><path d="M${x - 14} 960 L${617 + (x - 560) / 12} 585" stroke="#2f6fb5" stroke-width="7"/>`;
const SCENE: Record<Item, string> = {
  mob: `<rect x="300" y="470" width="420" height="190" rx="14" fill="#e0a21b"/><rect x="560" y="340" width="170" height="150" rx="12" fill="#c98a0c"/><rect x="585" y="365" width="115" height="80" fill="#cfe5f2"/><rect x="260" y="650" width="520" height="80" rx="40" fill="#2d2d2d"/><path d="M310 480 L150 330 L90 520" stroke="#c98a0c" stroke-width="34" fill="none"/><path d="M50 510 h95 l-20 80 h-60 z" fill="#444"/>`,
  ukur: `<path d="M640 480 L560 800 M640 480 L640 810 M640 480 L720 800" stroke="#7a5a2b" stroke-width="14"/><rect x="600" y="410" width="80" height="75" rx="10" fill="#e8c21a"/><path d="M160 870 H1140" stroke="#d33" stroke-width="5" stroke-dasharray="26 14"/><g fill="#d33"><rect x="205" y="780" width="16" height="100"/><rect x="1005" y="780" width="16" height="100"/></g>`,
  galian: `${trench}<path d="M760 560 q130 -150 300 -30 l140 90 z" fill="#8a6239"/>`,
  adaan: [0, 1, 2]
    .flatMap((r) =>
      Array.from(
        { length: 7 - r },
        (_, i) =>
          `<circle cx="${340 + i * 100 + r * 50}" cy="${790 - r * 86}" r="48" fill="#151a20"/><circle cx="${340 + i * 100 + r * 50}" cy="${790 - r * 86}" r="33" fill="#6b7785"/>`,
      ),
    )
    .join(""),
  pasang: `${trench}${pipe(640)}`,
  urug: `${trench}${pipe(640)}<path d="M240 960 L575 640 Q650 610 705 650 L1040 960 Z" fill="#a07a4c"/><rect x="600" y="520" width="70" height="170" rx="10" fill="#d33"/><rect x="570" y="690" width="130" height="34" fill="#333"/>`,
  uji: `<path d="M120 780 H1160" stroke="#151a20" stroke-width="70"/><rect x="600" y="600" width="40" height="170" fill="#888"/><circle cx="620" cy="500" r="120" fill="#fff" stroke="#444" stroke-width="16"/><path d="M620 500 L690 430" stroke="#d33" stroke-width="12"/><circle cx="620" cy="500" r="12" fill="#444"/>`,
  bersih: `<path d="M0 960 L560 560 L720 560 L1280 960 Z" fill="#8f9499"/><path d="M640 580 V950" stroke="#fff" stroke-width="14" stroke-dasharray="50 34"/><g fill="#e8701a"><path d="M230 860 l45 -130 l45 130 z"/><path d="M960 860 l45 -130 l45 130 z"/></g>`,
};
const dateText = (iso: string) =>
  new Intl.DateTimeFormat("id-ID", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(iso));

/** Ilustrasi 1280 × 960 dengan tanda jelas bahwa ini bukan foto lapangan. */
export function photoFor(
  item: Item,
  date: string,
  location: string,
): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="960">
    <rect width="1280" height="560" fill="#bcd9ea"/><rect y="540" width="1280" height="420" fill="#93a865"/>
    <path d="M0 545 Q220 440 460 540 T980 530 T1280 545 Z" fill="#6f8f56"/>${SCENE[item]}
    <rect width="1280" height="86" fill="#0f2f4a"/><rect y="850" width="1280" height="110" fill="#0f2f4a" opacity="0.88"/>
    <g fill="#fff" font-family="Arial, sans-serif"><text x="32" y="57" font-size="38" font-weight="700">FOTO SIMULASI • bukan dokumentasi lapangan</text>
    <text x="32" y="895" font-size="32" font-weight="700">${ITEMS[item].label}</text><text x="32" y="936" font-size="27">${location} • ${dateText(date)}</text></g></svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 82 }).toBuffer();
}

export const logo = (text: string, color: string): Promise<Buffer> =>
  sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320"><circle cx="160" cy="160" r="150" fill="${color}"/><circle cx="160" cy="160" r="128" fill="none" stroke="#fff" stroke-width="6"/><text x="160" y="150" font-size="60" font-weight="700" font-family="Arial" fill="#fff" text-anchor="middle">${text}</text><text x="160" y="205" font-size="34" font-family="Arial" fill="#fff" text-anchor="middle">SIMULASI</text></svg>`,
    ),
  )
    .png()
    .toBuffer();

/** Lampiran bukti ukur sintetis minggu 2. */
export function evidencePdf(): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 56 });
    const parts: Buffer[] = [];
    doc.on("data", (b: Buffer) => parts.push(b));
    doc.on("end", () => resolve(Buffer.concat(parts)));
    doc.on("error", reject);
    doc.fontSize(15).text("CATATAN PENGUKURAN BERSAMA (SIMULASI)");
    doc.moveDown().fontSize(11);
    doc.text(`${CODE} - ${NAME}`);
    doc.text("Minggu 2, 5-11 Oktober 2026");
    doc.moveDown();
    doc.text("Pemasangan pipa HDPE: tercatat 94 m, hasil ukur 90 m.");
    doc.text("4 m belum tersambung sempurna dan dihitung minggu berikutnya.");
    doc.moveDown();
    doc.text("Dokumen sintetis untuk demonstrasi, bukan berita acara resmi.");
    doc.end();
  });
}
