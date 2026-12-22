"use client";

import { cn } from "@/lib/utils";
import type { ScheduleMode } from "../engine";

const OPTIONS: { id: ScheduleMode; label: string; short: string }[] = [
  { id: "bobot", label: "Bobot Proyek (%)", short: "Bobot (%)" },
  { id: "progres", label: "Progres Item (%)", short: "Progres (%)" },
];

/** Segmented control mode tampilan/input. Mengganti mode tidak mengubah data. */
export function ModeSwitch({
  mode,
  onChange,
  className,
  compact = false,
}: {
  mode: ScheduleMode;
  onChange: (m: ScheduleMode) => void;
  className?: string;
  /** Label pendek untuk layar sempit; nama aksesibel tetap lengkap. */
  compact?: boolean;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Mode nilai jadwal"
      className={cn(
        "inline-flex shrink-0 rounded-md border bg-surface-subtle p-0.5",
        className,
      )}
      onKeyDown={(e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        const next = mode === "bobot" ? "progres" : "bobot";
        onChange(next);
        (
          e.currentTarget.querySelector(
            `[data-mode="${next}"]`,
          ) as HTMLButtonElement | null
        )?.focus();
      }}
    >
      {OPTIONS.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          data-mode={o.id}
          aria-label={compact ? o.label : undefined}
          aria-checked={mode === o.id}
          tabIndex={mode === o.id ? 0 : -1}
          onClick={() => onChange(o.id)}
          className={cn(
            "min-h-8 rounded-[5px] px-2.5 text-[13px] font-medium whitespace-nowrap pointer-coarse:min-h-10",
            mode === o.id
              ? "bg-card text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {compact ? o.short : o.label}
        </button>
      ))}
    </div>
  );
}
