"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, fieldClass, FormMessage } from "@/components/ui/form-field";
import { useHydrated } from "@/lib/use-hydrated";
import { useUnsavedGuard } from "@/shared/unsaved";
import { type DocumentResult, saveDocumentSettings } from "../actions";
import {
  type DocumentKind,
  type DocumentSettings,
  MAX_SIGNATORIES,
  SETTING_FIELDS,
  SETTING_LABEL,
  SIGNATORY_FIELDS,
  SIGNATORY_LABEL,
  type Signatory,
} from "../settings";

const LOGOS = [
  { key: "agencyLogo", label: "Logo instansi" },
  { key: "contractorLogo", label: "Logo kontraktor" },
] as const;
type LogoKey = (typeof LOGOS)[number]["key"];

const emptySignatory: Signatory = {
  heading: "Diperiksa Oleh",
  role: "",
  organization: "",
  name: "",
  position: "",
  nip: "",
};

/** PR-05 • Kop, logo, pejabat, jabatan dan urutan tanda tangan. */
export function SettingsForm({
  projectId,
  kind,
  revision,
  initial,
}: {
  projectId: string;
  kind: DocumentKind;
  revision: number;
  initial: DocumentSettings;
}) {
  const hydrated = useHydrated();
  const [value, setValue] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [files, setFiles] = useState<Partial<Record<LogoKey, File>>>({});
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<DocumentResult | null>(null);
  useUnsavedGuard(
    Object.values(files).some(Boolean) ||
      JSON.stringify(value) !== JSON.stringify(saved),
  );
  const errors = result?.errors ?? {};
  const change = (patch: Partial<DocumentSettings>) => {
    setValue((v) => ({ ...v, ...patch }));
    setResult(null);
  };
  const people = value.signatories;
  const setPerson = (i: number, patch: Partial<Signatory>) =>
    change({
      signatories: people.map((p, k) => (k === i ? { ...p, ...patch } : p)),
    });
  const move = (i: number, by: number) => {
    const next = [...people];
    next.splice(i + by, 0, ...next.splice(i, 1));
    change({ signatories: next });
  };

  const save = async () => {
    if (busy) return;
    setBusy(true);
    const data = new FormData();
    data.set("projectId", projectId);
    data.set("kind", kind);
    data.set("revision", String(revision));
    data.set("content", JSON.stringify(value));
    if (all) data.set("all", "1");
    for (const { key } of LOGOS) {
      const file = files[key];
      if (file) data.set(`${key}File`, file);
    }
    try {
      const res = await saveDocumentSettings(data);
      setResult(res);
      if (res.saved) {
        setValue(res.saved);
        setSaved(res.saved);
        setFiles({});
      }
    } catch {
      setResult({
        status: "error",
        message: "Belum tersimpan. Periksa koneksi, lalu coba lagi.",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="flex flex-col gap-5"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-semibold">Kop laporan</legend>
        {SETTING_FIELDS.map((f) => (
          <Field
            key={f}
            id={`kop-${f}`}
            label={SETTING_LABEL[f]}
            error={errors[f]}
          >
            {(a) => (
              <input
                {...a}
                value={value[f]}
                maxLength={200}
                onChange={(e) => change({ [f]: e.currentTarget.value })}
                className={fieldClass}
              />
            )}
          </Field>
        ))}
        {LOGOS.map(({ key, label }) => (
          <Field
            key={key}
            id={`kop-${key}`}
            label={label}
            error={errors[key]}
            hint={
              files[key]
                ? "Logo baru dipakai setelah disimpan."
                : value[key]
                  ? "Logo sudah tersimpan. Pilih berkas untuk mengganti."
                  : "PNG atau JPEG, paling besar 1 MB."
            }
          >
            {(a) => (
              <div className="flex gap-2">
                <input
                  {...a}
                  // Pilihan berkas dikosongkan setelah tersimpan.
                  key={value[key]}
                  type="file"
                  accept="image/png,image/jpeg"
                  onChange={(e) => {
                    const file = e.currentTarget.files?.[0];
                    setFiles((v) => ({ ...v, [key]: file }));
                    setResult(null);
                  }}
                  className={`${fieldClass} py-2 text-sm file:mr-2`}
                />
                {value[key] && !files[key] ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11 md:h-10"
                    aria-label={`Hapus ${label.toLowerCase()}`}
                    onClick={() => change({ [key]: "" })}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                ) : null}
              </div>
            )}
          </Field>
        ))}
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 text-sm font-semibold">
          Tanda tangan, urut dari kiri ke kanan
        </legend>
        {errors.signatories ? (
          <FormMessage status="error">{errors.signatories}</FormMessage>
        ) : null}
        {people.map((p, i) => (
          <div
            // Urutan adalah identitas baris; semua isian terkendali.
            key={i}
            role="group"
            aria-label={`Penanda tangan ${i + 1}`}
            className="flex flex-col gap-3 rounded-md border p-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">
                Penanda tangan {i + 1}
              </span>
              <span className="flex gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Geser penanda tangan ${i + 1} ke kiri`}
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                >
                  <ArrowUp aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Geser penanda tangan ${i + 1} ke kanan`}
                  disabled={i === people.length - 1}
                  onClick={() => move(i, 1)}
                >
                  <ArrowDown aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Hapus penanda tangan ${i + 1}`}
                  onClick={() =>
                    change({ signatories: people.filter((_, k) => k !== i) })
                  }
                >
                  <Trash2 aria-hidden />
                </Button>
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {SIGNATORY_FIELDS.map((f) => (
                <Field
                  key={f}
                  id={`ttd-${i}-${f}`}
                  label={SIGNATORY_LABEL[f]}
                  error={errors[`signatories.${i}.${f}`]}
                >
                  {(a) => (
                    <input
                      {...a}
                      value={p[f]}
                      maxLength={200}
                      onChange={(e) =>
                        setPerson(i, { [f]: e.currentTarget.value })
                      }
                      className={fieldClass}
                    />
                  )}
                </Field>
              ))}
            </div>
          </div>
        ))}
        {people.length < MAX_SIGNATORIES ? (
          <Button
            type="button"
            variant="outline"
            className="h-11 self-start"
            onClick={() =>
              change({ signatories: [...people, { ...emptySignatory }] })
            }
          >
            <Plus aria-hidden />
            Tambah penanda tangan
          </Button>
        ) : null}
      </fieldset>

      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={all}
          onChange={(e) => setAll(e.currentTarget.checked)}
          className="size-5"
        />
        Terapkan ke semua jenis laporan
      </label>
      <FormMessage status={result?.status}>{result?.message}</FormMessage>
      <Button
        type="submit"
        size="lg"
        className="h-11 self-stretch sm:self-start"
        disabled={!hydrated || busy}
      >
        {busy ? "Menyimpan…" : "Simpan kop dan pejabat"}
      </Button>
    </form>
  );
}
