"use client";

import { FileText, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form-field";
import { cn } from "@/lib/utils";
import { newUuid } from "@/lib/uuid";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_MB } from "@/shared/file-type";
import {
  type ChangeResult,
  removeChangeFile,
  uploadChangeFile,
} from "../change-actions";
import type { ChangeFile } from "../changes";
import type { ChangeKind } from "../types";

const OFFLINE = "Berkas belum terkirim. Periksa koneksi, lalu coba lagi.";

/** CC-02: berkas pendukung dan pengesahan satu dokumen perubahan. */
export function ChangeFiles({
  projectId,
  changeId,
  kind: changeKind,
  files,
  editable,
}: {
  projectId: string;
  changeId: string;
  kind: ChangeKind;
  files: readonly ChangeFile[];
  editable: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (task: () => Promise<ChangeResult>) => {
    setBusy(true);
    setError(null);
    try {
      const res = await task();
      if (res.status === "error") setError(res.message);
    } catch {
      setError(OFFLINE);
    } finally {
      setBusy(false);
    }
  };
  const group = (kind: ChangeFile["kind"], title: string, hint: string) => (
    <FileGroup
      title={title}
      hint={hint}
      files={files.filter((f) => f.kind === kind)}
      editable={editable}
      busy={busy}
      onAdd={(file) =>
        void run(async () => {
          if (file.size > MAX_UPLOAD_BYTES)
            return {
              status: "error",
              message: `Berkas lebih dari ${MAX_UPLOAD_MB} MB.`,
            };
          const data = new FormData();
          data.set("projectId", projectId);
          data.set("changeId", changeId);
          data.set("fileId", newUuid());
          data.set("kind", kind);
          data.set("file", file);
          return uploadChangeFile(data);
        })
      }
      onRemove={(fileId) =>
        void run(() => removeChangeFile({ changeId, fileId }))
      }
    />
  );
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        {group(
          "pendukung",
          "Berkas pendukung",
          changeKind === "cco"
            ? "Wajib minimal satu sebelum dicatat sebagai usulan."
            : "Gambar, berita acara atau perhitungan.",
        )}
        {changeKind === "cco"
          ? null
          : group(
              "pengesahan",
              "Dokumen pengesahan",
              "Wajib sebelum pengesahan dicatat.",
            )}
      </div>
      <FormMessage status="error">{error}</FormMessage>
    </div>
  );
}

function FileGroup({
  title,
  hint,
  files,
  editable,
  busy,
  onAdd,
  onRemove,
}: {
  title: string;
  hint: string;
  files: ChangeFile[];
  editable: boolean;
  busy: boolean;
  onAdd: (file: File) => void;
  onRemove: (id: string) => void;
}) {
  const id = useId();
  return (
    <section aria-label={title} className="flex flex-col gap-1">
      <h3 className="text-[13px] font-medium">{title}</h3>
      {files.length ? (
        <ul className="text-sm">
          {files.map((f) => (
            <li key={f.id} className="flex min-h-11 items-center gap-2">
              <FileText aria-hidden className="size-4 shrink-0" />
              {f.url ? (
                <a
                  href={f.url}
                  target="_blank"
                  rel="noreferrer"
                  className="min-w-0 break-words font-medium text-primary underline-offset-4 hover:underline"
                >
                  {f.name}
                </a>
              ) : (
                f.name
              )}
              {editable ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-11"
                  disabled={busy}
                  aria-label={`Hapus ${f.name}`}
                  onClick={() => onRemove(f.id)}
                >
                  <Trash2 aria-hidden />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[13px] text-muted-foreground">Belum ada berkas.</p>
      )}
      {editable ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <input
            id={id}
            type="file"
            accept="application/pdf,image/jpeg,image/png"
            aria-describedby={`${id}-hint`}
            disabled={busy}
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              e.currentTarget.value = "";
              if (file) onAdd(file);
            }}
            className="peer sr-only"
          />
          <label
            htmlFor={id}
            className={cn(
              buttonVariants({ variant: "outline" }),
              "h-11 cursor-pointer peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring peer-disabled:opacity-50",
            )}
          >
            {busy ? "Memproses…" : "Lampirkan"}
            <span className="sr-only"> {title.toLowerCase()}</span>
          </label>
          <p id={`${id}-hint`} className="text-[12px] text-muted-foreground">
            {hint} PDF, JPEG atau PNG, maksimal {MAX_UPLOAD_MB} MB.
          </p>
        </div>
      ) : null}
    </section>
  );
}
