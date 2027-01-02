"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, fieldClass } from "@/components/ui/form-field";
import type { FormState } from "@/shared/form-state";
import { createAccount } from "../account-actions";
import { PASSWORD_MIN } from "../account-input";

/** Administrator membuat akun; pengguna masuk dengan kata sandi awal. */
export function NewAccountForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(
    createAccount,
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
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="account-name" label="Nama lengkap" error={e.fullName}>
          {(a) => (
            <input
              {...a}
              name="fullName"
              autoComplete="off"
              defaultValue={v.fullName ?? ""}
              className={fieldClass}
            />
          )}
        </Field>
        <Field id="account-email" label="Email" error={e.email}>
          {(a) => (
            <input
              {...a}
              name="email"
              type="email"
              inputMode="email"
              autoComplete="off"
              defaultValue={v.email ?? ""}
              className={fieldClass}
            />
          )}
        </Field>
        <Field
          id="account-password"
          label="Kata sandi awal"
          error={e.password}
          hint={`Minimal ${PASSWORD_MIN} karakter. Sampaikan langsung kepada pengguna.`}
        >
          {(a) => (
            <input
              {...a}
              name="password"
              type="password"
              autoComplete="new-password"
              className={fieldClass}
            />
          )}
        </Field>
      </div>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="isAdmin"
          defaultChecked={v.isAdmin === "on"}
          className="size-4"
        />
        Jadikan Administrator
      </label>
      <Button type="submit" disabled={pending} className="self-start">
        {pending ? "Menyimpan…" : "Buat akun"}
      </Button>
    </form>
  );
}
