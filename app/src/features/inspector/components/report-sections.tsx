"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WORKFORCE_GROUP_LABEL, WORKFORCE_ROLES } from "@/config/workforce";
import type {
  DailyReport,
  IssueEntry,
  MaterialEntry,
  WeatherCondition,
  WeatherEntry,
  WeatherPeriod,
} from "@/features/reports/types";
import { WEATHER_PERIODS } from "@/features/reports/types";
import { WEATHER_LABEL } from "@/features/reports/validation";
import { cn } from "@/lib/utils";
import { ChoiceGroup, FieldError, Label, Stepper, YesNo } from "./fields";

type ErrorFor = (fieldId: string) => string | undefined;

const inputCls = (err?: string) =>
  cn(
    "h-11 w-full rounded-md border border-input bg-card px-3 text-base md:h-10 md:text-sm",
    err && "border-danger",
  );

function TextField({
  id,
  label,
  value,
  onChange,
  disabled,
  error,
  inputMode,
  type = "text",
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  error?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
  type?: string;
}) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <input
        id={id}
        type={type}
        value={value}
        inputMode={inputMode}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-galat` : undefined}
        onChange={(e) => onChange(e.currentTarget.value)}
        className={inputCls(error)}
      />
      <FieldError id={`${id}-galat`}>{error}</FieldError>
    </div>
  );
}

export function workforceTotals(w: Record<string, number>) {
  let manajemen = 0;
  let lapangan = 0;
  for (const r of WORKFORCE_ROLES) {
    const n = w[r.id] ?? 0;
    if (r.group === "manajemen") manajemen += n;
    else lapangan += n;
  }
  return { manajemen, lapangan, total: manajemen + lapangan };
}

export function WorkforceSection({
  report,
  editable,
  errorFor,
  onChange,
}: {
  report: DailyReport;
  editable: boolean;
  errorFor: ErrorFor;
  onChange: (patch: Partial<DailyReport>) => void;
}) {
  const totals = workforceTotals(report.workforce);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 md:grid-cols-2">
        {(["manajemen", "lapangan"] as const).map((g) => (
          <fieldset key={g} className="rounded-md border p-3">
            <legend className="px-1 text-sm font-semibold">
              {WORKFORCE_GROUP_LABEL[g]}{" "}
              <span className="tabular font-normal text-muted-foreground">
                ({totals[g]} orang)
              </span>
            </legend>
            <ul className="flex flex-col divide-y">
              {WORKFORCE_ROLES.filter((r) => r.group === g).map((r) => (
                <li
                  key={r.id}
                  className="flex items-center justify-between gap-2 py-1.5"
                >
                  <label htmlFor={`tk-${r.id}`} className="text-[15px]">
                    {r.label}
                  </label>
                  <Stepper
                    id={`tk-${r.id}`}
                    label={r.label}
                    value={report.workforce[r.id] ?? 0}
                    disabled={!editable}
                    invalid={Boolean(errorFor(`tk-${r.id}`))}
                    onChange={(v) =>
                      onChange({
                        workforce: { ...report.workforce, [r.id]: v },
                      })
                    }
                  />
                </li>
              ))}
            </ul>
          </fieldset>
        ))}
      </div>
      <p className="tabular text-sm font-semibold" aria-live="polite">
        Total {totals.total} orang
      </p>
      <FieldError id="tk-galat">
        {errorFor(`tk-${WORKFORCE_ROLES[0]?.id}`)}
      </FieldError>
      <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
        <TextField
          id="jam-mulai"
          label="Jam mulai"
          type="time"
          value={report.workStart}
          disabled={!editable}
          error={errorFor("jam-mulai")}
          onChange={(v) => onChange({ workStart: v })}
        />
        <TextField
          id="jam-selesai"
          label="Jam selesai"
          type="time"
          value={report.workEnd}
          disabled={!editable}
          error={errorFor("jam-selesai")}
          onChange={(v) => onChange({ workEnd: v })}
        />
      </div>
    </div>
  );
}

const WEATHER_OPTIONS: {
  value: Exclude<WeatherCondition, "">;
  label: string;
}[] = [
  { value: "baik", label: "Cerah" },
  { value: "gerimis", label: "Gerimis" },
  { value: "hujan", label: "Hujan" },
];

export function WeatherSection({
  weather,
  editable,
  errorFor,
  onChange,
}: {
  weather: Record<WeatherPeriod, WeatherEntry>;
  editable: boolean;
  errorFor: ErrorFor;
  onChange: (w: Record<WeatherPeriod, WeatherEntry>) => void;
}) {
  const set = (p: WeatherPeriod, patch: Partial<WeatherEntry>) =>
    onChange({ ...weather, [p]: { ...weather[p], ...patch } });
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {WEATHER_PERIODS.map((p) => {
        const e = weather[p];
        const wet = e.condition === "gerimis" || e.condition === "hujan";
        return (
          <div key={p} className="flex flex-col gap-2">
            <ChoiceGroup
              name={`cuaca-${p}`}
              legend={
                p === "malam"
                  ? `${WEATHER_LABEL[p]} (bila lembur)`
                  : WEATHER_LABEL[p]
              }
              value={e.condition}
              options={WEATHER_OPTIONS}
              columns={3}
              disabled={!editable}
              error={errorFor(`cuaca-${p}-baik`)}
              onChange={(v) => set(p, { condition: v })}
            />
            {wet ? (
              <div className="grid grid-cols-2 gap-3">
                <TextField
                  id={`cuaca-${p}-mulai`}
                  label="Hujan mulai"
                  type="time"
                  value={e.start}
                  disabled={!editable}
                  onChange={(v) => set(p, { start: v })}
                />
                <TextField
                  id={`cuaca-${p}-selesai`}
                  label="Hujan selesai"
                  type="time"
                  value={e.end}
                  disabled={!editable}
                  error={errorFor(`cuaca-${p}-selesai`)}
                  onChange={(v) => set(p, { end: v })}
                />
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export function MaterialSection({
  report,
  editable,
  errorFor,
  onChange,
  newId,
}: {
  report: DailyReport;
  editable: boolean;
  errorFor: ErrorFor;
  onChange: (patch: Partial<DailyReport>) => void;
  newId: () => string;
}) {
  const update = (id: string, patch: Partial<MaterialEntry>) =>
    onChange({
      materials: report.materials.map((m) =>
        m.id === id ? { ...m, ...patch } : m,
      ),
    });
  const add = () =>
    onChange({
      materials: [
        ...report.materials,
        {
          id: newId(),
          name: "",
          quantity: "",
          unit: "",
          status: "",
          reason: "",
        },
      ],
    });
  return (
    <div className="flex flex-col gap-3">
      <YesNo
        name="material"
        question="Ada material atau alat masuk hari ini?"
        value={report.hasMaterial}
        disabled={!editable}
        error={errorFor("material-tidak")}
        onChange={(v) =>
          onChange({
            hasMaterial: v,
            materials:
              v && report.materials.length === 0
                ? [
                    {
                      id: newId(),
                      name: "",
                      quantity: "",
                      unit: "",
                      status: "",
                      reason: "",
                    },
                  ]
                : report.materials,
          })
        }
      />
      {report.hasMaterial ? (
        <>
          <ul className="flex flex-col gap-3">
            {report.materials.map((m, i) => (
              <li key={m.id} className="rounded-md border p-3">
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-sm font-semibold">Material {i + 1}</p>
                  {editable ? (
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Hapus material ${i + 1}`}
                      onClick={() =>
                        onChange({
                          materials: report.materials.filter(
                            (x) => x.id !== m.id,
                          ),
                        })
                      }
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  ) : null}
                </div>
                <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
                  <TextField
                    id={`mat-${m.id}-nama`}
                    label="Nama material / alat"
                    value={m.name}
                    disabled={!editable}
                    error={errorFor(`mat-${m.id}-nama`)}
                    onChange={(v) => update(m.id, { name: v })}
                  />
                  <TextField
                    id={`mat-${m.id}-jumlah`}
                    label="Jumlah"
                    inputMode="decimal"
                    value={m.quantity}
                    disabled={!editable}
                    error={errorFor(`mat-${m.id}-jumlah`)}
                    onChange={(v) => update(m.id, { quantity: v })}
                  />
                  <TextField
                    id={`mat-${m.id}-satuan`}
                    label="Satuan"
                    value={m.unit}
                    disabled={!editable}
                    error={errorFor(`mat-${m.id}-satuan`)}
                    onChange={(v) => update(m.id, { unit: v })}
                  />
                </div>
                <div className="mt-3">
                  <ChoiceGroup
                    name={`mat-${m.id}`}
                    legend="Hasil pemeriksaan"
                    value={m.status}
                    options={[
                      { value: "diterima", label: "Diterima" },
                      { value: "ditolak", label: "Ditolak" },
                    ]}
                    disabled={!editable}
                    error={errorFor(`mat-${m.id}-diterima`)}
                    onChange={(v) => update(m.id, { status: v })}
                  />
                </div>
                {m.status === "ditolak" ? (
                  <div className="mt-3">
                    <TextField
                      id={`mat-${m.id}-alasan`}
                      label="Alasan ditolak"
                      value={m.reason}
                      disabled={!editable}
                      error={errorFor(`mat-${m.id}-alasan`)}
                      onChange={(v) => update(m.id, { reason: v })}
                    />
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
          {editable ? (
            <Button
              id="material-tambah"
              variant="outline"
              size="lg"
              className="w-full sm:w-auto"
              onClick={add}
            >
              <Plus aria-hidden />
              Tambah material
            </Button>
          ) : null}
          <FieldError id="material-tambah-galat">
            {errorFor("material-tambah")}
          </FieldError>
        </>
      ) : null}
    </div>
  );
}

