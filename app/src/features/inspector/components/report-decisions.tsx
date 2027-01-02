"use client";

import { useActionState, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FormMessage, textareaClass } from "@/components/ui/form-field";
import {
  addDailyNote,
  decideDailyReport,
  type ReportDecision,
} from "@/features/reports/daily-actions";
import { notificationsChanged } from "@/features/notifications/signal";
import { actionFailure } from "@/shared/action-error";
import type { FormState } from "@/shared/form-state";
import { useUnsavedGuard } from "@/shared/unsaved";
import { newUuid } from "../photo-utils";

const OFFLINE = "Belum terkirim. Periksa koneksi, lalu coba lagi.";

/** Kirim keputusan; percobaan ulang setelah koneksi putus memakai ID operasi sama. */
function useDecision() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const operation = useRef<string | null>(null);
  const decide = async (decision: ReportDecision): Promise<boolean> => {
    setPending(true);
    setError(null);
    operation.current ??= newUuid();
    try {
      const res = await decideDailyReport(decision, operation.current);
      operation.current = null;
      if (res.status === "error") setError(res.message);
      else notificationsChanged();
      return res.status === "ok";
    } catch (e) {
      setError(actionFailure(e, OFFLINE));
      return false;
    } finally {
      setPending(false);
    }
  };
  return { pending, error, decide };
}

interface ReasonDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  label: string;
  confirm: string;
  toDecision: (reason: string) => ReportDecision;
}

