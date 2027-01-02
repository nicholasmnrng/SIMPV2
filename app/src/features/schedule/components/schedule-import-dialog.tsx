"use client";

import { FileSpreadsheet, TriangleAlert, Upload } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { FormMessage } from "@/components/ui/form-field";
import { IssueTable } from "@/features/rab/components/excel-import-dialog";
import { cn } from "@/lib/utils";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_MB } from "@/shared/file-type";
import { commitScheduleImport, previewScheduleImport } from "../actions";
import { formatPeriodShort } from "../calendar";
import { formatPct, PROP_DP } from "../engine";
import type { ScheduleImportAnalysis } from "../ts-import";

const ONE = 10 ** PROP_DP;

type Step = "pilih" | "pratinjau";

const excelFmt = new Intl.NumberFormat("id-ID", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});

function signed(v: number): string {
  const r = Math.round(v * 1e4) / 1e4;
  if (r === 0) return "0";
  return `${r > 0 ? "+" : "−"}${excelFmt.format(Math.abs(r))}`;
}

/**
 * PR-03: impor sheet TS Excel kantor ke jadwal draf. Pratinjau memetakan
 * kolom minggu ke rentang tanggal kontrak, memeriksa target setiap pekerjaan
 * dan membandingkan rencana mingguan/kumulatif dengan angka Excel. Tidak ada
 * yang ditulis sebelum Simpan impor; Batal kapan saja aman.
 */
