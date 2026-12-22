"use client";

import {
  ArrowLeft,
  CircleAlert,
  CircleCheck,
  FilePlus2,
  History,
  Hourglass,
} from "lucide-react";
import Link from "next/link";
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
  useHydrated,
  useProjectReports,
  useReport,
} from "@/features/reports/store";
import type {
  Activity,
  Condition,
  DailyReport,
  ReportContext,
  ReportPhoto,
} from "@/features/reports/types";
import { CONDITION_LABEL } from "@/features/reports/types";
import {
  type FieldError as FieldErrorT,
  SECTION_ORDER,
  type SectionId,
  validateReport,
  WEATHER_LABEL,
} from "@/features/reports/validation";
import {
  copyFromPrevious,
  isEditable,
  submitReport,
} from "@/features/reports/workflow";
import { formatDateWeekday, formatTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  makeThumbnail,
  newId,
  simulateUploadFails,
  UPLOAD_DELAY_MS,
} from "../photo-utils";
import { type ActivityHandlers, ActivitiesSection } from "./activities-section";
import { CopyDialog } from "./copy-dialog";
import { ChoiceGroup, FieldError, Label } from "./fields";
import { FormSection } from "./form-section";
import { ReportPreview } from "./report-preview";
import { ReportStatusBadge } from "./report-status";
import {
  IssueSection,
  MaterialSection,
  WeatherSection,
  WorkforceSection,
  workforceTotals,
} from "./report-sections";

const SECTION_TITLE: Record<SectionId, string> = {
  identitas: "Identitas",
  kondisi: "Kondisi kegiatan",
  kegiatan: "Pekerjaan dan volume",
  tenaga: "Tenaga kerja",
  cuaca: "Cuaca",
  material: "Material dan alat",
  masalah: "Masalah lapangan",
  catatan: "Catatan",
};

