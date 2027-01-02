"use client";

import { FileSpreadsheet, Upload } from "lucide-react";
import { useId, useState } from "react";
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
import type { ChangeImport } from "@/features/rab/import/change-format";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_MB } from "@/shared/file-type";
import { previewChangeImport } from "../change-actions";

/**
 * CC-03: impor tabel perubahan. Pemeriksaan tidak menulis data; hasilnya masuk
 * ke draf di layar dan baru tersimpan lewat Simpan draf.
 */
export function ChangeImportButton({
  changeId,
  hasContent,
  onApply,
}: {
  changeId: string;
  /** Draf sudah berisi perubahan pekerjaan yang akan diganti. */
  hasContent: boolean;
  onApply: (result: ChangeImport) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<ChangeImport | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const close = () => {
    setOpen(false);
    setFile(null);
    setResult(null);
    setMessage(null);
  };
  const check = async () => {
    if (!file) return;
    if (file.size > MAX_UPLOAD_BYTES) {
      setMessage(`Berkas lebih dari ${MAX_UPLOAD_MB} MB.`);
      return;
    }
    setBusy(true);
    setMessage(null);
    const data = new FormData();
    data.set("changeId", changeId);
    data.set("file", file);
    try {
      const res = await previewChangeImport(data);
      if (res.status === "ok") setResult(res.result);
      else setMessage(res.message);
    } catch {
      setMessage("Belum tersambung ke server. Coba lagi.");
    } finally {
      setBusy(false);
    }
  };
  const changed = result ? Object.keys(result.edits).length : 0;
  const count = changed + (result?.added.length ?? 0);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <FileSpreadsheet aria-hidden /> Impor Excel
      </Button>
      <Dialog open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
          <DialogTitle>Impor perubahan dari Excel</DialogTitle>
          <DialogDescription>
            Kolom: NO, URAIAN PEKERJAAN, SAT, VOLUME, TAMBAH, KURANG, AKHIR,
            HARGA SATUAN dan HARGA SATUAN BARU. Volume lama harus sama dengan
            kontrak dasar.
          </DialogDescription>
          <label
            htmlFor={id}
            className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed bg-surface-subtle p-4 text-center hover:bg-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring"
          >
            <Upload aria-hidden className="size-6 text-muted-foreground" />
            <span className="text-sm font-medium">
              {file ? file.name : "Pilih berkas Excel (.xlsx)"}
            </span>
            <input
              id={id}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              onChange={(e) => {
                setFile(e.currentTarget.files?.[0] ?? null);
                setResult(null);
                setMessage(null);
              }}
            />
          </label>
          <FormMessage status="error">{message}</FormMessage>
          {result ? (
            <section
              aria-label="Hasil pemeriksaan impor"
              className="flex flex-col gap-2 text-sm"
            >
              <p
                role={result.errorCount ? "alert" : "status"}
                className={
                  result.errorCount
                    ? "font-semibold text-danger"
                    : "font-semibold"
                }
              >
                {result.errorCount
                  ? `Impor dibatalkan seluruhnya: ${result.errorCount} kesalahan. Draf tidak berubah.`
                  : `${changed} pekerjaan berubah dan ${result.added.length} pekerjaan baru dari sheet ${result.sheet}.`}
              </p>
              {result.issues.length ? (
                <IssueTable issues={result.issues} label="Temuan impor" />
              ) : null}
              {!result.errorCount && count && hasContent ? (
                <p className="text-[13px]">
                  Perubahan pekerjaan yang sudah ada di draf ini akan diganti.
                </p>
              ) : null}
            </section>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={close}>
              Batal
            </Button>
            {result && !result.errorCount && count ? (
              <Button
                onClick={() => {
                  onApply(result);
                  close();
                }}
              >
                Terapkan ke draf
              </Button>
            ) : (
              <Button
                disabled={!file || busy || result !== null}
                onClick={() => void check()}
              >
                {busy ? "Memeriksa…" : "Periksa berkas"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
