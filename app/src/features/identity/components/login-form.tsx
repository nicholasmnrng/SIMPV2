"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { type SignInState, signIn } from "../actions";

const field =
  "h-11 w-full rounded-md border border-input bg-card px-3 text-base aria-invalid:border-danger md:h-10 md:text-sm";

export function LoginForm() {
  const [state, action, pending] = useActionState<SignInState, FormData>(
    signIn,
    {},
  );
  return (
    <form
      action={action}
      data-tanpa-jaga=""
      noValidate
      className="flex flex-col gap-4"
    >
      {state.message ? (
        <p
          role="alert"
          className="rounded-md border border-danger/40 bg-danger-soft px-3 py-2 text-sm text-danger"
        >
          {state.message}
        </p>
      ) : null}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="email" className="text-sm font-medium">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          inputMode="email"
          defaultValue={state.email ?? ""}
          aria-invalid={state.errors?.email ? true : undefined}
          aria-describedby={state.errors?.email ? "email-error" : undefined}
          className={field}
        />
        {state.errors?.email ? (
          <p id="email-error" className="text-[13px] text-danger">
            {state.errors.email}
          </p>
        ) : null}
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="password" className="text-sm font-medium">
          Kata sandi
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          aria-invalid={state.errors?.password ? true : undefined}
          aria-describedby={
            state.errors?.password ? "password-error" : undefined
          }
          className={field}
        />
        {state.errors?.password ? (
          <p id="password-error" className="text-[13px] text-danger">
            {state.errors.password}
          </p>
        ) : null}
      </div>
      <Button
        type="submit"
        size="lg"
        disabled={pending}
        className={cn("w-full", pending && "cursor-progress")}
      >
        {pending ? "Memeriksa…" : "Masuk"}
      </Button>
    </form>
  );
}