export function ScheduleImportDialog({
  open,
  onOpenChange,
  projectId,
  planRevision,
  onImported,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  planRevision: number;
  onImported: (message: string) => void;
}) {
  const [step, setStep] = useState<Step>("pilih");
  const [file, setFile] = useState<File | null>(null);
  const [analysis, setAnalysis] = useState<ScheduleImportAnalysis | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<"periksa" | "simpan" | null>(null);
  const [operationId, setOperationId] = useState(() => crypto.randomUUID());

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
      const res = await previewScheduleImport(formData(file, sheet));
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
    if (!file || !analysis?.sheet) return;
    setBusy("simpan");
    setMessage(null);
    const fd = formData(file, analysis.sheet);
    fd.set("expectedRevision", String(planRevision));
    fd.set("operationId", operationId);
    fd.set("sha256", analysis.sha256);
    try {
      const res = await commitScheduleImport(fd);
      if (res.status === "ok") {
        onImported(res.message);
        close();
        return;
      }
      setMessage(res.message);
    } catch {
      setMessage(
        "Belum tersambung ke server. Jadwal tidak berubah. Coba lagi.",
      );
    }
    setBusy(null);
  };

  const errors = analysis?.issues.filter((i) => i.level === "error") ?? [];
  const warnings = analysis?.issues.filter((i) => i.level === "warning") ?? [];
  const failed = !analysis || analysis.errorCount > 0;
  const first = analysis?.mapping[0];
  const last = analysis?.mapping.at(-1);

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => (o ? onOpenChange(true) : close())}
    >
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-4xl">
        <DialogTitle>Import jadwal dari sheet TS</DialogTitle>
        <DialogDescription>
          Sheet TS Excel kantor (NO, URAIAN PEKERJAAN, bobot dan kolom Mg 1, Mg
          2, …). Pekerjaan dicocokkan dengan RAB tersimpan berdasarkan kode.
          Jadwal tersimpan baru diganti setelah Anda memilih Simpan impor.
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
        <p className="text-[13px] text-muted-foreground">
          Impor mengganti seluruh jadwal draf, termasuk isian yang belum
          disimpan.
        </p>

        {step === "pilih" ? (
          <label
            htmlFor="ts-excel"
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
              id="ts-excel"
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
            aria-label="Pratinjau impor jadwal"
            role="region"
          >
            <div className="flex flex-wrap items-end gap-3 text-sm">
              <p className="min-w-0 flex-1">
                <span className="font-medium">{analysis.fileName}</span>
                {analysis.sheet ? (
                  <span className="text-muted-foreground">
                    {" "}
                    • sheet {analysis.sheet} • {analysis.tsWeeks ?? 0} kolom
                    minggu • kalender kontrak {analysis.calendarWeeks} minggu
                  </span>
                ) : null}
              </p>
              {analysis.scheduleSheets.length > 1 ? (
                <div>
                  <label
                    htmlFor="ts-sheet"
                    className="mb-1 block text-[13px] font-medium"
                  >
                    Sheet TS
                  </label>
                  <select
                    id="ts-sheet"
                    value={analysis.sheet ?? ""}
                    disabled={busy != null}
                    onChange={(e) => void check(e.currentTarget.value)}
                    className="h-10 rounded-md border border-input bg-card px-2 text-base md:text-sm"
                  >
                    {analysis.scheduleSheets.map((s) => (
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
                <IssueTable issues={errors} label="Kesalahan impor jadwal" />
                {analysis.errorCount > errors.length ? (
                  <p className="text-[13px]">
                    Ditampilkan {errors.length} dari {analysis.errorCount}{" "}
                    kesalahan.
                  </p>
                ) : null}
                <p className="text-[13px]">
                  Perbaiki berkas lalu periksa ulang. Tidak ada data yang
                  disimpan dan jadwal tersimpan tidak berubah.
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
                    {analysis.items} pekerjaan dijadwalkan tepat 100% progres
                    item
                  </li>
                  {first && last ? (
                    <li>
                      Mg 1 (kolom {first.column}) ={" "}
                      {formatPeriodShort(first.start, first.end)} • Mg{" "}
                      {last.week} (kolom {last.column}) ={" "}
                      {formatPeriodShort(last.start, last.end)}
                    </li>
                  ) : null}
                  <li>
                    {analysis.ready
                      ? "Setelah disimpan, jadwal siap diaktivasi."
                      : "Setelah disimpan, jadwal belum siap diaktivasi."}
                  </li>
                  <li>
                    {analysis.maxDifference == null
                      ? "Excel tidak memuat baris RENCANA/KUMULATIF untuk dibandingkan."
                      : `Selisih terbesar dengan Excel ${excelFmt.format(analysis.maxDifference)} poin.`}
                  </li>
                </ul>
              </div>
            )}

            {warnings.length ? (
              <div className="flex flex-col gap-1">
                <p className="text-sm font-semibold text-warning">
                  {analysis.warningCount} peringatan (tidak menghalangi impor)
                </p>
                <IssueTable issues={warnings} label="Peringatan impor jadwal" />
              </div>
            ) : null}

            {analysis.comparison ? (
              <div className="max-h-72 overflow-auto rounded-md border bg-card">
                <table
                  className="tabular w-full text-[13px]"
                  aria-label="Pembanding rencana dengan Excel"
                >
                  <thead className="sticky top-0 bg-muted text-right text-muted-foreground">
                    <tr>
                      <th className="px-2 py-1 text-left font-medium">
                        Minggu
                      </th>
                      <th className="px-2 py-1 text-left font-medium">
                        Tanggal
                      </th>
                      <th className="px-2 py-1 font-medium">Rencana SIMP</th>
                      <th className="px-2 py-1 font-medium">Excel</th>
                      <th className="px-2 py-1 font-medium">Selisih</th>
                      <th className="px-2 py-1 font-medium">Kumulatif SIMP</th>
                      <th className="px-2 py-1 font-medium">Excel</th>
                      <th className="px-2 py-1 font-medium">Selisih</th>
                    </tr>
                  </thead>
                  <tbody>
                    {analysis.comparison.map((c, i) => {
                      const m = analysis.mapping[i];
                      const plan = BigInt(c.plan);
                      const cum = BigInt(c.cumulative);
                      return (
                        <tr key={c.week} className="border-t text-right">
                          <td className="px-2 py-1 text-left">Mg {c.week}</td>
                          <td className="px-2 py-1 text-left whitespace-nowrap">
                            {m ? formatPeriodShort(m.start, m.end) : "—"}
                          </td>
                          <td className="px-2 py-1">{formatPct(plan)}</td>
                          <td className="px-2 py-1">
                            {c.excelPlan == null
                              ? "—"
                              : excelFmt.format(c.excelPlan)}
                          </td>
                          <td className="px-2 py-1">
                            {c.excelPlan == null
                              ? "—"
                              : signed(Number(plan) / ONE - c.excelPlan)}
                          </td>
                          <td className="px-2 py-1">{formatPct(cum)}</td>
                          <td className="px-2 py-1">
                            {c.excelCumulative == null
                              ? "—"
                              : excelFmt.format(c.excelCumulative)}
                          </td>
                          <td className="px-2 py-1">
                            {c.excelCumulative == null
                              ? "—"
                              : signed(Number(cum) / ONE - c.excelCumulative)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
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
