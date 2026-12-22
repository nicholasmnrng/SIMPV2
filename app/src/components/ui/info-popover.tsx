"use client";

import { Info } from "lucide-react";
import type * as React from "react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

interface InfoPopoverProps {
  /** Nama hal yang dijelaskan, untuk label tombol pembaca layar. */
  subject: string;
  children: React.ReactNode;
}

/** Penjelasan singkat yang dapat dibuka dengan klik, sentuh atau keyboard. */
export function InfoPopover({ subject, children }: InfoPopoverProps) {
  return (
    <Popover>
      <PopoverTrigger
        aria-label={`Informasi ${subject}`}
        className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground pointer-coarse:size-10"
      >
        <Info aria-hidden className="size-4" />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-80 max-w-[calc(100vw-2rem)] text-sm leading-6"
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}
