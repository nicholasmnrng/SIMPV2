import type { LucideIcon } from "lucide-react";
import type * as React from "react";
import { cn } from "@/lib/utils";

export type StatusTone =
  "neutral" | "info" | "success" | "warning" | "danger" | "brand";

const toneClass: Record<StatusTone, string> = {
  neutral: "bg-muted text-muted-foreground border-border",
  info: "bg-secondary text-secondary-foreground border-[#c3d3e2]",
  success: "bg-success-soft text-success border-[#b7dccb]",
  warning: "bg-warning-soft text-warning border-[#ecd29c]",
  danger: "bg-danger-soft text-danger border-[#efc0c1]",
  brand: "bg-brand-soft text-[#9a3a0c] border-[#f0c9b2]",
};

interface StatusBadgeProps extends React.ComponentProps<"span"> {
  tone?: StatusTone;
  icon?: LucideIcon;
}

/** Status selalu berupa teks + ikon, warna hanya penguat. */
export function StatusBadge({
  tone = "neutral",
  icon: Icon,
  className,
  children,
  ...props
}: StatusBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[13px] leading-5 font-medium whitespace-nowrap",
        toneClass[tone],
        className,
      )}
      {...props}
    >
      {Icon ? <Icon aria-hidden className="size-3.5 shrink-0" /> : null}
      {children}
    </span>
  );
}
