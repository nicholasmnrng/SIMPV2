"use client";

import { BackLink } from "@/components/app-shell/back-link";
import { CircleAlert, CircleCheck, History, Hourglass } from "lucide-react";
import type * as React from "react";
import { useCallback, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type {
  Activity,
  Condition,
  DailyReport,
  ReportContext,
} from "@/features/reports/types";
import { CONDITION_LABEL } from "@/features/reports/types";
import {
  type FieldError as FieldErrorT,
  SECTION_ORDER,
  type SectionId,
  validateReport,
  type ValidationResult,
  WEATHER_LABEL,
} from "@/features/reports/validation";
import { copyFromPrevious, isEditable } from "@/features/reports/workflow";
import { formatDateWeekday, formatTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { newId } from "../photo-utils";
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

export type ReportPatch =
  Partial<DailyReport> | ((r: DailyReport) => Partial<DailyReport>);

interface Props {
  report: DailyReport;
  context: ReportContext;
  previous?: DailyReport;
  update: (patch: ReportPatch) => void;
  handlers: ActivityHandlers;
  newActivityId: () => string;
  /** Status simpan; `error` menampilkan tombol coba lagi. */
  save: { text: string; error: boolean; retry: () => void };
  /** Dipanggil setelah isian lolos pemeriksaan kelengkapan. */
  onSubmit: () => void;
  submitting?: boolean;
  backHref: string;
  backLabel: string;
  /** PIC/Team Leader: rekap dan pengiriman. Kontributor hanya pekerjaannya. */
  canEditRecap?: boolean;
  canEditActivity?: (a: Activity) => boolean;
  /** Pekerjaan tetap dapat diisi sebelum PIC memilih kondisi kegiatan. */
  activitiesAlwaysOpen?: boolean;
  check?: (v: ValidationResult, r: DailyReport) => ValidationResult;
  notice?: React.ReactNode;
  footer?: React.ReactNode;
}

/**
 * Tampilan formulir laporan harian (LH-02–LH-09) tanpa penyimpanan. Dipakai
 * prototipe simulasi dan laporan database agar isian dan aturannya sama.
 */
export function ReportFormView({
  report,
  context,
  previous,
  update,
  handlers,
  newActivityId,
  save,
  onSubmit,
  submitting = false,
  backHref,
  backLabel,
  canEditRecap = true,
  canEditActivity,
  activitiesAlwaysOpen = false,
  check,
  notice,
  footer,
}: Props) {
  const [showErrors, setShowErrors] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [typing, setTyping] = useState(false);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const editable = isEditable(report);
  const items = context.items;

  const validation = useMemo(() => {
    const v = validateReport(report, items);
    return check ? check(v, report) : v;
  }, [report, items, check]);
  const errorMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const e of validation.errors)
      if (!m.has(e.fieldId))
        m.set(
          e.fieldId,
          e.section === "kegiatan"
            ? e.message
                .replace(/^[A-Z0-9.]+: /, "")
                .replace(/^[a-z]/, (c) => c.toUpperCase())
            : e.message,
        );
    return m;
  }, [validation.errors]);
  const errorFor = useCallback(
    (fieldId: string) => (showErrors ? errorMap.get(fieldId) : undefined),
    [showErrors, errorMap],
  );
  const sectionHasError = (s: SectionId) =>
    showErrors && validation.errors.some((e) => e.section === s);

  const [open, setOpen] = useState<Record<SectionId, boolean>>(() => {
    const v = validation;
    return Object.fromEntries(
      SECTION_ORDER.map((s) => [
        s,
        // Saat revisi, bagian pekerjaan selalu dibuka karena paling sering diperbaiki.
        // Begitu pula bagi kontributor: hanya bagian ini yang mereka isi.
        (s === "kegiatan" &&
          (report.status === "perlu-revisi" || !canEditRecap)) ||
          (s !== "identitas" &&
            v.sections[s] !== "lengkap" &&
            v.sections[s] !== "tidak-perlu"),
      ]),
    ) as Record<SectionId, boolean>;
  });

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
    if (validation.errors.length === 0) {
      onSubmit();
      return;
    }
    setShowErrors(true);
    setOpen((o) => {
      const next = { ...o };
      for (const e of validation.errors) next[e.section] = true;
      return next;
    });
    const firstErr = validation.errors[0];
    if (firstErr) goTo(firstErr.section, firstErr.fieldId);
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
  const showActivities = working || activitiesAlwaysOpen;
  const photoCount = report.activities.reduce((s, a) => s + a.photos.length, 0);
  const totals = workforceTotals(report.workforce);
  const summaries: Record<SectionId, string> = {
    identitas: `${report.number} • Hari ke-${context.identity.dayNumber} • Minggu ke-${context.identity.weekNumber}`,
    kondisi: report.condition
      ? CONDITION_LABEL[report.condition]
      : "Belum dipilih",
    kegiatan: showActivities
      ? `${report.activities.length} pekerjaan • ${photoCount} foto`
      : report.condition
        ? "Tidak perlu diisi"
        : "Menunggu kondisi kegiatan",
    tenaga: working
      ? `Total ${totals.total} orang${report.workStart ? ` • ${report.workStart}–${report.workEnd || "?"}` : ""}`
      : report.condition
        ? "Tidak perlu diisi"
        : "Menunggu kondisi kegiatan",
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
      <BackLink href={backHref}>{backLabel}</BackLink>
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
        {notice}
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
        {footer}
      </div>
    );
  }

  const resubmit = report.status === "perlu-revisi";
  return (
    <div
      className="mx-auto w-full max-w-4xl"
      onFocus={onFocusChange}
      onBlur={onFocusChange}
    >
      {header}
      {notice}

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
            onEdit={goTo}
            onFixError={fixError}
          />
        </section>
      ) : (
        <>
          {previous && canEditRecap && report.activities.length === 0 ? (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-dashed bg-card p-3">
              <p className="text-sm text-muted-foreground">
                Kegiatan mirip kemarin? Salin seperlunya.
              </p>
              <CopyDialog
                sourceDate={previous.date}
                onApply={(o) =>
                  update((r) => copyFromPrevious(r, previous, o, newActivityId))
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
                      disabled={!canEditRecap}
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
                          disabled={!canEditRecap}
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
                  showActivities ? (
                    <ActivitiesSection
                      activities={report.activities}
                      items={items}
                      showAuthor={context.identity.members.length > 0}
                      editable
                      canEdit={canEditActivity}
                      errorFor={errorFor}
                      handlers={handlers}
                    />
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      {report.condition
                        ? "Tidak perlu diisi karena hari ini tanpa kegiatan."
                        : "Pilih kondisi kegiatan dahulu."}
                    </p>
                  )
                ) : s === "tenaga" ? (
                  working ? (
                    <WorkforceSection
                      report={report}
                      editable={canEditRecap}
                      errorFor={errorFor}
                      onChange={update}
                    />
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      {report.condition
                        ? "Tidak perlu diisi karena hari ini tanpa kegiatan."
                        : "Pilih kondisi kegiatan dahulu."}
                    </p>
                  )
                ) : s === "cuaca" ? (
                  <WeatherSection
                    weather={report.weather}
                    editable={canEditRecap}
                    errorFor={errorFor}
                    onChange={(weather) => update({ weather })}
                  />
                ) : s === "material" ? (
                  <MaterialSection
                    report={report}
                    editable={canEditRecap}
                    errorFor={errorFor}
                    onChange={update}
                    newId={() => newId("m")}
                  />
                ) : s === "masalah" ? (
                  <IssueSection
                    report={report}
                    editable={canEditRecap}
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
                      disabled={!canEditRecap}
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

      {footer}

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
                "text-muted-foreground",
                save.error ? "text-danger" : "truncate",
              )}
            >
              {save.error ? (
                <button
                  type="button"
                  onClick={save.retry}
                  className="inline-flex items-start gap-1 text-left underline"
                >
                  <CircleAlert
                    aria-hidden
                    className="mt-0.5 size-3.5 shrink-0"
                  />
                  {save.text}
                </button>
              ) : (
                save.text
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
              {canEditRecap ? (
                <Button
                  size="lg"
                  className="h-11"
                  disabled={submitting}
                  onClick={submit}
                >
                  {submitting
                    ? "Mengirim…"
                    : resubmit
                      ? "Kirim ulang"
                      : "Kirim laporan"}
                </Button>
              ) : null}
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
