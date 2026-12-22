"use client";

import {
  ChevronDown,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  Minus,
} from "lucide-react";
import type * as React from "react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import type { SectionState } from "@/features/reports/validation";
import { cn } from "@/lib/utils";

interface FormSectionProps {
  id: string;
  index: number;
  title: string;
  state: SectionState;
  /** Tampilkan tanda kesalahan (setelah mencoba mengirim). */
  invalid?: boolean;
  summary?: React.ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
}

const STATE_LABEL: Record<SectionState, string> = {
  lengkap: "lengkap",
  belum: "belum lengkap",
  "tidak-perlu": "tidak perlu diisi",
  opsional: "opsional",
};

/** Bagian formulir yang dapat dibuka-tutup dengan indikator kelengkapan. */
export function FormSection({
  id,
  index,
  title,
  state,
  invalid,
  summary,
  open,
  onOpenChange,
  children,
}: FormSectionProps) {
  const Icon = invalid
    ? CircleAlert
    : state === "lengkap"
      ? CircleCheck
      : state === "tidak-perlu"
        ? Minus
        : CircleDashed;
  return (
    <Collapsible
      open={open}
      onOpenChange={onOpenChange}
      id={`bagian-${id}`}
      className={cn(
        "scroll-mt-20 rounded-lg border bg-card",
        invalid && "border-[#efc0c1]",
      )}
    >
      <h2>
        <CollapsibleTrigger className="flex min-h-14 w-full items-center gap-3 rounded-lg px-4 py-2.5 text-left hover:bg-surface-subtle">
          <Icon
            aria-hidden
            className={cn(
              "size-5 shrink-0",
              invalid
                ? "text-danger"
                : state === "lengkap"
                  ? "text-success"
                  : "text-muted-foreground",
            )}
          />
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] leading-6 font-semibold">
              <span className="tabular text-muted-foreground">{index}.</span>{" "}
              {title}
            </span>
            {summary ? (
              <span className="block truncate text-[13px] leading-5 text-muted-foreground">
                {summary}
              </span>
            ) : null}
          </span>
          <span className="sr-only">
            , {invalid ? "ada kesalahan" : STATE_LABEL[state]}
          </span>
          <ChevronDown
            aria-hidden
            className={cn(
              "size-5 shrink-0 text-muted-foreground transition-transform",
              open && "rotate-180",
            )}
          />
        </CollapsibleTrigger>
      </h2>
      <CollapsibleContent className="border-t px-4 pt-3 pb-4">
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}
