"use client";

import { useRouter } from "next/navigation";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import {
  Field,
  FormMessage,
  fieldClass,
  textareaClass,
} from "@/components/ui/form-field";
import type { FormState } from "@/shared/form-state";
import { formatDateShortYear } from "@/lib/format";
import { transferPic } from "../actions";
import { expectedPicFor, type PicPeriod } from "../pic";

interface Person {
  id: string;
  fullName: string;
}

interface PicFormProps {
  projectId: string;
  today: string;
  operationId: string;
  hasPic: boolean;
  picPeriods: PicPeriod[];
  /** Inspector aktif di tim (bukan PIC) lalu orang lain. */
  teamInspectors: Person[];
  others: Person[];
  openReports: { date: string; isRevision: boolean }[];
}

function handoverText(open: PicFormProps["openReports"]): string {
  if (!open.length) return "Tidak ada draf atau revisi laporan yang dialihkan.";
  const shown = open
    .slice(0, 5)
    .map(
      (r) =>
        `${formatDateShortYear(r.date)} (${r.isRevision ? "revisi" : "draf"})`,
    )
    .join(", ");
  const rest = open.length > 5 ? ` dan ${open.length - 5} lainnya` : "";
  return `Laporan yang dilanjutkan PIC pengganti: ${shown}${rest}.`;
}

/** AK-01: pilih pengganti, tanggal mulai dan alasan. */
export function PicForm({
  projectId,
  today,
  operationId,
  hasPic,
  picPeriods,
  teamInspectors,
  others,
  openReports,
}: PicFormProps) {
  const router = useRouter();
  const [state, action, pending] = useActionState<FormState, FormData>(
    // Versi PIC dihitung dari tanggal di formulir saat dikirim, bukan dari state:
    // tanggal yang dipilih sebelum halaman aktif tidak pernah masuk ke state.
    (prev, data) => {
      data.set(
        "expectedMemberId",
        expectedPicFor(String(data.get("start")), picPeriods) ?? "",
      );
      return transferPic(prev, data);
    },
    {},
  );
  const v = state.values ?? {};
  const e = state.errors ?? {};
  const label = hasPic ? "Ganti PIC" : "Tetapkan PIC";

  return (
    <form
      action={action}
      data-gagal-simpan={state.status === "error" || undefined}
      noValidate
      className="flex flex-col gap-3"
    >
      <FormMessage status={state.status}>{state.message}</FormMessage>
      {e.stale ? (
        <Button
          type="button"
          variant="outline"
          className="self-start"
          onClick={() => router.refresh()}
        >
          Muat ulang data tim
        </Button>
      ) : null}
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="operationId" value={operationId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="pic-user" label="Inspector pengganti" error={e.newUserId}>
          {(a) => (
            <select
              {...a}
              name="newUserId"
              defaultValue={v.newUserId ?? ""}
              className={fieldClass}
            >
              <option value="">Pilih orang</option>
              {teamInspectors.length ? (
                <optgroup label="Inspector di tim">
                  {teamInspectors.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.fullName}
                    </option>
                  ))}
                </optgroup>
              ) : null}
              <optgroup label="Orang lain">
                {others.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.fullName}
                  </option>
                ))}
              </optgroup>
            </select>
          )}
        </Field>
        <Field id="pic-start" label="Mulai bertugas" error={e.start}>
          {(a) => (
            <input
              {...a}
              type="date"
              name="start"
              min={today}
              defaultValue={v.start ?? today}
              className={fieldClass}
            />
          )}
        </Field>
      </div>
      <Field
        id="pic-reason"
        label="Alasan pergantian"
        error={e.reason}
        hint={handoverText(openReports)}
      >
        {(a) => (
          <textarea
            {...a}
            name="reason"
            defaultValue={v.reason ?? ""}
            maxLength={500}
            className={textareaClass}
          />
        )}
      </Field>
      {hasPic ? (
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="keepPrevious"
            defaultChecked={state.values ? v.keepPrevious === "on" : true}
            className="size-4"
          />
          PIC lama tetap bertugas sebagai Inspector
        </label>
      ) : null}
      <Button type="submit" disabled={pending} className="self-start">
        {pending ? "Menyimpan…" : label}
      </Button>
    </form>
  );
}