export function IssueSection({
  report,
  editable,
  errorFor,
  onChange,
  newId,
}: {
  report: DailyReport;
  editable: boolean;
  errorFor: ErrorFor;
  onChange: (patch: Partial<DailyReport>) => void;
  newId: () => string;
}) {
  const blank = (): IssueEntry => ({
    id: newId(),
    problem: "",
    location: "",
    impact: "",
    solution: "",
    status: "",
  });
  const update = (id: string, patch: Partial<IssueEntry>) =>
    onChange({
      issues: report.issues.map((m) => (m.id === id ? { ...m, ...patch } : m)),
    });
  return (
    <div className="flex flex-col gap-3">
      <YesNo
        name="masalah"
        question="Ada kendala di lapangan hari ini?"
        value={report.hasIssue}
        disabled={!editable}
        error={errorFor("masalah-tidak")}
        onChange={(v) =>
          onChange({
            hasIssue: v,
            issues: v && report.issues.length === 0 ? [blank()] : report.issues,
          })
        }
      />
      {report.hasIssue ? (
        <>
          <ul className="flex flex-col gap-3">
            {report.issues.map((m, i) => (
              <li key={m.id} className="rounded-md border p-3">
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-sm font-semibold">Masalah {i + 1}</p>
                  {editable ? (
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Hapus masalah ${i + 1}`}
                      onClick={() =>
                        onChange({
                          issues: report.issues.filter((x) => x.id !== m.id),
                        })
                      }
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  ) : null}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <TextField
                    id={`iss-${m.id}-masalah`}
                    label="Masalah"
                    value={m.problem}
                    disabled={!editable}
                    error={errorFor(`iss-${m.id}-masalah`)}
                    onChange={(v) => update(m.id, { problem: v })}
                  />
                  <TextField
                    id={`iss-${m.id}-lokasi`}
                    label="Lokasi"
                    value={m.location}
                    disabled={!editable}
                    error={errorFor(`iss-${m.id}-lokasi`)}
                    onChange={(v) => update(m.id, { location: v })}
                  />
                  <TextField
                    id={`iss-${m.id}-dampak`}
                    label="Dampak ke progres (opsional)"
                    value={m.impact}
                    disabled={!editable}
                    onChange={(v) => update(m.id, { impact: v })}
                  />
                  <TextField
                    id={`iss-${m.id}-solusi`}
                    label="Tindak lanjut (opsional)"
                    value={m.solution}
                    disabled={!editable}
                    onChange={(v) => update(m.id, { solution: v })}
                  />
                </div>
                <div className="mt-3">
                  <ChoiceGroup
                    name={`iss-${m.id}`}
                    legend="Status"
                    value={m.status}
                    options={[
                      { value: "terbuka", label: "Masih terbuka" },
                      { value: "selesai", label: "Selesai" },
                    ]}
                    disabled={!editable}
                    error={errorFor(`iss-${m.id}-terbuka`)}
                    onChange={(v) => update(m.id, { status: v })}
                  />
                </div>
              </li>
            ))}
          </ul>
          {editable ? (
            <Button
              id="masalah-tambah"
              variant="outline"
              size="lg"
              className="w-full sm:w-auto"
              onClick={() => onChange({ issues: [...report.issues, blank()] })}
            >
              <Plus aria-hidden />
              Tambah masalah
            </Button>
          ) : null}
          <FieldError id="masalah-tambah-galat">
            {errorFor("masalah-tambah")}
          </FieldError>
        </>
      ) : null}
    </div>
  );
}
