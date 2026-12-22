import { cn } from "@/lib/utils";

interface ProgressMeterProps {
  /** Nilai 0–100. */
  value: number;
  /** Penanda target 0–100 (opsional). */
  target?: number;
  label: string;
  className?: string;
  tone?: "brand" | "primary" | "muted";
}

const fill = {
  brand: "bg-brand",
  primary: "bg-primary",
  muted: "bg-[#7d93a8]",
};

/** Batang progres tipis dengan penanda target. Nilai dibacakan lewat aria. */
export function ProgressMeter({
  value,
  target,
  label,
  className,
  tone = "brand",
}: ProgressMeterProps) {
  const v = Math.min(100, Math.max(0, value));
  const t = target == null ? null : Math.min(100, Math.max(0, target));
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(v * 100) / 100}
      className={cn("relative h-2 w-full rounded-full bg-muted", className)}
    >
      <div
        className={cn("h-full rounded-full", fill[tone])}
        style={{ width: `${v}%` }}
      />
      {t != null ? (
        <div
          aria-hidden
          className="absolute -top-1 h-4 w-0.5 rounded-full bg-foreground"
          style={{ left: `calc(${t}% - 1px)` }}
        />
      ) : null}
    </div>
  );
}
