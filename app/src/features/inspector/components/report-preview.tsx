"use client";

import { CircleAlert } from "lucide-react";
import type * as React from "react";
import { WORKFORCE_GROUP_LABEL, WORKFORCE_ROLES } from "@/config/workforce";
import type { DailyReport, ReportContext } from "@/features/reports/types";
import { CONDITION_LABEL, WEATHER_PERIODS } from "@/features/reports/types";
import type { FieldError, SectionId } from "@/features/reports/validation";
import { activityVolume, WEATHER_LABEL } from "@/features/reports/validation";
import { formatDateWeekday, formatQuantity } from "@/lib/format";
import { Thumb } from "./photo-strip";
import { workforceTotals } from "./report-sections";

const WEATHER_TEXT = {
  baik: "Cerah",
  gerimis: "Gerimis",
  hujan: "Hujan",
} as const;
const dash = "—";

function Block({
  title,
  section,
  onEdit,
  children,
}: {
  title: string;
  section: SectionId;
  onEdit?: (s: SectionId) => void;
  children: React.ReactNode;
}) {
  return (
    <section className="border-t py-3 first:border-t-0" aria-label={title}>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        {onEdit ? (
          <button
            type="button"
            onClick={() => onEdit(section)}
            className="-my-2 min-h-11 px-2 text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            Ubah<span className="sr-only"> {title.toLowerCase()}</span>
          </button>
        ) : null}
      </div>
      <div className="text-[15px] leading-6">{children}</div>
    </section>
  );
}

/** Ringkasan laporan sebelum dikirim, juga dipakai Team Leader saat memeriksa. */
export function ReportPreview({
  report,
  context,
  errors,
  onEdit,
  onFixError,
}: {
  report: DailyReport;
  context: ReportContext;
  errors?: readonly FieldError[];
  onEdit?: (s: SectionId) => void;
  onFixError?: (e: FieldError) => void;
}) {
  const { identity } = context;
  const byCode = new Map(context.items.map((i) => [i.code, i]));
  const working = report.condition === "ada-kegiatan";
  const totals = workforceTotals(report.workforce);
  return (
    <div>
      {errors && errors.length > 0 ? (
        <div
          role="alert"
          className="mb-3 rounded-md border border-danger/40 bg-danger-soft p-3"
        >
          <p className="flex items-center gap-1.5 text-sm font-semibold text-danger">
            <CircleAlert aria-hidden className="size-4" />
            {errors.length} isian perlu dilengkapi sebelum dikirim
          </p>
          <ul className="mt-1.5 flex flex-col">
            {errors.slice(0, 8).map((e, i) => (
              <li key={`${e.fieldId}-${i}`}>
                <button
                  type="button"
                  onClick={() => onFixError?.(e)}
                  className="min-h-9 text-left text-sm text-foreground underline underline-offset-4"
                >
                  {e.message}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <Block title="Identitas" section="identitas">
        <p>
          <span className="font-semibold">{report.number}</span> •{" "}
          {formatDateWeekday(report.date)}
        </p>
        <p className="text-muted-foreground">
          {identity.projectName} • Hari ke-{identity.dayNumber} • Minggu ke-
          {identity.weekNumber}
        </p>
        <p className="text-muted-foreground">PIC {report.pic}</p>
      </Block>

      <Block title="Kondisi kegiatan" section="kondisi" onEdit={onEdit}>
        <p>{report.condition ? CONDITION_LABEL[report.condition] : dash}</p>
        {!working && report.conditionReason ? (
          <p className="text-muted-foreground">{report.conditionReason}</p>
        ) : null}
      </Block>

      {working ? (
        <Block title="Pekerjaan dan volume" section="kegiatan" onEdit={onEdit}>
          {report.activities.length === 0 ? (
            <p>{dash}</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {report.activities.map((a) => {
                const item = byCode.get(a.itemCode);
                const v = activityVolume(a.volume);
                return (
                  <li key={a.id}>
                    <p>
                      <span className="font-semibold">{a.itemCode}</span>{" "}
                      {item?.description}
                    </p>
                    <p className="tabular text-muted-foreground">
                      {v != null && !Number.isNaN(v) && v > 0 && item
                        ? formatQuantity(v, item.unit)
                        : "Tanpa volume"}{" "}
                      • {a.location || dash}
                      {a.author && a.author !== report.pic
                        ? ` • oleh ${a.author}`
                        : ""}
                    </p>
                    {a.description ? (
                      <p className="text-muted-foreground">{a.description}</p>
                    ) : null}
                    {a.photos.length > 0 ? (
                      <ul
                        className="mt-1.5 flex flex-wrap gap-1.5"
                        aria-label={`Foto ${a.itemCode}`}
                      >
                        {a.photos.map((p) => (
                          <li
                            key={p.id}
                            className="size-14 overflow-hidden rounded border"
                          >
                            <Thumb photo={p} />
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </Block>
      ) : null}

      {working ? (
        <Block title="Tenaga kerja" section="tenaga" onEdit={onEdit}>
          <p className="tabular">
            {WORKFORCE_GROUP_LABEL.manajemen} {totals.manajemen} •{" "}
            {WORKFORCE_GROUP_LABEL.lapangan} {totals.lapangan} •{" "}
            <span className="font-semibold">Total {totals.total} orang</span>
          </p>
          <p className="text-muted-foreground">
            {WORKFORCE_ROLES.filter((r) => (report.workforce[r.id] ?? 0) > 0)
              .map((r) => `${r.label} ${report.workforce[r.id]}`)
              .join(", ") || dash}
          </p>
          <p className="tabular text-muted-foreground">
            Jam kerja {report.workStart || dash}–{report.workEnd || dash}
          </p>
        </Block>
      ) : null}

      <Block title="Cuaca" section="cuaca" onEdit={onEdit}>
        <p>
          {WEATHER_PERIODS.filter(
            (p) => p !== "malam" || report.weather[p].condition,
          )
            .map((p) => {
              const w = report.weather[p];
              const text = w.condition ? WEATHER_TEXT[w.condition] : dash;
              const time =
                w.condition !== "baik" && w.start
                  ? ` ${w.start}–${w.end || "?"}`
                  : "";
              return `${WEATHER_LABEL[p]} ${text.toLowerCase()}${time}`;
            })
            .join(" • ")}
        </p>
      </Block>

      <Block title="Material dan alat" section="material" onEdit={onEdit}>
        {report.hasMaterial ? (
          <ul>
            {report.materials.map((m) => (
              <li key={m.id}>
                {m.name || dash} • {m.quantity} {m.unit} •{" "}
                {m.status === "ditolak"
                  ? `Ditolak: ${m.reason}`
                  : m.status === "diterima"
                    ? "Diterima"
                    : dash}
              </li>
            ))}
          </ul>
        ) : (
          <p>{report.hasMaterial === false ? "Tidak ada" : dash}</p>
        )}
      </Block>

      <Block title="Masalah lapangan" section="masalah" onEdit={onEdit}>
        {report.hasIssue ? (
          <ul>
            {report.issues.map((m) => (
              <li key={m.id}>
                {m.problem || dash} • {m.location || dash} •{" "}
                {m.status === "selesai"
                  ? "Selesai"
                  : m.status === "terbuka"
                    ? "Masih terbuka"
                    : dash}
                {m.solution ? (
                  <span className="block text-muted-foreground">
                    {m.solution}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p>{report.hasIssue === false ? "Tidak ada" : dash}</p>
        )}
      </Block>

      <Block title="Catatan" section="catatan" onEdit={onEdit}>
        <p className="whitespace-pre-line">{report.notes || dash}</p>
      </Block>
    </div>
  );
}
