"use client";

import {
  FileSpreadsheet,
  FlaskConical,
  TriangleAlert,
  Upload,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { codePaths, computeRab } from "../calc";
import { findRabProject } from "../data";
import type { RabContract, RabField, RabRow } from "../types";
import { displayNumber, FIELD_LABEL, formatMoney } from "./rab-grid";

type Step = "pilih" | "pemetaan" | "validasi";
const STEPS: { id: Step; label: string }[] = [
  { id: "pilih", label: "Pilih berkas" },
  { id: "pemetaan", label: "Pratinjau dan pemetaan" },
  { id: "validasi", label: "Validasi dan konfirmasi" },
];
const SHEETS = [
  { id: "M1", label: "M1 • volume dan harga" },
  { id: "TS", label: "TS • jadwal saja" },
];
const COLUMNS = ["B", "C", "D", "G", "H", "I", "J", "K", "L"];
const DEFAULT_MAP: Record<RabField, string> = {
  code: "B",
  description: "D",
  unit: "G",
  volume: "H",
  unitPrice: "J",
};
const SOURCE = "draf-transmisi-pipa";

/** Hasil parsing simulasi: struktur template kantor dengan data sintetis. */
function simulatedRows(slug: string): RabRow[] {
  const src = findRabProject(SOURCE)!.rows;
  const id = new Map(src.map((r, i) => [r.id, `${slug}:imp:${i + 1}`]));
  return src.map((r) => ({
    ...r,
    id: id.get(r.id)!,
    parentId: r.parentId ? id.get(r.parentId)! : null,
  }));
}

export function ImportDialog({
  open,
  onOpenChange,
  slug,
  contract,
  currentRows,
  onImport,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  slug: string;
  contract: RabContract;
  currentRows: number;
  onImport: (rows: RabRow[]) => void;
}) {
  const [step, setStep] = useState<Step>("pilih");
  const [file, setFile] = useState<File | null>(null);
  const [sheet, setSheet] = useState("M1");
  const [headerRow, setHeaderRow] = useState("14");
  const [map, setMap] = useState(DEFAULT_MAP);
  const rows = useMemo(() => simulatedRows(slug), [slug]);
  const paths = useMemo(() => codePaths(rows), [rows]);
  const totals = useMemo(() => computeRab(rows, contract), [rows, contract]);

  const reset = () => {
    setStep("pilih");
    setFile(null);
    setSheet("M1");
    setHeaderRow("14");
    setMap(DEFAULT_MAP);
  };

  const mapped = Object.values(map);
  const mappingError =
    sheet === "TS"
      ? "Sheet TS hanya memuat jadwal tanpa volume dan harga. Pilih sheet RAB atau unggah file RAB pendamping."
      : new Set(mapped).size !== mapped.length
        ? "Satu kolom Excel dipetakan ke dua isian. Periksa pemetaan."
        : null;

  // Simulasi: berkas bernama "*salah*" menghasilkan kesalahan agar alur penolakan dapat diuji.
  const fileErrors =
    file && /salah/i.test(file.name)
      ? [
          {
            cell: `${sheet}!${map.unit}27`,
            problem: "Satuan kosong",
            hint: "Isi satuan pada baris 27.",
          },
          {
            cell: `${sheet}!${map.code}31`,
            problem: "Kode ganda “3” di IV.A",
            hint: "Gunakan nomor urut yang belum dipakai.",
          },
          {
            cell: `${sheet}!${map.volume}44`,
            problem: "Volume negatif (−4)",
            hint: "Volume kontrak tidak boleh negatif.",
          },
        ]
      : [];

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) reset();
      }}
    >
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl">
        <DialogTitle>Import RAB dari Excel</DialogTitle>
        <DialogDescription>
          Isi tabel dari format Excel kantor. Data draf diganti hanya setelah
          konfirmasi.
        </DialogDescription>
        <p className="flex items-start gap-2 rounded-md border border-[#f1d6a8] bg-warning-soft px-3 py-2 text-[13px] text-warning">
          <FlaskConical aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>
            <strong>Simulasi parsing.</strong> Isi berkas belum dibaca;
            pratinjau memakai struktur template kantor dengan data sintetis.
            Import produksi dikerjakan pada T04.
          </span>
        </p>

        <ol
          className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]"
          aria-label="Langkah import"
        >
          {STEPS.map((s, i) => (
            <li
              key={s.id}
              aria-current={s.id === step ? "step" : undefined}
              className={cn(
                s.id === step
                  ? "font-semibold text-foreground"
                  : "text-muted-foreground",
              )}
            >
              {i + 1}. {s.label}
            </li>
          ))}
        </ol>

        {step === "pilih" ? (
          <div className="flex flex-col gap-3">
            <label
              htmlFor="rab-file"
              className="flex min-h-32 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed bg-surface-subtle p-4 text-center hover:bg-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring"
            >
              <Upload aria-hidden className="size-6 text-muted-foreground" />
              <span className="text-sm font-medium">
                {file ? file.name : "Pilih berkas Excel (.xlsx)"}
              </span>
              <span className="text-[13px] text-muted-foreground">
                {file
                  ? `${(file.size / 1024).toFixed(0)} KB`
                  : "Format kantor: NO, URAIAN, SAT, VOLUME, HARGA SATUAN"}
              </span>
              <input
                id="rab-file"
                type="file"
                accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                className="sr-only"
                onChange={(e) => setFile(e.currentTarget.files?.[0] ?? null)}
              />
            </label>
          </div>
        ) : null}

        {step === "pemetaan" ? (
          <div className="flex flex-col gap-3">
            <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
              <div>
                <label
                  htmlFor="imp-sheet"
                  className="mb-1 block text-sm font-medium"
                >
                  Sheet
                </label>
                <select
                  id="imp-sheet"
                  value={sheet}
                  onChange={(e) => setSheet(e.currentTarget.value)}
                  className="h-10 w-full rounded-md border border-input bg-card px-2 text-base md:text-sm"
                >
                  {SHEETS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="imp-header"
                  className="mb-1 block text-sm font-medium"
                >
                  Baris header
                </label>
                <input
                  id="imp-header"
                  inputMode="numeric"
                  value={headerRow}
                  onChange={(e) =>
                    setHeaderRow(e.currentTarget.value.replace(/\D/g, ""))
                  }
                  className="tabular h-10 w-full rounded-md border border-input bg-card px-2 text-base md:text-sm"
                />
              </div>
            </div>
            <fieldset>
              <legend className="mb-1 text-sm font-medium">
                Pemetaan kolom
              </legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {(Object.keys(DEFAULT_MAP) as RabField[]).map((f) => (
                  <div key={f}>
                    <label
                      htmlFor={`imp-${f}`}
                      className="mb-0.5 block text-[13px] text-muted-foreground"
                    >
                      {FIELD_LABEL[f]}
                    </label>
                    <select
                      id={`imp-${f}`}
                      value={map[f]}
                      onChange={(e) =>
                        setMap({ ...map, [f]: e.currentTarget.value })
                      }
                      className="h-10 w-full rounded-md border border-input bg-card px-2 text-base md:text-sm"
                    >
                      {COLUMNS.map((c) => (
                        <option key={c} value={c}>
                          Kolom {c}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </fieldset>
            {mappingError ? (
              <p
                role="alert"
                className="flex items-start gap-1.5 text-sm font-medium text-danger"
              >
                <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                {mappingError}
              </p>
            ) : (
              <div className="overflow-x-auto rounded-md border">
                <table className="w-full min-w-[560px] text-[13px]">
                  <caption className="sr-only">
                    Pratinjau 8 baris pertama
                  </caption>
                  <thead className="bg-[#eef2f6] text-left text-muted-foreground">
                    <tr>
                      <th className="px-2 py-1.5 font-medium">Baris</th>
                      {(Object.keys(DEFAULT_MAP) as RabField[]).map((f) => (
                        <th
                          key={f}
                          className={cn(
                            "px-2 py-1.5 font-medium",
                            (f === "volume" || f === "unitPrice") &&
                              "text-right",
                          )}
                        >
                          {FIELD_LABEL[f]} ({map[f]})
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.slice(0, 8).map((r, i) => (
                      <tr
                        key={r.id}
                        className={cn(
                          "border-t",
                          r.kind === "kelompok" && "font-semibold",
                        )}
                      >
                        <td className="tabular px-2 py-1 text-muted-foreground">
                          {Number(headerRow || 0) + 5 + i}
                        </td>
                        <td className="px-2 py-1">{r.code}</td>
                        <td className="px-2 py-1">{r.description}</td>
                        <td className="px-2 py-1">{r.unit}</td>
                        <td className="tabular px-2 py-1 text-right">
                          {displayNumber(r.volume, "volume")}
                        </td>
                        <td className="tabular px-2 py-1 text-right">
                          {displayNumber(r.unitPrice, "unitPrice")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : null}

        {step === "validasi" ? (
          fileErrors.length > 0 ? (
            <div
              role="alert"
              className="rounded-md border border-danger/40 bg-danger-soft p-3 text-sm"
            >
              <p className="font-semibold text-danger">
                Import dibatalkan seluruhnya: {fileErrors.length} kesalahan
              </p>
              <table className="mt-2 w-full text-[13px]">
                <thead className="text-left text-muted-foreground">
                  <tr>
                    <th className="py-1 pr-2 font-medium">Sel</th>
                    <th className="py-1 pr-2 font-medium">Masalah</th>
                    <th className="py-1 font-medium">Petunjuk</th>
                  </tr>
                </thead>
                <tbody>
                  {fileErrors.map((e) => (
                    <tr key={e.cell} className="border-t border-danger/20">
                      <td className="py-1 pr-2 font-medium">{e.cell}</td>
                      <td className="py-1 pr-2">{e.problem}</td>
                      <td className="py-1">{e.hint}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-[13px]">
                Perbaiki berkas lalu unggah ulang. Data draf tidak berubah.
              </p>
            </div>
          ) : (
            <div
              role="status"
              className="flex flex-col gap-2 rounded-md border bg-surface-subtle p-3 text-sm"
            >
              <p className="flex items-center gap-1.5 font-semibold text-success">
                <FileSpreadsheet aria-hidden className="size-4" /> Siap diimpor
                tanpa kesalahan
              </p>
              <ul className="tabular grid gap-1 sm:grid-cols-2">
                <li>
                  {totals.itemCount} pekerjaan dalam {totals.groupCount}{" "}
                  kelompok
                </li>
                <li>Nilai pekerjaan Rp{formatMoney(totals.work)}</li>
                <li>Kode terakhir {paths.get(rows.at(-1)!.id)}</li>
                <li>
                  Sheet {sheet}, header baris {headerRow}
                </li>
              </ul>
              <p className="text-[13px] text-muted-foreground">
                Mengganti {currentRows} baris draf saat ini. Mengunggah ulang
                berkas yang sama tidak menggandakan item. Perubahan belum
                tersimpan sampai Anda memilih Simpan.
              </p>
            </div>
          )
        ) : null}

        <DialogFooter>
          {step !== "pilih" ? (
            <Button
              variant="outline"
              size="lg"
              onClick={() =>
                setStep(step === "validasi" ? "pemetaan" : "pilih")
              }
            >
              Kembali
            </Button>
          ) : null}
          {step === "pilih" ? (
            <Button
              size="lg"
              disabled={!file}
              onClick={() => setStep("pemetaan")}
            >
              Lanjut
            </Button>
          ) : step === "pemetaan" ? (
            <Button
              size="lg"
              disabled={Boolean(mappingError)}
              onClick={() => setStep("validasi")}
            >
              Validasi
            </Button>
          ) : (
            <Button
              size="lg"
              disabled={fileErrors.length > 0}
              onClick={() => {
                onImport(rows);
                onOpenChange(false);
                reset();
              }}
            >
              Import ke draf
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
