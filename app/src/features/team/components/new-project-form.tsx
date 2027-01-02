"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, fieldClass } from "@/components/ui/form-field";
import type { FormState } from "@/shared/form-state";
import { createProject } from "../actions";
import { PROJECT_TIMEZONES } from "../input";

/** PR-01 (bagian identitas inti): kode unik, nama dan zona waktu proyek. */
export function NewProjectForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(
    createProject,
    {},
  );
  const v = state.values ?? {};
  const e = state.errors ?? {};
  return (
    <form
      action={action}
      data-gagal-simpan={state.status === "error" || undefined}
      noValidate
      className="flex flex-col gap-4"
    >
      <FormMessage status={state.status}>{state.message}</FormMessage>
      <Field
        id="project-code"
        label="Kode proyek"
        error={e.code}
        hint="Contoh: SPAM-TMR-2027"
      >
        {(a) => (
          <input
            {...a}
            name="code"
            defaultValue={v.code ?? ""}
            autoCapitalize="characters"
            className={fieldClass}
          />
        )}
      </Field>
      <Field id="project-name" label="Nama proyek" error={e.name}>
        {(a) => (
          <input
            {...a}
            name="name"
            defaultValue={v.name ?? ""}
            className={fieldClass}
          />
        )}
      </Field>
      <Field id="project-zone" label="Zona waktu" error={e.timezone}>
        {(a) => (
          <select
            {...a}
            name="timezone"
            defaultValue={v.timezone ?? "Asia/Jakarta"}
            className={fieldClass}
          >
            {PROJECT_TIMEZONES.map((z) => (
              <option key={z.value} value={z.value}>
                {z.label}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Button type="submit" disabled={pending} className="self-start">
        {pending ? "Menyimpan…" : "Buat proyek"}
      </Button>
    </form>
  );
}
