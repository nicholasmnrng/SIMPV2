"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchDailyReport,
  saveDailyReport,
  submitDailyReport,
  uploadReportPhoto,
} from "@/features/reports/daily-actions";
import {
  type Conflict,
  diffReport,
  hasChanges,
  mergeReport,
  type ReportSnapshot,
  resolveConflict,
  withActivity,
  withRecap,
} from "@/features/reports/sync";
import type {
  DailyReport,
  PhotoLocation,
  ReportPhoto,
} from "@/features/reports/types";
import { isEditable } from "@/features/reports/workflow";
import { notificationsChanged } from "@/features/notifications/signal";
import { actionFailure } from "@/shared/action-error";
import { registerUnsaved } from "@/shared/unsaved";
import type { ActivityHandlers } from "./components/activities-section";
import type { ReportPatch } from "./components/report-form-view";
import { locatePhoto } from "./photo-location";
import { compressPhoto, newUuid } from "./photo-utils";

const SAVE_DELAY_MS = 1200;
/** Entri rekan dimuat berkala selama halaman terlihat dan tidak ada isian tertunda. */
const POLL_MS = 20_000;
const OFFLINE = "Belum tersimpan. Periksa koneksi, lalu coba lagi.";

export interface SyncTarget {
  projectId: string;
  projectCode: string;
  date: string;
  pic: string;
  userId: string;
  userName: string;
  itemIds: Record<string, string>;
}

type SaveState =
  | { kind: "saved"; at: string }
  | { kind: "saving" }
  | { kind: "error"; message: string };

/**
 * State formulir laporan yang tersimpan otomatis per bagian ke database.
 * Isian lokal hanya diganti bila pengguna memilihnya (lihat sync.ts).
 */
