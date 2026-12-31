"use client";

import { useState } from "react";
import { Field, fieldClass } from "@/components/ui/form-field";
import { FileLinks } from "./file-links";

const dayCount = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;

/** Lampiran dari laporan disetujui pada rentang tanggal pilihan. */
export function AttachmentsForm({
  base,
  initial,
  min,
  max,
  maxDays,
}: {
  base: string;
  initial: { from: string; to: string };
  min: string;
  max: string;
  maxDays: number;
}) {
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const error =
    !from || !to
      ? "Isi kedua tanggal."
      : from > to
        ? "Tanggal awal harus sebelum tanggal akhir."
        : dayCount(from, to) > maxDays
          ? `Pilih paling banyak ${maxDays} hari per berkas.`
          : undefined;
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="lampiran-dari" label="Dari tanggal">
          {(a) => (
            <input
              {...a}
              type="date"
              value={from}
              min={min}
              max={max}
              onChange={(e) => setFrom(e.currentTarget.value)}
              className={fieldClass}
            />
          )}
        </Field>
        <Field id="lampiran-sampai" label="Sampai tanggal" error={error}>
          {(a) => (
            <input
              {...a}
              type="date"
              value={to}
              min={min}
              max={max}
              onChange={(e) => setTo(e.currentTarget.value)}
              className={fieldClass}
            />
          )}
        </Field>
      </div>
      {error ? null : (
        <FileLinks
          href={`${base}/lampiran?dari=${from}&sampai=${to}`}
          name="Lampiran"
        />
      )}
    </div>
  );
}