const CONDITION_OPTIONS = (
  Object.keys(CONDITION_LABEL) as Exclude<Condition, "">[]
).map((value) => ({
  value,
  label: CONDITION_LABEL[value],
}));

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
  const [showErrors, setShowErrors] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [typing, setTyping] = useState(false);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const editable = isEditable(report);
  const items = context.items;

  const validation = useMemo(
    () => validateReport(report, items),
    [report, items],
  );
  const errorMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const e of validation.errors)
      if (!m.has(e.fieldId))
        m.set(e.fieldId, e.message.replace(/^[A-Z]\.\d+(\.\d+)*: /, ""));
    return m;
  }, [validation.errors]);
  const errorFor = useCallback(
    (fieldId: string) => (showErrors ? errorMap.get(fieldId) : undefined),
    [showErrors, errorMap],
  );
  const sectionHasError = (s: SectionId) =>
    showErrors && validation.errors.some((e) => e.section === s);

  const [open, setOpen] = useState<Record<SectionId, boolean>>(() => {
    const v = validateReport(initial, items);
    return Object.fromEntries(
      SECTION_ORDER.map((s) => [
        s,
        // Saat revisi, bagian pekerjaan selalu dibuka karena paling sering diperbaiki.
        (s === "kegiatan" && initial.status === "perlu-revisi") ||
          (s !== "identitas" &&
            v.sections[s] !== "lengkap" &&
            v.sections[s] !== "tidak-perlu"),
      ]),
    ) as Record<SectionId, boolean>;
  });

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

  const update = useCallback(
    (
      patch: Partial<DailyReport> | ((r: DailyReport) => Partial<DailyReport>),
    ) => {
      setReport((r) => ({
        ...r,
        ...(typeof patch === "function" ? patch(r) : patch),
        updatedAt: nowIso(),
      }));
      setSave({ kind: "pending" });
    },
    [],
  );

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

  // ---- Navigasi ke isian ----
  const goTo = useCallback((section: SectionId, fieldId?: string) => {
    setPreviewing(false);
    setOpen((o) => ({ ...o, [section]: true }));
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const el =
          (fieldId && document.getElementById(fieldId)) ||
          document.getElementById(`bagian-${section}`);
        el?.scrollIntoView({ block: "center" });
        if (el instanceof HTMLElement) el.focus({ preventScroll: true });
      }),
    );
  }, []);

  const fixError = (e: FieldErrorT) => {
    setShowErrors(true);
    goTo(e.section, e.fieldId);
  };

  const submit = () => {
    const res = submitReport(latest.current, items, nowIso());
    if (!res.ok) {
      setShowErrors(true);
      setOpen((o) => {
        const next = { ...o };
        for (const e of res.errors) next[e.section] = true;
        return next;
      });
      const firstErr = res.errors[0];
      if (firstErr) goTo(firstErr.section, firstErr.fieldId);
      return;
    }
    if (timer.current) clearTimeout(timer.current);
    pending.current = false;
    try {
      saveReport(res.report);
      window.scrollTo({ top: 0 });
    } catch {
      setSave({ kind: "error" });
    }
  };

  const openPreview = () => {
    setPreviewing(true);
    requestAnimationFrame(() => window.scrollTo({ top: 0 }));
  };

  // Sembunyikan action bar saat mengetik di HP agar tidak menutupi keyboard.
  // Muncul kembali dengan jeda agar ketukan yang menutup keyboard tidak tertimpa bar.
  const onFocusChange = () => {
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => {
      const t = document.activeElement;
      const textual =
        t instanceof HTMLTextAreaElement ||
        (t instanceof HTMLInputElement &&
          !["radio", "checkbox", "file", "button"].includes(t.type));
      setTyping(textual && window.matchMedia("(pointer: coarse)").matches);
    }, 250);
  };

  const sectionState = validation.sections;
  const working = report.condition === "ada-kegiatan";
  const photoCount = report.activities.reduce((s, a) => s + a.photos.length, 0);
  const totals = workforceTotals(report.workforce);
  const summaries: Record<SectionId, string> = {
    identitas: `${report.number} • Hari ke-${context.identity.dayNumber} • Minggu ke-${context.identity.weekNumber}`,
    kondisi: report.condition
      ? CONDITION_LABEL[report.condition]
      : "Belum dipilih",
    kegiatan: working
      ? `${report.activities.length} pekerjaan • ${photoCount} foto`
      : "Tidak perlu diisi",
    tenaga: working
      ? `Total ${totals.total} orang${report.workStart ? ` • ${report.workStart}–${report.workEnd || "?"}` : ""}`
      : "Tidak perlu diisi",
    cuaca:
      (["pagi", "siang", "sore"] as const)
        .filter((p) => report.weather[p].condition)
        .map((p) => WEATHER_LABEL[p])
        .join(", ") || "Belum diisi",
    material:
      report.hasMaterial == null
        ? "Belum dijawab"
        : report.hasMaterial
          ? `${report.materials.length} item`
          : "Tidak ada",
    masalah:
      report.hasIssue == null
        ? "Belum dijawab"
        : report.hasIssue
          ? `${report.issues.length} masalah`
          : "Tidak ada",
    catatan: report.notes ? "Ada catatan" : "Opsional",
  };

  const header = (
    <div className="mb-4 flex flex-col gap-1">
      <Link
        href={`/proyek/${report.projectSlug}/inspector/laporan`}
        className="-ml-2 inline-flex min-h-11 w-fit items-center gap-1 px-2 text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft aria-hidden className="size-4" />
        Laporan saya
      </Link>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold tracking-tight">
          Laporan {report.number}
        </h1>
        <ReportStatusBadge status={report.status} />
      </div>
      <p className="text-sm text-muted-foreground">
        {formatDateWeekday(report.date)} • {context.identity.projectName}
      </p>
    </div>
  );

  // ---- Tampilan baca saja ----
  if (!editable) {
    const approved = report.status === "disetujui";
    return (
      <div className="mx-auto w-full max-w-3xl">
        {header}
        <div
          role="status"
          className={cn(
            "mb-4 flex gap-2 rounded-md border p-3 text-sm",
            approved
              ? "border-success/30 bg-success-soft"
              : "border-brand/30 bg-brand-soft",
          )}
        >
          {approved ? (
            <CircleCheck aria-hidden className="size-5 shrink-0 text-success" />
          ) : (
            <Hourglass aria-hidden className="size-5 shrink-0 text-brand" />
          )}
          <p>
            {approved
              ? "Laporan sudah disetujui Team Leader."
              : `Laporan terkirim${report.submittedAt ? ` pukul ${formatTime(report.submittedAt)}` : ""}. Menunggu persetujuan Team Leader.`}
          </p>
        </div>
        <div className="rounded-lg border bg-card px-4 py-1">
          <ReportPreview report={report} context={context} />
        </div>
      </div>
    );
  }

  const resubmit = report.status === "perlu-revisi";
  const saveText =
    save.kind === "saved"
      ? `Tersimpan di perangkat pukul ${formatTime(save.at)}`
      : save.kind === "pending"
        ? "Menyimpan…"
        : "Belum tersimpan. Coba lagi.";

  return (
    <div
      className="mx-auto w-full max-w-4xl"
      onFocus={onFocusChange}
      onBlur={onFocusChange}
    >
      {header}

      {resubmit ? (
        <div
          role="alert"
          className="mb-4 flex gap-2 rounded-md border border-danger/40 bg-danger-soft p-3 text-sm"
        >
          <History aria-hidden className="size-5 shrink-0 text-danger" />
          <div>
            <p className="font-semibold text-danger">
              Perlu revisi dari Team Leader
            </p>
            <p className="mt-0.5">{report.revisionNote}</p>
          </div>
        </div>
      ) : null}

      {previewing ? (
        <section
          aria-labelledby="judul-pratinjau"
          className="rounded-lg border bg-card px-4 py-3"
        >
          <h2 id="judul-pratinjau" className="mb-2 text-base font-semibold">
            Preview Laporan
          </h2>
          <ReportPreview
            report={report}
            context={context}
            errors={validation.errors}
            onEdit={(s) => goTo(s)}
            onFixError={fixError}
          />
        </section>
      ) : (
        <>
          {previous && report.activities.length === 0 ? (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-dashed bg-card p-3">
              <p className="text-sm text-muted-foreground">
                Kegiatan mirip kemarin? Salin seperlunya.
              </p>
              <CopyDialog
                sourceDate={previous.date}
                onApply={(o) =>
                  update((r) =>
                    copyFromPrevious(r, previous, o, () => newId("a")),
                  )
                }
              />
            </div>
          ) : null}
          <div className="flex flex-col gap-3">
            {SECTION_ORDER.map((s, i) => (
              <FormSection
                key={s}
                id={s}
                index={i + 1}
                title={SECTION_TITLE[s]}
                state={sectionState[s]}
                invalid={sectionHasError(s)}
                summary={summaries[s]}
                open={open[s]}
                onOpenChange={(v) => setOpen((o) => ({ ...o, [s]: v }))}
              >
                {s === "identitas" ? (
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
                    {[
                      [
                        "Proyek",
                        `${context.identity.projectCode} • ${context.identity.projectName}`,
                      ],
                      ["Tanggal", formatDateWeekday(report.date)],
                      ["Nomor laporan", report.number],
                      [
                        "Hari / minggu",
                        `Hari ke-${context.identity.dayNumber} • Minggu ke-${context.identity.weekNumber}`,
                      ],
                      ["Sisa waktu", `${context.identity.remainingDays} hari`],
                      ["Inspector PIC", report.pic],
                      ["Anggota", context.identity.members.join(", ") || "—"],
                    ].map(([k, v]) => (
                      <div key={k}>
                        <dt className="text-muted-foreground">{k}</dt>
                        <dd className="font-medium">{v}</dd>
                      </div>
                    ))}
                  </dl>
                ) : s === "kondisi" ? (
                  <div className="flex flex-col gap-3">
                    <ChoiceGroup
                      name="kondisi"
                      legend="Kondisi kegiatan hari ini"
                      legendHidden
                      value={report.condition}
                      options={CONDITION_OPTIONS}
                      error={errorFor("kondisi-ada-kegiatan")}
                      onChange={(v) => update({ condition: v })}
                    />
                    {report.condition && !working ? (
                      <div>
                        <Label htmlFor="kondisi-alasan">Alasan</Label>
                        <textarea
                          id="kondisi-alasan"
                          rows={2}
                          value={report.conditionReason}
                          aria-invalid={
                            errorFor("kondisi-alasan") ? true : undefined
                          }
                          onChange={(e) =>
                            update({ conditionReason: e.currentTarget.value })
                          }
                          className={cn(
                            "w-full rounded-md border border-input bg-card px-3 py-2 text-base md:text-sm",
                            errorFor("kondisi-alasan") && "border-danger",
                          )}
                        />
                        <FieldError id="kondisi-alasan-galat">
                          {errorFor("kondisi-alasan")}
                        </FieldError>
                      </div>
                    ) : null}
                  </div>
                ) : s === "kegiatan" ? (
                  working ? (
                    <ActivitiesSection
                      activities={report.activities}
                      items={items}
                      showAuthor={context.identity.members.length > 0}
                      editable
                      errorFor={errorFor}
                      handlers={handlers}
                    />
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      Tidak perlu diisi karena hari ini tanpa kegiatan.
                    </p>
                  )
                ) : s === "tenaga" ? (
                  working ? (
                    <WorkforceSection
                      report={report}
                      editable
                      errorFor={errorFor}
                      onChange={update}
                    />
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      Tidak perlu diisi karena hari ini tanpa kegiatan.
                    </p>
                  )
                ) : s === "cuaca" ? (
                  <WeatherSection
                    weather={report.weather}
                    editable
                    errorFor={errorFor}
                    onChange={(weather) => update({ weather })}
                  />
                ) : s === "material" ? (
                  <MaterialSection
                    report={report}
                    editable
                    errorFor={errorFor}
                    onChange={update}
                    newId={() => newId("m")}
                  />
                ) : s === "masalah" ? (
                  <IssueSection
                    report={report}
                    editable
                    errorFor={errorFor}
                    onChange={update}
                    newId={() => newId("i")}
                  />
                ) : (
                  <div>
                    <Label htmlFor="catatan" hint="(opsional)">
                      Catatan untuk Team Leader
                    </Label>
                    <textarea
                      id="catatan"
                      rows={3}
                      value={report.notes}
                      onChange={(e) => update({ notes: e.currentTarget.value })}
                      className="w-full rounded-md border border-input bg-card px-3 py-2 text-base md:text-sm"
                    />
                  </div>
                )}
              </FormSection>
            ))}
          </div>
        </>
      )}

      {/* Action bar menempel di bawah; disembunyikan saat keyboard HP terbuka. */}
      <div
        className={cn(
          "sticky bottom-0 z-20 -mx-3 mt-4 border-t bg-card/95 px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur sm:-mx-4 sm:px-4 lg:mx-0 lg:rounded-lg lg:border",
          typing && "hidden",
        )}
        role="region"
        aria-label="Aksi laporan"
        data-sticky-bottom=""
      >
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1 text-[13px] leading-5">
            <p className="tabular font-semibold">
              {validation.complete}/{validation.required} bagian lengkap
            </p>
            <p
              aria-live="polite"
              className={cn(
                "truncate text-muted-foreground",
                save.kind === "error" && "text-danger",
              )}
            >
              {save.kind === "error" ? (
                <button
                  type="button"
                  onClick={() => {
                    pending.current = true;
                    flush();
                  }}
                  className="inline-flex items-center gap-1 underline"
                >
                  <CircleAlert aria-hidden className="size-3.5" />
                  {saveText}
                </button>
              ) : (
                saveText
              )}
            </p>
          </div>
          {previewing ? (
            <>
              <Button
                variant="outline"
                size="lg"
                className="h-11"
                onClick={() => setPreviewing(false)}
              >
                Ubah
              </Button>
              <Button size="lg" className="h-11" onClick={submit}>
                {resubmit ? "Kirim ulang" : "Kirim laporan"}
              </Button>
            </>
          ) : (
            <Button size="lg" className="h-11" onClick={openPreview}>
              Preview Laporan
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
