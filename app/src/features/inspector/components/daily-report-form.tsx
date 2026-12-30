"use client";

import { useHydrated } from "@/lib/use-hydrated";
import { FilePlus2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { findProject, SIM_REFERENCE_DATE } from "@/features/projects/sim-data";
import {
  buildReportContext,
  createDraftReport,
  isReportableDate,
} from "@/features/reports/context";
import { useActiveUser } from "@/features/reports/active-user";
import {
  saveReport,
  SaveError,
  useProjectReports,
  useReport,
} from "@/features/reports/store";
import type {
  Activity,
  DailyReport,
  ReportContext,
  ReportPhoto,
} from "@/features/reports/types";
import { isEditable, submitReport } from "@/features/reports/workflow";
import { formatDateWeekday, formatTime } from "@/lib/format";
import {
  makeThumbnail,
  newId,
  simulateUploadFails,
  UPLOAD_DELAY_MS,
} from "../photo-utils";
import type { ActivityHandlers } from "./activities-section";
import { ReportFormView, type ReportPatch } from "./report-form-view";

function nowIso(): string {
  return new Date().toISOString();
}

/** Foto yang tertinggal "mengunggah" saat halaman ditutup dianggap gagal. */
function normalise(r: DailyReport): DailyReport {
  if (
    !r.activities.some((a) => a.photos.some((p) => p.status === "mengunggah"))
  )
    return r;
  return {
    ...r,
    activities: r.activities.map((a) => ({
      ...a,
      photos: a.photos.map((p) =>
        p.status === "mengunggah" ? { ...p, status: "gagal" } : p,
      ),
    })),
  };
}

export function DailyReportForm({
  slug,
  date,
}: {
  slug: string;
  date: string;
}) {
  const project = findProject(slug);
  const hydrated = useHydrated();
  const id = `${slug}:${date}`;
  const stored = useReport(id);
  const activeUser = useActiveUser(slug);
  const all = useProjectReports(slug);
  const context = useMemo(
    () => (project ? buildReportContext(project, date) : null),
    [project, date],
  );
  const previous = all.find((r) => r.date < date);

  if (!project || !context) return null;
  if (!hydrated) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Memuat laporan…
      </p>
    );
  }
  if (!stored) {
    const allowed = isReportableDate(project, date, SIM_REFERENCE_DATE);
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-12 text-center">
        <FilePlus2
          aria-hidden
          className="size-10 text-muted-foreground"
          strokeWidth={1.5}
        />
        <h2 className="text-lg font-semibold">
          Laporan {formatDateWeekday(date)} belum dibuat
        </h2>
        {allowed ? (
          <Button
            size="lg"
            onClick={() =>
              saveReport(createDraftReport(project, date, nowIso()))
            }
          >
            Buat laporan
          </Button>
        ) : (
          <p className="text-sm text-muted-foreground">
            Tanggal ini di luar masa pelaksanaan.
          </p>
        )}
      </div>
    );
  }
  return (
    <FormBody
      key={`${stored.id}|${stored.status}|${stored.submittedAt ?? ""}`}
      initial={normalise(stored)}
      context={context}
      previous={previous}
      activeUser={activeUser}
    />
  );
}

type SaveState =
  { kind: "saved"; at: string } | { kind: "pending" } | { kind: "error" };

