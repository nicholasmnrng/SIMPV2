import type * as React from "react";
import { cn } from "@/lib/utils";

/** Gaya isian formulir akun dan tim (sama dengan formulir masuk). */
export const fieldClass =
  "h-11 w-full rounded-md border border-input bg-card px-3 text-base aria-invalid:border-danger md:h-10 md:text-sm";
export const textareaClass =
  "min-h-20 w-full rounded-md border border-input bg-card px-3 py-2 text-base aria-invalid:border-danger md:text-sm";

interface FieldProps {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  className?: string;
  /** Atribut aksesibilitas untuk diteruskan ke isian. */
  children: (a11y: {
    id: string;
    "aria-invalid": true | undefined;
    "aria-describedby": string | undefined;
  }) => React.ReactNode;
}

/** Label, isian dan pesan kesalahan per isian yang terhubung lewat aria. */
export function Field({
  id,
  label,
  error,
  hint,
  className,
  children,
}: FieldProps) {
  const describedBy =
    [error ? `${id}-error` : "", hint ? `${id}-hint` : ""]
      .filter(Boolean)
      .join(" ") || undefined;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children({
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": describedBy,
      })}
      {hint ? (
        <p id={`${id}-hint`} className="text-[13px] text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="text-[13px] text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Pesan hasil formulir: berhasil (status) atau gagal (alert). */
export function FormMessage({
  status,
  children,
}: {
  status?: "ok" | "error";
  children?: React.ReactNode;
}) {
  if (!children) return null;
  return status === "ok" ? (
    <p
      role="status"
      className="rounded-md border border-[#b7dccb] bg-success-soft px-3 py-2 text-sm text-success"
    >
      {children}
    </p>
  ) : (
    <p
      role="alert"
      className="rounded-md border border-danger/40 bg-danger-soft px-3 py-2 text-sm text-danger"
    >
      {children}
    </p>
  );
}
