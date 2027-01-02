"use client";

import { FileSpreadsheet, TriangleAlert, Upload } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { FormMessage } from "@/components/ui/form-field";
import { cn } from "@/lib/utils";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_MB } from "@/shared/file-type";
import { commitRabImport, previewRabImport } from "../actions";
import { codePaths, computeRab, itemValue } from "../calc";
import { VALUE_DP } from "../decimal";
import { excelTotalDifference } from "../import/cells";
import type { ImportAnalysis, ImportIssue } from "../import/types";
import type { RabContract } from "../types";
import {
  displayNumber,
  FIELD_LABEL,
  formatMoney,
  formatSigned,
} from "./rab-grid";

const PREVIEW_ROWS = 200;

type Step = "pilih" | "pratinjau";

export function IssueTable({
  issues,
  label,
}: {
  issues: ImportIssue[];
  label: string;
}) {
  return (
    <div className="max-h-64 overflow-auto rounded-md border bg-card">
      <table className="w-full text-[13px]" aria-label={label}>
        <thead className="sticky top-0 bg-muted text-left text-muted-foreground">
          <tr>
            <th className="px-2 py-1 font-medium">Sel</th>
            <th className="px-2 py-1 font-medium">Nilai</th>
            <th className="px-2 py-1 font-medium">Masalah</th>
            <th className="px-2 py-1 font-medium">Petunjuk koreksi</th>
          </tr>
        </thead>
        <tbody>
          {issues.map((i, n) => (
            <tr
              key={`${i.sheet}!${i.cell ?? n}`}
              className="border-t align-top"
            >
              <td className="px-2 py-1 font-medium whitespace-nowrap">
                {i.cell ? `${i.sheet}!${i.cell}` : `Sheet ${i.sheet}`}
              </td>
              <td className="tabular px-2 py-1 break-all">{i.value ?? "—"}</td>
              <td className="px-2 py-1">{i.problem}</td>
              <td className="px-2 py-1 text-muted-foreground">{i.hint}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * IM-01/IM-02: impor Excel kantor ke RAB draf di database. Pratinjau tidak
 * menulis apa pun; Batal kapan saja aman. Simpan membaca ulang berkas yang
 * sama di server dan mengganti RAB dalam satu transaksi.
 */
export function ExcelImportDialog({
  open,
  onOpenChange,
  projectId,
  rabRevision,
  contract,
  currentRows,
  dirty,
  onImported,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  rabRevision: number;
  contract: RabContract;
  currentRows: number;
  dirty: boolean;
  onImported: (message: string) => void;
}) {
  const [step, setStep] = useState<Step>("pilih");
  const [file, setFile] = useState<File | null>(null);
  const [analysis, setAnalysis] = useState<ImportAnalysis | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<"periksa" | "simpan" | null>(null);
  // Satu ID operasi per sesi dialog: kirim ulang tidak menggandakan impor.
  const [operationId, setOperationId] = useState(() => crypto.randomUUID());

  const rows = useMemo(() => analysis?.rab?.rows ?? [], [analysis]);
  const totals = useMemo(() => computeRab(rows, contract), [rows, contract]);
  const paths = useMemo(() => codePaths(rows), [rows]);
  const errors = analysis?.issues.filter((i) => i.level === "error") ?? [];
  const warnings = analysis?.issues.filter((i) => i.level === "warning") ?? [];
  const failed = (analysis?.errorCount ?? 0) > 0 || !analysis?.rab;
  const difference = analysis?.rab
    ? excelTotalDifference(totals.work, analysis.rab.excelTotal, VALUE_DP)
    : null;

  const reset = () => {
    setStep("pilih");
    setFile(null);
    setAnalysis(null);
    setMessage(null);
    setBusy(null);
    setOperationId(crypto.randomUUID());
  };
  const close = () => {
    onOpenChange(false);
    reset();
  };

  const formData = (f: File, sheet: string | null) => {
    const fd = new FormData();
    fd.set("file", f);
    fd.set("projectId", projectId);
    if (sheet) fd.set("sheet", sheet);
    return fd;
  };

  const check = async (sheet: string | null = null) => {
    if (!file) return;
    if (file.size > MAX_UPLOAD_BYTES) {
      setMessage(
        `Berkas lebih dari ${MAX_UPLOAD_MB} MB. Hapus gambar atau sheet yang tidak diperlukan lalu coba lagi.`,
      );
      return;
    }
    setBusy("periksa");
    setMessage(null);
    try {
      const res = await previewRabImport(formData(file, sheet));
      if (res.status === "ok") {
        setAnalysis(res.analysis);
        setStep("pratinjau");
      } else setMessage(res.message);
    } catch {
      setMessage("Belum tersambung ke server. Coba lagi.");
    } finally {
      setBusy(null);
    }
  };

  const commit = async () => {
    if (!file || !analysis?.rab) return;
    setBusy("simpan");
    setMessage(null);
    const fd = formData(file, analysis.rab.sheet);
    fd.set("expectedRevision", String(rabRevision));
    fd.set("operationId", operationId);
    fd.set("sha256", analysis.sha256);
    try {
      const res = await commitRabImport(fd);
      if (res.status === "ok") {
        onImported(res.message);
        close();
        return;
      }
      setMessage(res.message);
    } catch {
      setMessage(
        "Belum tersambung ke server. Data RAB tidak berubah. Coba lagi.",
      );
    }
    setBusy(null);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => (o ? onOpenChange(true) : close())}
    >
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-4xl">
        <DialogTitle>Import RAB dari Excel</DialogTitle>
        <DialogDescription>
          Format Excel kantor: sheet RAB (NO, URAIAN PEKERJAAN, SAT, VOLUME,
          HARGA SATUAN) dan sheet TS bila ada. RAB tersimpan baru diganti
          setelah Anda memilih Simpan impor.
        </DialogDescription>

        <ol
          className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]"
          aria-label="Langkah import"
        >
          {(["pilih", "pratinjau"] as const).map((s, i) => (
            <li
              key={s}
              aria-current={s === step ? "step" : undefined}
              className={cn(
                s === step
                  ? "font-semibold text-foreground"
                  : "text-muted-foreground",
              )}
            >
              {i + 1}. {s === "pilih" ? "Pilih berkas" : "Periksa dan simpan"}
            </li>
          ))}
        </ol>

        <FormMessage status="error">{message}</FormMessage>

        {step === "pilih" ? (
          <label
            htmlFor="rab-excel"
            className="flex min-h-32 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed bg-surface-subtle p-4 text-center hover:bg-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring"
          >
            <Upload aria-hidden className="size-6 text-muted-foreground" />
            <span className="text-sm font-medium">
              {file ? file.name : "Pilih berkas Excel (.xlsx)"}
            </span>
            <span className="text-[13px] text-muted-foreground">
              {file
                ? `${Math.max(1, Math.round(file.size / 1024))} KB`
                : `Maksimal ${MAX_UPLOAD_MB} MB`}
            </span>
            <input
              id="rab-excel"
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              onChange={(e) => {
                setFile(e.currentTarget.files?.[0] ?? null);
                setMessage(null);
              }}
            />
          </label>
        ) : null}

        {step === "pratinjau" && analysis ? (
          <div
            className="flex flex-col gap-3"
            aria-label="Pratinjau impor"
            role="region"
          >
            <div className="flex flex-wrap items-end gap-3 text-sm">
              <p className="min-w-0 flex-1">
                <span className="font-medium">{analysis.fileName}</span>
                {analysis.rab ? (
                  <span className="text-muted-foreground">
                    {" "}
                    • header baris {analysis.rab.headerRow} • kolom{" "}
                    {(
                      Object.keys(
                        analysis.rab.columns,
                      ) as (keyof typeof analysis.rab.columns)[]
                    )
                      .map(
                        (f) => `${FIELD_LABEL[f]} ${analysis.rab?.columns[f]}`,
                      )
                      .join(", ")}
                  </span>
                ) : null}
              </p>
              {analysis.rabSheets.length > 1 ? (
                <div>
                  <label
                    htmlFor="imp-sheet-db"
                    className="mb-1 block text-[13px] font-medium"
                  >
                    Sheet RAB
                  </label>
                  <select
                    id="imp-sheet-db"
                    value={analysis.rab?.sheet ?? ""}
                    disabled={busy != null}
                    onChange={(e) => void check(e.currentTarget.value)}
                    className="h-10 rounded-md border border-input bg-card px-2 text-base md:text-sm"
                  >
                    {analysis.rabSheets.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
            </div>

            {failed ? (
              <div
                role="alert"
                className="flex flex-col gap-2 rounded-md border border-danger/40 bg-danger-soft p-3 text-sm"
              >
                <p className="flex items-center gap-1.5 font-semibold text-danger">
                  <TriangleAlert aria-hidden className="size-4" />
                  Impor dibatalkan seluruhnya: {analysis.errorCount} kesalahan
                </p>
                <IssueTable issues={errors} label="Kesalahan impor" />
                {analysis.errorCount > errors.length ? (
                  <p className="text-[13px]">
                    Ditampilkan {errors.length} dari {analysis.errorCount}{" "}
                    kesalahan.
                  </p>
                ) : null}
                <p className="text-[13px]">
                  Perbaiki berkas lalu periksa ulang. Tidak ada data yang
                  disimpan dan RAB tersimpan tidak berubah.
                </p>
              </div>
            ) : (
              <div
                role="status"
                className="flex flex-col gap-1 rounded-md border bg-surface-subtle p-3 text-sm"
              >
                <p className="flex items-center gap-1.5 font-semibold text-success">
                  <FileSpreadsheet aria-hidden className="size-4" /> Siap
                  diimpor tanpa kesalahan
                </p>
                <ul className="tabular grid gap-x-4 gap-y-0.5 sm:grid-cols-2">
                  <li>
                    {totals.itemCount} pekerjaan dalam {totals.groupCount}{" "}
                    kelompok (sheet {analysis.rab?.sheet})
                  </li>
                  <li>
                    Nilai pekerjaan hasil hitung Rp{formatMoney(totals.work)}
                  </li>
                  {analysis.rab?.excelTotal != null ? (
                    <li>
                      JUMLAH Excel ({analysis.rab.excelTotalCell}): selisih Rp
                      {formatSigned(difference)}
                      {difference != null && difference !== 0n
                        ? " (pembulatan Excel, informasi saja)"
                        : ""}
                    </li>
                  ) : null}
                  <li>
                    {analysis.schedule
                      ? `Sheet ${analysis.schedule.sheet}: ${analysis.schedule.items} target pekerjaan lengkap 100% (${analysis.schedule.weeks} minggu). Jadwal disimpan pada tahap Time Schedule.`
                      : "Tidak ada sheet TS. Jadwal diisi di Time Schedule."}
                  </li>
                </ul>
                <p className="text-[13px] text-muted-foreground">
                  Mengganti {currentRows} baris RAB tersimpan. Mengunggah ulang
                  berkas yang sama tidak menggandakan pekerjaan.
                  {dirty
                    ? " Perubahan di tabel yang belum disimpan akan dibuang."
                    : ""}
                </p>
              </div>
            )}

            {warnings.length ? (
              <section
                aria-label="Peringatan impor"
                className="flex flex-col gap-1"
              >
                <p className="text-sm font-medium text-warning">
                  {analysis.warningCount} peringatan (tidak menghalangi impor)
                </p>
                <IssueTable issues={warnings} label="Peringatan impor" />
              </section>
            ) : null}

            {rows.length ? (
              <div className="max-h-72 overflow-auto rounded-md border">
                <table
                  className="w-full text-[13px]"
                  aria-label="Pratinjau baris RAB"
                >
                  <thead className="sticky top-0 bg-muted text-left text-muted-foreground">
                    <tr>
                      <th className="px-2 py-1 font-medium">Baris</th>
                      <th className="px-2 py-1 font-medium">Kode</th>
                      <th className="px-2 py-1 font-medium">Uraian</th>
                      <th className="px-2 py-1 font-medium">Sat</th>
                      <th className="px-2 py-1 text-right font-medium">
                        Volume
                      </th>
                      <th className="px-2 py-1 text-right font-medium">
                        Harga satuan
                      </th>
                      <th className="px-2 py-1 text-right font-medium">
                        Nilai
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.slice(0, PREVIEW_ROWS).map((r, i) => (
                      <tr
                        key={r.id}
                        className={cn(
                          "border-t",
                          r.kind === "kelompok" &&
                            "bg-surface-subtle font-semibold",
                        )}
                      >
                        <td className="tabular px-2 py-1 text-muted-foreground">
                          {analysis.rab?.excelRows[i]}
                        </td>
                        <td className="tabular px-2 py-1 whitespace-nowrap">
                          {paths.get(r.id)}
                        </td>
                        <td className="px-2 py-1">{r.description}</td>
                        <td className="px-2 py-1">{r.unit}</td>
                        <td className="tabular px-2 py-1 text-right">
                          {r.kind === "item"
                            ? displayNumber(r.volume, "volume")
                            : ""}
                        </td>
                        <td className="tabular px-2 py-1 text-right">
                          {r.kind === "item"
                            ? displayNumber(r.unitPrice, "unitPrice")
                            : ""}
                        </td>
                        <td className="tabular px-2 py-1 text-right">
                          {formatMoney(
                            r.kind === "item"
                              ? itemValue(r)
                              : totals.value.get(r.id),
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {rows.length > PREVIEW_ROWS ? (
                  <p className="border-t px-2 py-1 text-[13px] text-muted-foreground">
                    {rows.length - PREVIEW_ROWS} baris lainnya tidak
                    ditampilkan.
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}

        <DialogFooter>
          <Button
            variant="outline"
            size="lg"
            onClick={close}
            disabled={busy === "simpan"}
          >
            Batal
          </Button>
          {step === "pratinjau" ? (
            <Button
              variant="outline"
              size="lg"
              disabled={busy != null}
              onClick={() => {
                setStep("pilih");
                setAnalysis(null);
                setMessage(null);
              }}
            >
              Pilih berkas lain
            </Button>
          ) : null}
          {step === "pilih" ? (
            <Button
              size="lg"
              disabled={!file || busy != null}
              onClick={() => void check()}
            >
              {busy === "periksa" ? "Memeriksa…" : "Periksa berkas"}
            </Button>
          ) : (
            <Button
              size="lg"
              disabled={failed || busy != null}
              onClick={() => void commit()}
            >
              {busy === "simpan" ? "Menyimpan…" : "Simpan impor"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