function FormBody({
  initial,
  context,
  previous,
  activeUser,
}: {
  initial: DailyReport;
  context: ReportContext;
  previous?: DailyReport;
  activeUser: string;
}) {
  const [report, setReport] = useState(initial);
  const [save, setSave] = useState<SaveState>({
    kind: "saved",
    at: initial.updatedAt,
  });
  const editable = isEditable(report);
  const items = context.items;

  // ---- Autosave lokal ----
  const latest = useRef(report);
  const pending = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const first = useRef(true);

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (!pending.current) return;
    try {
      saveReport(latest.current);
      pending.current = false;
      setSave({ kind: "saved", at: latest.current.updatedAt });
    } catch (e) {
      if (e instanceof SaveError) setSave({ kind: "error" });
      else throw e;
    }
  }, []);

  useEffect(() => {
    latest.current = report;
    if (first.current) {
      first.current = false;
      return;
    }
    if (!editable) return;
    pending.current = true;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 600);
  }, [report, editable, flush]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (pending.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      flush();
    };
  }, [flush]);

  const update = useCallback((patch: ReportPatch) => {
    setReport((r) => ({
      ...r,
      ...(typeof patch === "function" ? patch(r) : patch),
      updatedAt: nowIso(),
    }));
    setSave({ kind: "pending" });
  }, []);

  // ---- Kegiatan dan foto ----
  const patchActivity = useCallback(
    (actId: string, fn: (a: Activity) => Activity) =>
      update((r) => ({
        activities: r.activities.map((a) => (a.id === actId ? fn(a) : a)),
      })),
    [update],
  );
  const patchPhoto = useCallback(
    (actId: string, photoId: string, patch: Partial<ReportPhoto>) =>
      patchActivity(actId, (a) => ({
        ...a,
        photos: a.photos.map((p) =>
          p.id === photoId ? { ...p, ...patch } : p,
        ),
      })),
    [patchActivity],
  );
  const upload = useCallback(
    (actId: string, photo: ReportPhoto) => {
      setTimeout(() => {
        patchPhoto(actId, photo.id, {
          status: simulateUploadFails(photo.name, photo.attempts)
            ? "gagal"
            : "terunggah",
        });
      }, UPLOAD_DELAY_MS);
    },
    [patchPhoto],
  );

  const handlers: ActivityHandlers = {
    add: (code) => {
      const item = items.find((i) => i.code === code);
      update((r) => ({
        activities: [
          ...r.activities,
          {
            id: newId("a"),
            itemCode: code,
            location: item?.location ?? "",
            description: "",
            volume: "",
            // Otomatis mengikuti pengguna aktif (atribusi kontributor).
            author: activeUser,
            photos: [],
          },
        ],
      }));
    },
    change: (actId, patch) => patchActivity(actId, (a) => ({ ...a, ...patch })),
    remove: (actId) =>
      update((r) => ({
        activities: r.activities.filter((a) => a.id !== actId),
      })),
    addPhotos: (actId, files) => {
      const photos: ReportPhoto[] = files.map((f) => ({
        id: newId("f"),
        name: f.name,
        caption: "",
        status: "mengunggah",
        attempts: 1,
      }));
      patchActivity(actId, (a) => ({ ...a, photos: [...a.photos, ...photos] }));
      photos.forEach((p, i) => {
        const file = files[i];
        if (file)
          makeThumbnail(file)
            .then((dataUrl) => patchPhoto(actId, p.id, { dataUrl }))
            .catch(() => {});
        upload(actId, p);
      });
    },
    retryPhoto: (actId, photoId) => {
      const photo = latest.current.activities
        .find((a) => a.id === actId)
        ?.photos.find((p) => p.id === photoId);
      if (!photo) return;
      const next = {
        ...photo,
        status: "mengunggah" as const,
        attempts: photo.attempts + 1,
      };
      patchPhoto(actId, photoId, next);
      upload(actId, next);
    },
    removePhoto: (actId, photoId) =>
      patchActivity(actId, (a) => ({
        ...a,
        photos: a.photos.filter((p) => p.id !== photoId),
      })),
    captionPhoto: (actId, photoId, caption) =>
      patchPhoto(actId, photoId, { caption }),
  };

  const submit = () => {
    const res = submitReport(latest.current, items, nowIso());
    if (!res.ok) return;
    if (timer.current) clearTimeout(timer.current);
    pending.current = false;
    try {
      saveReport(res.report);
      window.scrollTo({ top: 0 });
    } catch {
      setSave({ kind: "error" });
    }
  };

  return (
    <ReportFormView
      report={report}
      context={context}
      previous={previous}
      update={update}
      handlers={handlers}
      newActivityId={() => newId("a")}
      onSubmit={submit}
      backHref={`/proyek/${report.projectSlug}/inspector/laporan`}
      backLabel="Laporan saya"
      save={{
        error: save.kind === "error",
        text:
          save.kind === "saved"
            ? `Tersimpan di perangkat pukul ${formatTime(save.at)}`
            : save.kind === "pending"
              ? "Menyimpan…"
              : "Belum tersimpan. Coba lagi.",
        retry: () => {
          pending.current = true;
          flush();
        },
      }}
    />
  );
}
