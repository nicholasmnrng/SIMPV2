import type * as React from "react";
import { cn } from "@/lib/utils";

interface PanelProps extends React.ComponentProps<"section"> {
  title: string;
  /** Id judul untuk aria-labelledby; wajib unik di halaman. */
  titleId: string;
  /** Elemen kecil di samping judul, misalnya tombol informasi atau jumlah. */
  titleAddon?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  bodyClassName?: string;
}

/** Bidang kerja bergaris tipis dengan judul. Pengganti kartu dekoratif. */
export function Panel({
  title,
  titleId,
  titleAddon,
  description,
  actions,
  className,
  bodyClassName,
  children,
  ...props
}: PanelProps) {
  return (
    <section
      aria-labelledby={titleId}
      className={cn(
        "flex min-w-0 flex-col rounded-lg border bg-card",
        className,
      )}
      {...props}
    >
      <header className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <h2
            id={titleId}
            className="text-[15px] leading-6 font-semibold tracking-[-0.01em]"
          >
            {title}
          </h2>
          {titleAddon}
          {description ? (
            <p className="ml-1 text-[13px] leading-5 text-muted-foreground">
              {description}
            </p>
          ) : null}
        </div>
        {actions ? (
          <div className="flex shrink-0 items-center gap-2">{actions}</div>
        ) : null}
      </header>
      <div className={cn("min-w-0 flex-1", bodyClassName)}>{children}</div>
    </section>
  );
}
