"use client";
import { ArrowLeft } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { computeRab } from "@/features/rab/calc";
import { buildCalendar } from "@/features/schedule/calendar";
import { cn } from "@/lib/utils";
import { KIND_HINT, KIND_LABEL } from "../engine";
import { DASH, formatDate, rupiahTotal } from "../format";
import {
  type ChangeActions,
  ChangeError,
  type DraftHeader,
  useChangeSource,
} from "../source";
import type { ChangeKind } from "../types";

const KINDS: ChangeKind[] = ["cco", "addendum", "jadwal"];

export type DocValues = Omit<DraftHeader, "kind"> & {
  approvalDoc?: string;
  officialValue?: string;
};

const inputClass =
  "h-10 w-full rounded-md border border-input bg-card px-2.5 text-base disabled:bg-muted disabled:text-muted-foreground md:h-9 md:text-sm";

/** Field dokumen perubahan; dipakai pada form baru dan editor draf. */
export function DocFields({
  values,
  onChange,
  kind,
  readOnly = false,
  errors = {},
  files,
}: {
  values: DocValues;
  onChange: (patch: Partial<DocValues>) => void;
  kind: ChangeKind;
  readOnly?: boolean;
  errors?: Partial<Record<keyof DocValues, string>>;
  /** Daftar berkas; tanpa ini nama berkas contoh T01 yang ditampilkan. */
  files?: React.ReactNode;
}) {
  const uid = useId();
  const field = (
    key: keyof DocValues,
    label: string,
    opts: {
      type?: string;
      hint?: string;
      inputMode?: "numeric" | "decimal";
      wide?: boolean;
      placeholder?: string;
    } = {},
  ) => {
    const id = `${uid}-${key}`;
    const err = errors[key];
    return (
      <div className={cn("flex flex-col gap-1", opts.wide && "sm:col-span-2")}>
        <label htmlFor={id} className="text-[13px] font-medium">
          {label}
        </label>
        <input
          id={id}
          type={opts.type ?? "text"}
          inputMode={opts.inputMode}
          value={values[key] ?? ""}
          placeholder={opts.placeholder}
          disabled={readOnly}
          aria-invalid={err ? true : undefined}
          aria-describedby={
            err ? `${id}-err` : opts.hint ? `${id}-hint` : undefined
          }
          onChange={(e) => onChange({ [key]: e.currentTarget.value })}
          className={cn(inputClass, err && "border-danger")}
        />
        {err ? (
          <p id={`${id}-err`} className="text-[12px] text-danger">
            {err}
          </p>
        ) : opts.hint ? (
          <p id={`${id}-hint`} className="text-[12px] text-muted-foreground">
            {opts.hint}
          </p>
        ) : null}
      </div>
    );
  };
  const reasonId = `${uid}-reason`;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {field("number", "Nomor dokumen", {
        placeholder:
          kind === "cco" ? "mis. CCO-02/PPK/I/2027" : "mis. 02/ADD/PPK/I/2027",
      })}
      {files === undefined
        ? field("supportDoc", "Dokumen pendukung (simulasi)", {
            hint: "Nama berkas rujukan. Unggah berkas nyata belum tersedia pada prototipe.",
          })
        : field("durationDays", "Durasi baru (hari kalender)", {
            inputMode: "numeric",
            hint: "Kosongkan bila durasi tetap.",
          })}
      {field("docDate", "Tanggal dokumen", { type: "date" })}
      {field("effectiveDate", "Tanggal berlaku", {
        type: "date",
        hint: "Tanggal mendatang tidak mengganti kontrak yang berlaku hari ini.",
      })}
      {files === undefined
        ? field("durationDays", "Durasi baru (hari kalender)", {
            inputMode: "numeric",
            hint: "Kosongkan bila durasi tetap.",
          })
        : null}
      {kind === "addendum" && values.officialValue !== undefined
        ? field("officialValue", "Nilai kontrak resmi (Rp)", {
            inputMode: "decimal",
            hint: "Sesuai dokumen addendum. Kosongkan bila belum ditetapkan.",
          })
        : null}
      {files === undefined && kind !== "cco" && values.approvalDoc !== undefined
        ? field("approvalDoc", "Dokumen pengesahan (simulasi)", {
            hint: "Nomor atau nama dokumen pengesahan yang sudah ditandatangani.",
          })
        : null}
      <div className="flex flex-col gap-1 sm:col-span-2">
        <label htmlFor={reasonId} className="text-[13px] font-medium">
          Alasan perubahan
        </label>
        <textarea
          id={reasonId}
          rows={3}
          maxLength={500}
          value={values.reason}
          disabled={readOnly}
          aria-invalid={errors.reason ? true : undefined}
          onChange={(e) => onChange({ reason: e.currentTarget.value })}
          className="w-full rounded-md border border-input bg-card px-2.5 py-2 text-base disabled:bg-muted disabled:text-muted-foreground md:text-sm"
        />
      </div>
      {files ? <div className="sm:col-span-2">{files}</div> : null}
    </div>
  );
}

