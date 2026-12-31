"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, textareaClass } from "@/components/ui/form-field";
import { useHydrated } from "@/lib/use-hydrated";
import { newUuid } from "@/lib/uuid";
import { publishDocument } from "../actions";
import type { DocumentKind } from "../settings";

/** Terbitkan dokumen; revisi pengganti wajib beralasan. */
export function PublishForm({
  code,
  kind,
  period,
  sourceId,
  revision,
  settingsRevision,
}: {
  code: string;
  kind: DocumentKind;
  period: string;
  sourceId: string;
  /** Revisi terbit terakhir; 0 = belum pernah terbit. */
  revision: number;
  settingsRevision: number;
}) {
  const hydrated = useHydrated();
  const id = useRef<string | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [showReason, setShowReason] = useState(false);
  const [busy, setBusy] = useState(false);
  const missing = revision > 0 && reason.trim().length < 3;

  const publish = async () => {
    setShowReason(true);
    if (missing || busy) return;
    setBusy(true);
    setError("");
    // Percobaan ulang setelah koneksi putus memakai ID yang sama.
    id.current ??= newUuid();
    try {
      const res = await publishDocument({
        id: id.current,
        code,
        kind,
        period,
        sourceId,
        expectedRevision: revision,
        settingsRevision,
        reason,
      });
      id.current = null;
      if (res.status === "ok") {
        setReason("");
        setShowReason(false);
      } else setError(res.message);
    } catch {
      setError("Dokumen belum terbit. Periksa koneksi, lalu coba lagi.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {revision > 0 ? (
        <Field
          id={`alasan-dokumen-${kind}`}
          label="Alasan revisi dokumen"
          error={
            showReason && missing
              ? "Tulis alasan 3 sampai 500 karakter."
              : undefined
          }
          hint={`R${revision} tetap tersimpan dan dapat diunduh.`}
        >
          {(a) => (
            <textarea
              {...a}
              rows={2}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.currentTarget.value)}
              className={textareaClass}
            />
          )}
        </Field>
      ) : null}
      <FormMessage status="error">{error}</FormMessage>
      <Button
        size="lg"
        className="h-11 self-stretch sm:self-start"
        disabled={!hydrated || busy}
        onClick={() => void publish()}
      >
        {busy
          ? "Menerbitkan…"
          : revision > 0
            ? `Terbitkan dokumen R${revision + 1}`
            : "Terbitkan dokumen"}
      </Button>
    </div>
  );
}
