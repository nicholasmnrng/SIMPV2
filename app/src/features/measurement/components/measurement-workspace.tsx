"use client";

import { FileText, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, FormMessage, textareaClass } from "@/components/ui/form-field";
import { cn } from "@/lib/utils";
import { useHydrated } from "@/lib/use-hydrated";
import { newUuid } from "@/lib/uuid";
import { actionFailure } from "@/shared/action-error";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_MB } from "@/shared/file-type";
import { useUnsavedGuard } from "@/shared/unsaved";
import {
  approveMeasurement,
  type MeasurementResult,
  removeEvidence,
  saveMeasurement,
  uploadEvidence,
} from "../actions";
import {
  checkRow,
  type EntryRow,
  initialRow,
  type MeasuredItem,
  type StoredRow,
  toPayload,
  type WeekContract,
} from "../entry";
import type { Evidence, WeekVersion } from "../measurement";
import { MeasurementTable } from "./measurement-table";

const OFFLINE = "Belum tersimpan. Periksa koneksi, lalu coba lagi.";

interface Props {
  projectId: string;
  weekNo: number;
  months: { no: number; label: string }[];
  contracts: WeekContract[];
  items: MeasuredItem[];
  shown: WeekVersion | null;
  stored: Record<string, StoredRow>;
  /** Hasil ukur versi aktif, pembanding saat merevisi. */
  active: ReadonlyMap<string, bigint>;
  evidence: Evidence[];
  canEdit: boolean;
  /** Versi yang sudah diganti: tanpa kumulatif karena dasarnya sudah berubah. */
  outdated: boolean;
  blockers: string[];
}

type Notice = { status: "ok" | "error"; message: string } | null;