export function validateDocValues(
  v: DocValues,
): Partial<Record<keyof DocValues, string>> {
  const out: Partial<Record<keyof DocValues, string>> = {};
  const d = v.durationDays.trim();
  if (d && !(Number.isInteger(Number(d)) && Number(d) > 0))
    out.durationDays = "Isi bilangan bulat hari lebih dari 0, atau kosongkan.";
  if (v.docDate && v.effectiveDate && v.effectiveDate < v.docDate)
    out.effectiveDate =
      "Tanggal berlaku sebelum tanggal dokumen. Periksa kembali.";
  return out;
}

export function ChangeForm({
  actions,
  onCancel,
  onCreated,
}: {
  actions: ChangeActions;
  onCancel: () => void;
  onCreated: (id: string) => void;
}) {
  const { effective: eff } = useChangeSource();
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<ChangeKind | null>(null);
  const [values, setValues] = useState<DocValues>({
    number: "",
    docDate: "",
    effectiveDate: "",
    reason: "",
    supportDoc: "",
    durationDays: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const errors = touched ? validateDocValues(values) : {};
  const totals = useMemo(
    () => computeRab(eff.rows, eff.project.contract),
    [eff],
  );
  const cal = useMemo(() => {
    const r = eff.calendar ? buildCalendar(eff.calendar) : null;
    return r?.ok ? r.calendar : null;
  }, [eff.calendar]);
  const uid = useId();

  const submit = async () => {
    setTouched(true);
    if (!kind) {
      setError("Pilih jenis perubahan.");
      return;
    }
    if (Object.keys(validateDocValues(values)).length) {
      setError("Periksa isian yang ditandai.");
      return;
    }
    setBusy(true);
    try {
      onCreated(await actions.create({ kind, ...values }));
    } catch (e) {
      setBusy(false);
      setError(
        e instanceof ChangeError ? e.message : "Draf belum dibuat. Coba lagi.",
      );
    }
  };

  return (
    <section
      aria-label="Buat perubahan"
      className="flex flex-col gap-4 rounded-lg border bg-card p-3 sm:p-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onCancel}>
          <ArrowLeft aria-hidden /> Daftar perubahan
        </Button>
        <h2 className="text-base font-semibold">Buat perubahan</h2>
      </div>

      <div className="rounded-md border bg-surface-subtle px-3 py-2 text-[13px]">
        <p className="font-medium">
          Dasar draf: {eff.project.contract.version} (kontrak aktif)
        </p>
        <p className="tabular text-muted-foreground">
          Nilai kontrak {rupiahTotal(totals.official ?? totals.total)} •{" "}
          {cal
            ? `${cal.durationDays} hari, ${formatDate(cal.start)} – ${formatDate(cal.end)}`
            : DASH}{" "}
          • {totals.itemCount} pekerjaan
        </p>
        <p className="text-muted-foreground">
          Draf menyalin kontrak aktif. Kontrak aktif tidak berubah sampai
          perubahan diaktivasi.
        </p>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-[13px] font-medium">
          Jenis perubahan
        </legend>
        <div className="grid gap-2 md:grid-cols-3">
          {KINDS.map((k) => (
            <label
              key={k}
              className={cn(
                "flex cursor-pointer gap-2 rounded-md border px-3 py-2 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                kind === k ? "border-primary bg-secondary" : "bg-card",
              )}
            >
              <input
                type="radio"
                name={`${uid}-kind`}
                value={k}
                checked={kind === k}
                onChange={() => {
                  setKind(k);
                  setError(null);
                }}
                className="mt-1 size-4 shrink-0 accent-[var(--primary)]"
              />
              <span>
                <span className="block text-sm font-medium">
                  {KIND_LABEL[k]}
                </span>
                <span className="block text-[12px] text-muted-foreground">
                  {KIND_HINT[k]}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <DocFields
        values={values}
        kind={kind ?? "cco"}
        errors={errors}
        files={
          <p className="text-[13px] text-muted-foreground">
            Berkas pendukung dan pengesahan dilampirkan setelah draf dibuat.
          </p>
        }
        onChange={(p) => setValues((v) => ({ ...v, ...p }))}
      />

      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2 border-t pt-3">
        <Button variant="outline" onClick={onCancel}>
          Batal
        </Button>
        <Button disabled={busy} onClick={() => void submit()}>
          {busy ? "Membuat…" : "Buat draf"}
        </Button>
      </div>
    </section>
  );
}
