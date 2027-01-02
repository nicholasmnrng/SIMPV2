"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, fieldClass } from "@/components/ui/form-field";
import {
  PROJECT_ROLE_LABEL,
  type ProjectRole,
} from "@/features/identity/membership";
import type { FormState } from "@/shared/form-state";
import { addMember } from "../actions";

interface AddMemberFormProps {
  projectId: string;
  today: string;
  roles: readonly ProjectRole[];
  people: { id: string; fullName: string }[];
}

/** PR-04: tambah anggota dengan peran dan periode penugasan. */
export function AddMemberForm({
  projectId,
  today,
  roles,
  people,
}: AddMemberFormProps) {
  const [state, action, pending] = useActionState<FormState, FormData>(
    addMember,
    {},
  );
  const v = state.values ?? {};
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
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="member-user" label="Orang" error={e.userId}>
          {(a) => (
            <select
              {...a}
              name="userId"
              defaultValue={v.userId ?? ""}
              className={fieldClass}
            >
              <option value="">Pilih orang</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field id="member-role" label="Peran" error={e.role}>
          {(a) => (
            <select
              {...a}
              name="role"
              defaultValue={v.role ?? roles[0]}
              className={fieldClass}
            >
              {roles.map((r) => (
                <option key={r} value={r}>
                  {PROJECT_ROLE_LABEL[r]}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field id="member-from" label="Mulai" error={e.activeFrom}>
          {(a) => (
            <input
              {...a}
              type="date"
              name="activeFrom"
              defaultValue={v.activeFrom ?? today}
              className={fieldClass}
            />
          )}
        </Field>
        <Field
          id="member-until"
          label="Sampai (opsional)"
          error={e.activeUntil}
        >
          {(a) => (
            <input
              {...a}
              type="date"
              name="activeUntil"
              defaultValue={v.activeUntil ?? ""}
              className={fieldClass}
            />
          )}
        </Field>
      </div>
      <Button type="submit" disabled={pending} className="self-start">
        {pending ? "Menyimpan…" : "Tambah anggota"}
      </Button>
    </form>
  );
}
