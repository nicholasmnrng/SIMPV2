"use client";

import { Minus, Plus } from "lucide-react";
import type * as React from "react";
import { cn } from "@/lib/utils";

/** Pesan kesalahan di dekat isian. */
export function FieldError({
  id,
  children,
}: {
  id: string;
  children?: React.ReactNode;
}) {
  if (!children) return null;
  return (
    <p id={id} className="mt-1 text-[13px] leading-5 font-medium text-danger">
      {children}
    </p>
  );
}

export function Label({
  htmlFor,
  children,
  hint,
}: {
  htmlFor: string;
  children: React.ReactNode;
  hint?: React.ReactNode;
}) {
  return (
    <label htmlFor={htmlFor} className="mb-1 block text-sm font-medium">
      {children}
      {hint ? (
        <span className="ml-1 font-normal text-muted-foreground">{hint}</span>
      ) : null}
    </label>
  );
}

interface ChoiceOption<T extends string> {
  value: T;
  label: string;
}

/** Grup pilihan berbentuk tombol (radio) dengan target sentuh 44 px. */
export function ChoiceGroup<T extends string>({
  name,
  legend,
  value,
  options,
  onChange,
  disabled,
  columns = 2,
  error,
  legendHidden,
}: {
  name: string;
  legend: string;
  value: T | "";
  options: readonly ChoiceOption<T>[];
  onChange: (value: T) => void;
  disabled?: boolean;
  columns?: 2 | 3 | 4;
  error?: string | null;
  legendHidden?: boolean;
}) {
  const errId = `${name}-galat`;
  return (
    <fieldset aria-describedby={error ? errId : undefined}>
      <legend
        className={cn("mb-1.5 text-sm font-medium", legendHidden && "sr-only")}
      >
        {legend}
      </legend>
      <div
        className={cn(
          "grid gap-2",
          columns === 2 && "grid-cols-2",
          columns === 3 && "grid-cols-3",
          columns === 4 && "grid-cols-2 sm:grid-cols-4",
        )}
      >
        {options.map((o) => {
          const id = `${name}-${o.value}`;
          const checked = value === o.value;
          return (
            <label
              key={o.value}
              htmlFor={id}
              className={cn(
                "flex min-h-11 cursor-pointer items-center justify-center rounded-md border px-2 text-center text-[15px] leading-5 font-medium transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring",
                checked
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-card hover:bg-accent",
                disabled && "cursor-not-allowed opacity-60",
                error && !checked && "border-[#efc0c1]",
              )}
            >
              <input
                type="radio"
                id={id}
                name={name}
                value={o.value}
                checked={checked}
                disabled={disabled}
                onChange={() => onChange(o.value)}
                className="sr-only"
              />
              {o.label}
            </label>
          );
        })}
      </div>
      <FieldError id={errId}>{error}</FieldError>
    </fieldset>
  );
}

/** Pertanyaan Ya/Tidak sebelum membuka isian tambahan. */
export function YesNo({
  name,
  question,
  value,
  onChange,
  disabled,
  error,
}: {
  name: string;
  question: string;
  value: boolean | null;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  error?: string | null;
}) {
  return (
    <ChoiceGroup
      name={name}
      legend={question}
      value={value == null ? "" : value ? "ya" : "tidak"}
      options={[
        { value: "ya", label: "Ya" },
        { value: "tidak", label: "Tidak" },
      ]}
      onChange={(v) => onChange(v === "ya")}
      disabled={disabled}
      error={error}
    />
  );
}

/** Input angka bulat dengan tombol − dan +. */
export function Stepper({
  id,
  label,
  value,
  onChange,
  disabled,
  invalid,
}: {
  id: string;
  label: string;
  value: number;
  onChange: (v: number) => void;
  disabled?: boolean;
  invalid?: boolean;
}) {
  const set = (v: number) =>
    onChange(Math.max(0, Math.min(999, Math.round(v))));
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        aria-label={`Kurangi ${label}`}
        disabled={disabled || value <= 0}
        onClick={() => set(value - 1)}
        className="flex size-11 items-center justify-center rounded-md border bg-card hover:bg-accent disabled:opacity-40"
      >
        <Minus aria-hidden className="size-4" />
      </button>
      <input
        id={id}
        aria-label={label}
        inputMode="numeric"
        pattern="[0-9]*"
        value={String(value)}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          const digits = e.currentTarget.value.replace(/\D/g, "");
          set(digits === "" ? 0 : Number(digits));
        }}
        className="tabular h-11 w-14 rounded-md border border-input bg-card text-center text-base"
      />
      <button
        type="button"
        aria-label={`Tambah ${label}`}
        disabled={disabled}
        onClick={() => set(value + 1)}
        className="flex size-11 items-center justify-center rounded-md border bg-card hover:bg-accent disabled:opacity-40"
      >
        <Plus aria-hidden className="size-4" />
      </button>
    </div>
  );
}
