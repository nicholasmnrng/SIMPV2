/**
 * U11 • Isi data uji, lalu periksa hasil pemulihannya lewat akun biasa. Urutan
 * kosong → isi → cadangkan → kosong → pulihkan diatur scripts/test-recovery.mjs.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  approveDay,
  type Db,
  sealWeek,
  seedActiveProject,
  serviceClient,
  signedInClient,
  testCalendar,
} from "./test-support";

const STATE = `${process.env.RECOVERY_DIR}/acuan.json`;
const mail = (who: string) => `${who}.pulih@uji.simp.local`;
const sha = (b: ArrayBuffer) =>
  createHash("sha256").update(Buffer.from(b)).digest("hex");

interface Snapshot {
  projectId: string;
  overview: unknown;
  photos: { path: string; sha: string }[];
}

/** Yang dibaca pengguna: angka resmi dan isi foto, lewat RLS akunnya sendiri. */
async function read(db: Db, projectId: string): Promise<Snapshot> {
  const overview = await db.rpc("get_official_overview", {
    p_project: projectId,
  });
  if (overview.error) throw new Error(overview.error.message);
  const rows = await db
    .from("daily_photos")
    .select("path")
    .eq("project_id", projectId)
    .order("path");
  if (rows.error) throw new Error(rows.error.message);
  const photos = [];
  for (const { path } of rows.data) {
    const file = await db.storage.from("laporan-foto").download(path);
    if (file.error) throw new Error(`${path}: ${file.error.message}`);
    photos.push({ path, sha: sha(await file.data.arrayBuffer()) });
  }
  return { projectId, overview: overview.data, photos };
}

describe.runIf(process.env.RECOVERY_PHASE === "isi")("isi data uji", () => {
  it("proyek aktif dengan laporan, foto dan dua minggu disahkan", async () => {
    const { start, requiredDays } = testCalendar();
    const { projectId, itemIds } = await seedActiveProject(serviceClient(), {
      code: "UJI-PULIH",
      name: "Jaringan Pipa Uji Pemulihan",
      start,
      mail,
      people: {
        tl: { name: "Rina Team Leader", role: "team_leader" },
        ani: { name: "Ani Inspector", role: "inspector", pic: true },
        oka: { name: "Oka Owner", role: "owner" },
        luar: { name: "Luar Proyek" },
      },
      items: [
        {
          code: "1",
          description: "Pemasangan pipa",
          unit: "m",
          volume: 1000,
          unit_price: 50_000,
        },
      ],
    });
    const tl = await signedInClient(mail("tl"));
    const pipe = itemIds[0] ?? "";
    for (const week of [1, 2]) {
      for (const [i, day] of requiredDays(week).entries())
        await approveDay(tl, projectId, day, i < 2 ? { [pipe]: "100" } : {});
      await sealWeek(tl, projectId, week, [{ id: pipe, daily: "200" }]);
    }
    const snapshot = await read(tl, projectId);
    expect(snapshot.photos).toHaveLength(4);
    writeFileSync(STATE, JSON.stringify(snapshot));
  });
});

describe.runIf(process.env.RECOVERY_PHASE === "periksa")(
  "setelah dipulihkan",
  () => {
    const before = () =>
      JSON.parse(readFileSync(STATE, "utf8")) as unknown as Snapshot;

    it("akun lama dapat masuk; angka resmi dan isi foto sama", async () => {
      const old = before();
      const tl = await signedInClient(mail("tl"));
      expect(await read(tl, old.projectId)).toEqual(old);
    });

    it("hak akses tetap: Owner membaca yang disetujui, pihak luar tidak", async () => {
      const old = before();
      const path = old.photos[0]?.path ?? "";
      const oka = await signedInClient(mail("oka"));
      expect(
        (await oka.storage.from("laporan-foto").download(path)).error,
      ).toBeNull();
      const luar = await signedInClient(mail("luar"));
      expect(
        (await luar.storage.from("laporan-foto").download(path)).error,
      ).not.toBeNull();
      const seen = await luar.from("projects").select("id");
      expect(seen.data).toEqual([]);
    });

    it("pekerjaan dapat dilanjutkan: minggu 3 diisi dan disahkan", async () => {
      const old = before();
      const tl = await signedInClient(mail("tl"));
      const item = await tl
        .from("item_versions")
        .select("work_item_id")
        .eq("project_id", old.projectId)
        .single();
      const pipe = item.data?.work_item_id ?? "";
      const days = testCalendar().requiredDays(3);
      for (const [i, day] of days.entries())
        await approveDay(tl, old.projectId, day, i ? {} : { [pipe]: "50" });
      await sealWeek(tl, old.projectId, 3, [{ id: pipe, daily: "50" }]);
    });
  },
);
