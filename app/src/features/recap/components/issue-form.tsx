"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, textareaClass } from "@/components/ui/form-field";
import { useHydrated } from "@/lib/use-hydrated";
import { newUuid } from "@/lib/uuid";
import { issueRecap } from "../actions";

/** Terbitkan rekap bulan; versi pengganti wajib beralasan (MG-04). */
export function IssueForm({
  projectId,
  month,
  version,
  sources,
  href,
}: {
  projectId: string;
  month: number;
  /** Versi terbit terakhir; 0 = belum pernah terbit. */
  version: number;
  sources: string[];
  href: string;
}) {
  const router = useRouter();
  const hydrated = useHydrated();
  const id = useRef<string | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [showReason, setShowReason] = useState(false);
  const [busy, setBusy] = useState(false);
  const missing = version > 0 && reason.trim().length < 3;

  const issue = async () => {
    setShowReason(true);
    if (missing || busy) return;
    setBusy(true);
    setError("");
    // Percobaan ulang setelah koneksi putus memakai ID yang sama.
    id.current ??= newUuid();
    try {
      const res = await issueRecap({
        id: id.current,
        projectId,
        month,
        expectedVersion: version,
        sources,
        reason,
      });
      if (res.status === "ok") router.replace(href);
      else {
        id.current = null;
        setError(res.message);
      }
    } catch {
      setError("Rekap belum terbit. Periksa koneksi, lalu coba lagi.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {version > 0 ? (
        <Field
          id="alasan-rekap"
          label="Alasan versi pengganti"
          error={
            showReason && missing
              ? "Tulis alasan 3 sampai 500 karakter."
              : undefined
          }
          hint={`Versi ${version} tetap tersimpan dan dapat dibuka.`}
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
        onClick={() => void issue()}
      >
        {busy
          ? "Menerbitkan…"
          : version > 0
            ? `Terbitkan Versi ${version + 1}`
            : `Terbitkan Rekap Bulan ${month}`}
      </Button>
    </div>
  );
}