export function useReportSync(initial: ReportSnapshot, target: SyncTarget) {
  const router = useRouter();
  const [report, setReport] = useState(initial.report);
  const [save, setSave] = useState<SaveState>({
    kind: "saved",
    at: initial.report.updatedAt,
  });
  const [conflicts, setConflicts] = useState<Conflict[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const local = useRef(initial.report);
  const base = useRef(initial);
  const server = useRef(initial);
  const held = useRef<Conflict[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const running = useRef<Promise<boolean> | null>(null);
  const files = useRef(
    new Map<string, { file: File; location: Promise<PhotoLocation | null> }>(),
  );
  const uploading = useRef(0);
  /** Penyimpanan terakhir tidak sampai ke server; dicoba lagi berkala. */
  const unsent = useRef(false);
  const operation = useRef<string | null>(null);

  const show = useCallback((r: DailyReport) => {
    local.current = r;
    setReport(r);
  }, []);
  const changes = useCallback(
    () =>
      diffReport(
        base.current,
        local.current,
        new Set(held.current.map((c) => c.key)),
      ),
    [],
  );

  /** Muat keadaan server lalu gabungkan tanpa menimpa isian lokal. */
  const pull = useCallback(async (): Promise<boolean> => {
    let latest: ReportSnapshot | null;
    try {
      latest = await fetchDailyReport({
        code: target.projectCode,
        date: target.date,
        pic: target.pic,
      });
    } catch {
      return false;
    }
    if (!latest) return false;
    const pendingBefore = changes();
    server.current = latest;
    if (!isEditable(latest.report)) {
      // Dikirim oleh orang lain: tampilkan yang terkirim, jelaskan yang tertinggal.
      if (hasChanges(pendingBefore) || pendingBefore.invalid.length)
        setNotice(
          "Laporan sudah dikirim sebelum perubahan terakhir Anda tersimpan. Sampaikan perubahan itu kepada PIC atau Team Leader.",
        );
      // Tidak ada yang tertinggal: ganti ke halaman pemeriksaan.
      else router.refresh();
      base.current = latest;
      held.current = [];
      setConflicts([]);
      show(latest.report);
      return true;
    }
    if (latest.revisionId !== base.current.revisionId) {
      // Dikembalikan atau revisinya dibatalkan: ID pekerjaan versi ini berbeda,
      // jadi isian lama tidak dapat digabung otomatis.
      setNotice(
        hasChanges(pendingBefore) || pendingBefore.invalid.length
          ? "Team Leader memutuskan laporan ini sebelum perubahan terakhir Anda tersimpan. Periksa isian lalu catat ulang bila perlu."
          : "Laporan diperbarui ke versi terbaru.",
      );
      base.current = latest;
      held.current = [];
      setConflicts([]);
      show(latest.report);
      return true;
    }
    const merged = mergeReport(base.current, local.current, latest);
    base.current = merged.base;
    held.current = merged.conflicts;
    setConflicts(merged.conflicts);
    show(merged.local);
    return true;
  }, [changes, router, show, target.projectCode, target.date, target.pic]);

  /** Kirim seluruh perubahan. true = tidak ada yang tertinggal. */
  const saveOnce = useCallback(async (): Promise<boolean> => {
    const sent = local.current;
    const c = changes();
    /** Sisa yang tidak dapat dikirim otomatis: angka tidak sah atau konflik. */
    const settled = () => {
      if (c.invalid.length === 0) {
        if (held.current.length === 0) return true;
        setSave({
          kind: "error",
          message: "Ada perbedaan isian. Pilih versi yang dipakai.",
        });
        return false;
      }
      setSave({
        kind: "error",
        message: `Belum tersimpan: ${c.invalid.join(", ")} bukan angka yang sah.`,
      });
      return false;
    };
    if (!hasChanges(c)) {
      if (!settled()) return false;
      setSave({ kind: "saved", at: new Date().toISOString() });
      return true;
    }
    setSave({ kind: "saving" });
    let res;
    try {
      res = await saveDailyReport({
        userId: target.userId,
        revisionId: base.current.revisionId,
        ...c,
        upserts: c.upserts.map((u) => ({
          ...u,
          workItemId: target.itemIds[u.itemCode],
        })),
      });
    } catch (e) {
      unsent.current = true;
      setSave({ kind: "error", message: actionFailure(e, OFFLINE) });
      return false;
    }
    unsent.current = false;
    if (res.status === "error") {
      setSave({ kind: "error", message: res.message });
      return false;
    }

    const problems: string[] = [];
    let reload = false;
    if (c.recap) {
      if (res.recap?.ok)
        base.current = withRecap(base.current, sent, res.recap.version);
      else {
        reload = true;
        if (!res.recap?.stale) problems.push(res.recap?.message ?? OFFLINE);
      }
    }
    for (const u of c.upserts) {
      const r = res.contributions[u.id];
      const a = sent.activities.find((x) => x.id === u.id);
      if (r?.ok && a)
        base.current = withActivity(base.current, u.id, a, {
          version: r.version,
          authorId: base.current.contributions[u.id]?.authorId ?? target.userId,
        });
      else {
        reload = true;
        if (!r || (!r.ok && !r.stale))
          problems.push(`${u.itemCode}: ${r && !r.ok ? r.message : OFFLINE}`);
      }
    }
    for (const d of c.deletes) {
      const r = res.contributions[d.id];
      if (r?.ok) base.current = withActivity(base.current, d.id, null);
      else {
        reload = true;
        if (r && !r.stale) problems.push(r.message);
      }
    }
    const photosDone = (id: string) => res.photos[id]?.ok === true;
    const captions = new Map(
      c.captions.filter((p) => photosDone(p.id)).map((p) => [p.id, p.caption]),
    );
    const removed = new Set(c.photoDeletes.filter(photosDone));
    if (captions.size || removed.size)
      base.current = {
        ...base.current,
        report: {
          ...base.current.report,
          activities: base.current.report.activities.map((a) => ({
            ...a,
            photos: a.photos
              .filter((p) => !removed.has(p.id))
              .map((p) => ({ ...p, caption: captions.get(p.id) ?? p.caption })),
          })),
        },
      };
    for (const id of [...c.captions.map((p) => p.id), ...c.photoDeletes]) {
      const r = res.photos[id];
      if (r && !r.ok) {
        reload = true;
        problems.push(r.message);
      }
    }
    if (reload) await pull();
    // Laporan bisa saja baru dikirim orang lain; pemberitahuannya sudah tampil.
    if (!isEditable(local.current)) return true;
    if (problems.length) {
      setSave({ kind: "error", message: [...new Set(problems)].join(" ") });
      return false;
    }
    if (!settled()) return false;
    setSave({ kind: "saved", at: new Date().toISOString() });
    return true;
  }, [changes, pull, target.itemIds, target.userId]);

  /** Penyimpanan berurutan; isian yang berubah selama menyimpan dikirim lagi. */
  const flush = useCallback(async (): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    while (running.current) await running.current;
    const run = (async () => {
      let ok = await saveOnce();
      for (let i = 0; ok && i < 5 && hasChanges(changes()); i++)
        ok = await saveOnce();
      return ok;
    })();
    running.current = run;
    try {
      return await run;
    } finally {
      running.current = null;
    }
  }, [changes, saveOnce]);

  const update = useCallback(
    (patch: ReportPatch) => {
      const r = local.current;
      show({ ...r, ...(typeof patch === "function" ? patch(r) : patch) });
      setSave({ kind: "saving" });
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS);
    },
    [flush, show],
  );

  useEffect(() => {
    const dirty = () => {
      const c = changes();
      return (
        hasChanges(c) ||
        c.invalid.length > 0 ||
        held.current.length > 0 ||
        uploading.current > 0
      );
    };
    /** Foto yang gagal terkirim hanya ada di halaman ini. */
    const photoLeft = () =>
      isEditable(local.current) &&
      local.current.activities.some((a) =>
        a.photos.some((p) => files.current.has(p.id)),
      );
    const unsaved = () => dirty() || photoLeft();
    const warn = (e: BeforeUnloadEvent) => {
      if (unsaved()) e.preventDefault();
    };
    const unregister = registerUnsaved({ isDirty: unsaved, save: flush });
    const tick = () => {
      if (unsent.current && !timer.current && !running.current && dirty())
        void flush();
      else refreshIdle();
    };
    const refreshIdle = () => {
      if (
        document.visibilityState === "visible" &&
        isEditable(local.current) &&
        !timer.current &&
        !running.current &&
        !dirty()
      )
        void pull();
    };
    const online = () => {
      if (dirty()) void flush();
    };
    const poll = setInterval(tick, POLL_MS);
    window.addEventListener("beforeunload", warn);
    window.addEventListener("focus", refreshIdle);
    window.addEventListener("online", online);
    return () => {
      unregister();
      clearInterval(poll);
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("focus", refreshIdle);
      window.removeEventListener("online", online);
      // Berpindah halaman di dalam aplikasi: kirim isian yang masih menunggu jeda.
      if (timer.current) void flush();
    };
  }, [changes, flush, pull]);

  // ---- Pekerjaan dan foto ----
  const patchActivity = useCallback(
    (id: string, patch: (a: DailyReport["activities"][number]) => object) =>
      update((r) => ({
        activities: r.activities.map((a) =>
          a.id === id ? { ...a, ...patch(a) } : a,
        ),
      })),
    [update],
  );
  const patchPhoto = useCallback(
    (actId: string, photoId: string, patch: Partial<ReportPhoto>) =>
      show({
        ...local.current,
        activities: local.current.activities.map((a) =>
          a.id === actId
            ? {
                ...a,
                photos: a.photos.map((p) =>
                  p.id === photoId ? { ...p, ...patch } : p,
                ),
              }
            : a,
        ),
      }),
    [show],
  );

  const upload = useCallback(
    async (actId: string, photoId: string) => {
      const picked = files.current.get(photoId);
      if (!picked) return;
      const { file } = picked;
      let location: PhotoLocation | null = null;
      uploading.current += 1;
      let failure: string | null = "Foto belum terunggah. Coba lagi.";
      try {
        const blob = await compressPhoto(file).catch(() => null);
        if (!blob) {
          failure = `${file.name} tidak dapat dibaca sebagai foto. Pilih foto lain.`;
        } else {
          const known = local.current.activities
            .find((a) => a.id === actId)
            ?.photos.find((p) => p.id === photoId);
          if (known && !known.dataUrl)
            patchPhoto(actId, photoId, { dataUrl: URL.createObjectURL(blob) });
          location = await picked.location;
          // Pekerjaan harus sudah tercatat sebelum menerima foto.
          await flush();
          if (base.current.report.activities.some((a) => a.id === actId)) {
            const data = new FormData();
            data.set("userId", target.userId);
            data.set("projectId", target.projectId);
            data.set("contributionId", actId);
            data.set("photoId", photoId);
            data.set("name", file.name);
            if (location) data.set("location", JSON.stringify(location));
            data.set("file", blob, "foto.jpg");
            const res = await uploadReportPhoto(data);
            failure = res.status === "ok" ? null : res.message;
          }
        }
      } catch {
        // Koneksi terputus: berkas tetap ada di layar untuk Coba Lagi.
      } finally {
        uploading.current -= 1;
      }
      if (failure) {
        patchPhoto(actId, photoId, { status: "gagal" });
        setNotice(failure);
        return;
      }
      files.current.delete(photoId);
      setNotice(null);
      base.current = {
        ...base.current,
        report: {
          ...base.current.report,
          activities: base.current.report.activities.map((a) =>
            a.id === actId && !a.photos.some((p) => p.id === photoId)
              ? {
                  ...a,
                  photos: [
                    ...a.photos,
                    {
                      id: photoId,
                      name: file.name,
                      caption: "",
                      status: "terunggah" as const,
                      attempts: 1,
                      location,
                    },
                  ],
                }
              : a,
          ),
        },
      };
      patchPhoto(actId, photoId, { status: "terunggah", location });
      // Keterangan yang diisi, atau foto yang dihapus, selama mengunggah.
      if (hasChanges(changes())) void flush();
    },
    [changes, flush, patchPhoto, target.projectId, target.userId],
  );

  const handlers: ActivityHandlers = {
    add: (code) =>
      update((r) => ({
        activities: [
          ...r.activities,
          {
            id: newUuid(),
            itemCode: code,
            location: "",
            description: "",
            volume: "",
            author: target.userName,
            photos: [],
          },
        ],
      })),
    change: (id, patch) => patchActivity(id, () => patch),
    remove: (id) =>
      update((r) => ({ activities: r.activities.filter((a) => a.id !== id) })),
    addPhotos: (id, picked, fromCamera) => {
      const photos = picked.map((f): ReportPhoto => {
        const photoId = newUuid();
        files.current.set(photoId, {
          file: f,
          location: locatePhoto(f, fromCamera),
        });
        return {
          id: photoId,
          name: f.name,
          caption: "",
          status: "mengunggah",
          attempts: 1,
        };
      });
      patchActivity(id, (a) => ({ photos: [...a.photos, ...photos] }));
      void (async () => {
        for (const p of photos) await upload(id, p.id);
      })();
    },
    retryPhoto: (id, photoId) => {
      patchPhoto(id, photoId, { status: "mengunggah" });
      void upload(id, photoId);
    },
    removePhoto: (id, photoId) =>
      patchActivity(id, (a) => ({
        photos: a.photos.filter((p) => p.id !== photoId),
      })),
    captionPhoto: (id, photoId, caption) =>
      patchActivity(id, (a) => ({
        photos: a.photos.map((p) => (p.id === photoId ? { ...p, caption } : p)),
      })),
  };

  const resolve = (key: string, choice: "terbaru" | "saya") => {
    const next = resolveConflict(
      base.current,
      local.current,
      server.current,
      key,
      choice,
    );
    base.current = next.base;
    held.current = held.current.filter((c) => c.key !== key);
    setConflicts(held.current);
    show(next.local);
    void flush();
  };

  const submit = async () => {
    setSubmitting(true);
    setNotice(null);
    try {
      if (!(await flush())) {
        setNotice(
          held.current.length
            ? "Selesaikan perbedaan isian sebelum mengirim."
            : "Laporan belum dikirim karena isian terakhir belum tersimpan.",
        );
        return;
      }
      // Laporan mungkin baru saja dikirim orang lain saat menyimpan.
      if (!isEditable(local.current)) return;
      const b = base.current;
      // Percobaan ulang setelah koneksi putus memakai ID operasi yang sama.
      operation.current ??= newUuid();
      const res = await submitDailyReport({
        userId: target.userId,
        revisionId: b.revisionId,
        recapVersion: b.recapVersion,
        seen: Object.fromEntries(
          Object.entries(b.contributions).map(([id, m]) => [id, m.version]),
        ),
        operationId: operation.current,
      });
      operation.current = null;
      if (res.status === "error") setNotice(res.message);
      else notificationsChanged();
      await pull();
      if (res.status === "ok") window.scrollTo({ top: 0 });
    } catch (e) {
      setNotice(
        actionFailure(
          e,
          "Laporan belum terkirim. Periksa koneksi, lalu coba lagi.",
        ),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const isMine = useCallback(
    (id: string) => {
      const m = base.current.contributions[id];
      return !m || m.authorId === target.userId;
    },
    [target.userId],
  );

  return {
    report,
    update,
    handlers,
    save,
    retry: () => void flush(),
    conflicts,
    resolve,
    notice,
    submit: () => void submit(),
    submitting,
    isMine,
  };
}