/** Rekap harian → hasil ukur → alasan → Sahkan Minggu (MG-02, MG-03). */
export function MeasurementWorkspace(props: Props) {
  const { shown, items, stored, months, contracts, canEdit } = props;
  const hydrated = useHydrated();
  const [revising, setRevising] = useState(false);
  const editable = canEdit && (shown === null || shown.isDraft || revising);

  const [rows, setRows] = useState<Record<string, EntryRow>>(() =>
    Object.fromEntries(
      items.map((i) => [
        i.id,
        initialRow(i.daily, stored[i.id], shown?.isDraft ?? false),
      ]),
    ),
  );
  const [reason, setReason] = useState(shown?.isDraft ? shown.reason : "");
  const [draft, setDraft] = useState(
    shown?.isDraft ? { id: shown.id, version: shown.draftVersion } : null,
  );
  const [dirty, setDirty] = useState(false);
  const [savedByMe, setSavedByMe] = useState(shown?.measuredByMe ?? false);
  const [selfReason, setSelfReason] = useState("");
  const [busy, setBusy] = useState<"simpan" | "sahkan" | "bukti" | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [showErrors, setShowErrors] = useState(false);
  const operation = useRef<string | null>(null);
  const edits = useRef(0);
  // Rekap harian berubah sejak draf disimpan: simpan ulang sebelum disahkan.
  const drift = items.some((i) => (stored[i.id]?.daily ?? 0n) !== i.daily);

  useUnsavedGuard(dirty);

  const monthNos = months.map((m) => m.no);
  const checks = new Map(
    items.map((i) => [i.id, checkRow(i, rows[i.id]!, monthNos, contracts)]),
  );
  const problems = items.filter(
    (i) => Object.keys(checks.get(i.id)?.errors ?? {}).length > 0,
  );
  const isRevision = revising || (shown?.isDraft && shown.versionNo > 1);
  const reasonMissing = Boolean(isRevision) && (reason ?? "").trim().length < 3;

  // Menyimpan menjadikan pengguna ini pengisi; draf rekan boleh disahkan apa adanya.
  const own = draft === null || dirty || drift || savedByMe;
  const selfMissing = own && selfReason.trim().length < 3;
  const evidence = revising && !draft ? [] : props.evidence;
  const evidenceRequired = [...checks.values()].some(
    (c) => (c.difference ?? 0n) !== 0n,
  );
  const evidenceMissing = evidenceRequired && evidence.length === 0;

  const change = (id: string, patch: Partial<EntryRow>) => {
    edits.current += 1;
    setDirty(true);
    setNotice(null);
    setRows((r) => ({ ...r, [id]: { ...r[id]!, ...patch } }));
  };

  const focusError = (id: string) => {
    const e = checks.get(id)?.errors ?? {};
    const at = e.measured
      ? "ukur"
      : e.reason
        ? "alasan"
        : e.allocation
          ? "bulan"
          : "versi";
    document.getElementById(`${at}-${id}`)?.focus();
  };

  /** null = gagal; pesannya sudah ditampilkan dan isian tetap di layar. */
  const save = async (): Promise<{ id: string; version: number } | null> => {
    const wrong = items.find((i) => checks.get(i.id)?.invalid);
    if (wrong) {
      setNotice({
        status: "error",
        message: `${wrong.code}: isian bukan angka yang sah.`,
      });
      setShowErrors(true);
      focusError(wrong.id);
      return null;
    }
    if (reasonMissing) {
      setShowErrors(true);
      document.getElementById("alasan-koreksi")?.focus();
      return null;
    }
    const at = edits.current;
    let res: MeasurementResult;
    try {
      res = await saveMeasurement({
        projectId: props.projectId,
        week: props.weekNo,
        expectedVersion: draft?.version ?? 0,
        revisionReason: reason ?? "",
        items: toPayload(items, rows, monthNos, contracts),
      });
    } catch (e) {
      setNotice({ status: "error", message: actionFailure(e, OFFLINE) });
      return null;
    }
    if (res.status === "error") {
      setNotice(res);
      return null;
    }
    const next = { id: res.approvalId, version: res.draftVersion };
    setDraft(next);
    setSavedByMe(true);
    if (edits.current === at) setDirty(false);
    return next;
  };

  const run = async (
    kind: NonNullable<typeof busy>,
    task: () => Promise<void>,
  ) => {
    setBusy(kind);
    setNotice(null);
    try {
      await task();
    } catch (e) {
      setNotice({ status: "error", message: actionFailure(e, OFFLINE) });
    } finally {
      setBusy(null);
    }
  };

  const approve = () =>
    run("sahkan", async () => {
      setShowErrors(true);
      const first = problems[0];
      if (first) {
        setNotice({
          status: "error",
          message: `${problems.length} pekerjaan perlu dilengkapi, mulai dari ${first.code} ${first.description}.`,
        });
        focusError(first.id);
        return;
      }
      if (props.blockers.length) {
        setNotice({
          status: "error",
          message: `Minggu belum dapat disahkan. ${props.blockers.join(" ")}`,
        });
        return;
      }
      if (evidenceMissing) {
        setNotice({
          status: "error",
          message:
            "Lampirkan bukti ukur karena hasil ukur berbeda dari laporan harian.",
        });
        document.getElementById("berkas-bukti")?.focus();
        return;
      }
      if (selfMissing && !reasonMissing) {
        document.getElementById("alasan-sendiri")?.focus();
        return;
      }
      // Percobaan ulang setelah koneksi putus memakai draf dan ID operasi sama.
      const same = draft !== null && !dirty && !drift;
      const saved = same ? draft : await save();
      if (!saved) return;
      if (!same) operation.current = null;
      operation.current ??= newUuid();
      const res = await approveMeasurement({
        approvalId: saved.id,
        draftVersion: saved.version,
        operationId: operation.current,
        selfReason,
      });
      operation.current = null;
      if (res.status === "error") setNotice(res);
    });

  const attach = (file: File) =>
    run("bukti", async () => {
      if (file.size > MAX_UPLOAD_BYTES) {
        setNotice({
          status: "error",
          message: `Berkas lebih dari ${MAX_UPLOAD_MB} MB.`,
        });
        return;
      }
      // Bukti menempel pada draf, jadi draf harus sudah ada.
      const target = draft && !dirty ? draft : await save();
      if (!target) return;
      const data = new FormData();
      data.set("projectId", props.projectId);
      data.set("approvalId", target.id);
      data.set("evidenceId", newUuid());
      data.set("file", file);
      const res = await uploadEvidence(data);
      setNotice(
        res.status === "ok" ? { ...res, message: "Bukti tersimpan." } : res,
      );
    });

  if (editable && !hydrated)
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Memuat hasil ukur…
      </p>
    );

  return (
    <div className="flex flex-col gap-4">
      {isRevision && editable ? (
        <Field
          id="alasan-koreksi"
          label="Alasan koreksi"
          error={
            showErrors && reasonMissing
              ? "Alasan koreksi wajib diisi."
              : undefined
          }
          hint={
            draft
              ? undefined
              : "Versi yang sudah disahkan tetap dipakai sampai koreksi ini disahkan."
          }
        >
          {(a) => (
            <textarea
              {...a}
              rows={2}
              maxLength={500}
              value={reason ?? ""}
              readOnly={draft !== null}
              onChange={(e) => {
                setReason(e.currentTarget.value);
                setDirty(true);
              }}
              className={textareaClass}
            />
          )}
        </Field>
      ) : null}

      <MeasurementTable
        items={items}
        rows={rows}
        checks={checks}
        stored={editable || !shown ? null : stored}
        active={isRevision ? props.active : null}
        months={months}
        contracts={contracts}
        editable={editable}
        showErrors={showErrors}
        showCumulative={!props.outdated}
        onChange={change}
      />

      {evidence.length || editable ? (
        <section
          aria-labelledby="judul-bukti"
          className="rounded-lg border bg-card px-4 py-3"
        >
          <h2 id="judul-bukti" className="text-sm font-semibold">
            Bukti ukur
            {editable ? (
              <span className="font-normal text-muted-foreground">
                {evidenceRequired
                  ? " (wajib karena ada selisih)"
                  : " (opsional)"}
              </span>
            ) : null}
          </h2>
          <ul className="mt-1 text-sm">
            {evidence.map((f) => (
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
                {editable && draft ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-11"
                    disabled={busy !== null}
                    aria-label={`Hapus ${f.name}`}
                    onClick={() =>
                      void run("bukti", async () => {
                        const res = await removeEvidence({
                          approvalId: draft.id,
                          evidenceId: f.id,
                        });
                        if (res.status === "error") setNotice(res);
                      })
                    }
                  >
                    <Trash2 aria-hidden />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
          {editable ? (
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
              <input
                id="berkas-bukti"
                type="file"
                accept="application/pdf,image/jpeg,image/png"
                aria-describedby="berkas-bukti-hint"
                disabled={busy !== null}
                onChange={(e) => {
                  const file = e.currentTarget.files?.[0];
                  e.currentTarget.value = "";
                  if (file) void attach(file);
                }}
                className="peer sr-only"
              />
              <label
                htmlFor="berkas-bukti"
                className={cn(
                  buttonVariants({ variant: "outline" }),
                  "h-11 cursor-pointer peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring peer-disabled:opacity-50",
                )}
              >
                {busy === "bukti" ? "Mengunggah…" : "Lampirkan berkas"}
              </label>
              <p
                id="berkas-bukti-hint"
                className="text-[13px] text-muted-foreground"
              >
                PDF, JPEG atau PNG, maksimal {MAX_UPLOAD_MB} MB.
              </p>
            </div>
          ) : null}
        </section>
      ) : null}

      {editable && own ? (
        <Field
          id="alasan-sendiri"
          label="Alasan mengesahkan sendiri"
          error={
            showErrors && selfMissing
              ? "Alasan mengesahkan sendiri wajib diisi."
              : undefined
          }
          hint="Diisi saat mengesahkan karena Anda juga mengisi hasil ukur ini. Alasannya tercatat."
        >
          {(a) => (
            <textarea
              {...a}
              rows={2}
              maxLength={500}
              value={selfReason}
              onChange={(e) => setSelfReason(e.currentTarget.value)}
              className={textareaClass}
            />
          )}
        </Field>
      ) : null}

      {!editable && canEdit ? (
        <div className="flex justify-end">
          <Button
            variant="outline"
            size="lg"
            className="h-11"
            onClick={() => setRevising(true)}
          >
            Koreksi hasil ukur
          </Button>
        </div>
      ) : null}

      {editable ? (
        <div
          role="region"
          aria-label="Aksi hasil ukur"
          data-sticky-bottom=""
          className="sticky bottom-0 z-20 -mx-3 border-t bg-card/95 px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur sm:-mx-4 sm:px-4 lg:mx-0 lg:rounded-lg lg:border"
        >
          <FormMessage status={notice?.status}>{notice?.message}</FormMessage>
          <div className="mt-1 flex flex-wrap items-center justify-end gap-2">
            <p
              aria-live="polite"
              className="mr-auto text-[13px] text-muted-foreground"
            >
              {problems.length
                ? `${problems.length} pekerjaan perlu dilengkapi`
                : "Isian lengkap"}{" "}
              •{" "}
              {busy === "simpan" || busy === "bukti"
                ? "Menyimpan…"
                : dirty
                  ? "Ada perubahan belum tersimpan"
                  : draft
                    ? "Draf tersimpan"
                    : "Belum disimpan"}
            </p>
            {revising && !draft ? (
              <Button
                variant="outline"
                size="lg"
                className="h-11"
                disabled={busy !== null}
                onClick={() => {
                  setRevising(false);
                  setDirty(false);
                  setNotice(null);
                }}
              >
                Batal
              </Button>
            ) : null}
            <Button
              variant="outline"
              size="lg"
              className="h-11"
              disabled={busy !== null}
              onClick={() =>
                void run("simpan", async () => void (await save()))
              }
            >
              Simpan Draf
            </Button>
            <Button
              size="lg"
              className="h-11"
              disabled={busy !== null}
              onClick={() => void approve()}
            >
              {busy === "sahkan" ? "Mengesahkan…" : "Sahkan Minggu"}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
