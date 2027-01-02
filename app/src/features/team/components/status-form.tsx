"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, textareaClass } from "@/components/ui/form-field";
import type { FormState } from "@/shared/form-state";
import { changeProjectStatus } from "../actions";
import { NEXT_STATUS, type ProjectStatus } from "../input";

const ACTION_LABEL: Record<ProjectStatus, Record<string, string>> = {
  draf: { aktif: "Aktifkan proyek", arsip: "Arsipkan draf" },
  aktif: { arsip: "Arsipkan proyek" },
  arsip: { aktif: "Pulihkan dari arsip" },
};

/** Administrator: aktivasi, arsip dan pemulihan dengan alasan tercatat. */
export function StatusForm({
  projectId,
  status,
  operationId,
}: {
  projectId: string;
  status: ProjectStatus;
  operationId: string;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(
    changeProjectStatus,
    {},
  );
  const e = state.errors ?? {};
  return (
    <form
      action={action}
      data-gagal-simpan={state.status === "error" || undefined}
      noValidate
      className="flex flex-col gap-3"
    >
      <FormMessage status={state.status}>{state.message}</FormMessage>
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="currentStatus" value={status} />
      <input type="hidden" name="operationId" value={operationId} />
      <Field
        id="status-reason"
        label="Alasan"
        error={e.reason ?? e.status}
        hint="Wajib untuk arsip dan pemulihan. Proyek arsip hanya dapat dibaca."
      >
        {(a) => (
          <textarea
            {...a}
            name="reason"
            defaultValue={state.values?.reason ?? ""}
            maxLength={500}
            className={textareaClass}
          />
        )}
      </Field>
      <div className="flex flex-wrap gap-2">
        {NEXT_STATUS[status].map((next) => (
          <Button
            key={next}
            type="submit"
            name="status"
            value={next}
            variant={next === "arsip" ? "outline" : "default"}
            disabled={pending}
          >
            {ACTION_LABEL[status][next]}
          </Button>
        ))}
      </div>
    </form>
  );
}