function ReasonDialog({
  open,
  onClose,
  title,
  description,
  label,
  confirm,
  toDecision,
}: ReasonDialogProps) {
  const [reason, setReason] = useState("");
  const [missing, setMissing] = useState(false);
  const { pending, error, decide } = useDecision();
  useUnsavedGuard(open && reason.trim() !== "");
  const submit = async () => {
    if (reason.trim().length < 3) {
      setMissing(true);
      return;
    }
    if (await decide(toDecision(reason))) {
      setReason("");
      onClose();
    }
  };
  return (
    <Dialog open={open} onOpenChange={(v) => !v && !pending && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
        <FormMessage status="error">{error}</FormMessage>
        <Field
          id="alasan-keputusan"
          label={label}
          error={missing ? `${label} wajib diisi.` : undefined}
        >
          {(a) => (
            <textarea
              {...a}
              rows={3}
              maxLength={500}
              value={reason}
              onChange={(e) => {
                setReason(e.currentTarget.value);
                setMissing(false);
              }}
              className={textareaClass}
            />
          )}
        </Field>
        <DialogFooter>
          <Button
            variant="outline"
            size="lg"
            className="h-11"
            disabled={pending}
            onClick={onClose}
          >
            Batal
          </Button>
          <Button
            size="lg"
            className="h-11"
            disabled={pending}
            onClick={() => void submit()}
          >
            {pending ? "Menyimpan…" : confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Setujui atau Minta Revisi oleh Team Leader; tidak menunggu Engineer. */
export function ReviewActions({
  revisionId,
  number,
  own,
}: {
  revisionId: string;
  number: string;
  /** K1: pengesah ikut mengisi atau mengirim laporan ini. */
  own: boolean;
}) {
  const [dialog, setDialog] = useState<"revisi" | "sendiri" | null>(null);
  const { pending, error, decide } = useDecision();
  const close = () => setDialog(null);
  return (
    <div
      role="region"
      aria-label="Keputusan laporan"
      data-sticky-bottom=""
      className="sticky bottom-0 z-20 -mx-3 mt-4 border-t bg-card/95 px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur sm:-mx-4 sm:px-4 lg:mx-0 lg:rounded-lg lg:border"
    >
      <FormMessage status="error">{error}</FormMessage>
      {own ? (
        <p className="mb-2 text-[13px] text-muted-foreground">
          Anda ikut mengisi atau mengirim laporan ini, sehingga persetujuannya
          perlu alasan.
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button
          variant="outline"
          size="lg"
          className="h-11 flex-1 sm:flex-none"
          disabled={pending}
          onClick={() => setDialog("revisi")}
        >
          Minta revisi
        </Button>
        <Button
          size="lg"
          className="h-11 flex-1 sm:flex-none"
          disabled={pending}
          onClick={() =>
            own
              ? setDialog("sendiri")
              : void decide({ kind: "approve", revisionId, reason: "" })
          }
        >
          {pending ? "Menyimpan…" : "Setujui"}
        </Button>
      </div>
      <ReasonDialog
        open={dialog === "revisi"}
        onClose={close}
        title={`Minta revisi ${number}`}
        description="Tulis bagian yang perlu diperbaiki. PIC melihat alasan ini."
        label="Alasan revisi"
        confirm="Kirim permintaan"
        toDecision={(reason) => ({
          kind: "request-revision",
          revisionId,
          reason,
        })}
      />
      <ReasonDialog
        open={dialog === "sendiri"}
        onClose={close}
        title={`Setujui ${number}`}
        description="Pelaksana dan pengesah laporan ini orang yang sama. Alasannya tercatat di laporan."
        label="Alasan mengesahkan sendiri"
        confirm="Setujui"
        toDecision={(reason) => ({ kind: "approve", revisionId, reason })}
      />
    </div>
  );
}

/** LH-11: koreksi laporan yang sudah disetujui. */
export function OpenRevisionButton({
  reportId,
  number,
}: {
  reportId: string;
  number: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-4 flex justify-end">
      <Button
        variant="outline"
        size="lg"
        className="h-11"
        onClick={() => setOpen(true)}
      >
        Buka revisi
      </Button>
      <ReasonDialog
        open={open}
        onClose={() => setOpen(false)}
        title={`Buka revisi ${number}`}
        description="Versi yang disetujui tetap dipakai sampai revisi ini disetujui."
        label="Alasan revisi"
        confirm="Buka revisi"
        toDecision={(reason) => ({ kind: "open-revision", reportId, reason })}
      />
    </div>
  );
}

export function CancelRevisionButton({ revisionId }: { revisionId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="outline"
        className="mt-2 h-11"
        onClick={() => setOpen(true)}
      >
        Batalkan revisi
      </Button>
      <ReasonDialog
        open={open}
        onClose={() => setOpen(false)}
        title="Batalkan revisi"
        description="Isi revisi ini ditutup dan tetap dapat dibaca. Versi yang disetujui tidak berubah."
        label="Alasan pembatalan"
        confirm="Batalkan revisi"
        toDecision={(reason) => ({
          kind: "cancel-revision",
          revisionId,
          reason,
        })}
      />
    </>
  );
}

/** Catatan pemeriksaan Engineer; opsional. */
export function EngineerNoteForm({
  revisionId,
  noteId,
}: {
  revisionId: string;
  noteId: string;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(
    addDailyNote,
    {},
  );
  return (
    <form
      action={action}
      data-gagal-simpan={state.status === "error" || undefined}
      className="mt-3 flex flex-col gap-2"
    >
      <input type="hidden" name="revisionId" value={revisionId} />
      <input type="hidden" name="noteId" value={noteId} />
      <Field
        id="catatan-engineer"
        label="Tambah catatan (opsional)"
        error={state.errors?.body}
        hint="Team Leader dapat memutuskan tanpa menunggu catatan ini."
      >
        {(a) => (
          <textarea
            {...a}
            name="body"
            maxLength={2000}
            defaultValue={state.values?.body ?? ""}
            className={textareaClass}
          />
        )}
      </Field>
      <Button type="submit" disabled={pending} className="h-11 self-start">
        {pending ? "Menyimpan…" : "Simpan catatan"}
      </Button>
      <FormMessage status={state.status}>{state.message}</FormMessage>
    </form>
  );
}
