"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

export interface ProjectOption {
  slug: string;
  code: string;
  name: string;
}

interface ProjectSwitcherProps {
  projects: readonly ProjectOption[];
  current: string;
  /** Sub-path yang dipertahankan saat berganti proyek, mis. "/inspector". */
  pathSuffix?: string;
}

/** Satu-satunya pemilih proyek di halaman. Nama panjang dibungkus, tidak dipotong. */
export function ProjectSwitcher({
  projects,
  current,
  pathSuffix = "",
}: ProjectSwitcherProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <Select
      value={current}
      onValueChange={(slug) =>
        startTransition(() => router.push(`/proyek/${slug}${pathSuffix}`))
      }
    >
      <SelectTrigger
        aria-label="Pilih proyek"
        aria-busy={pending}
        className={cn(
          "h-auto w-full max-w-4xl items-start justify-start gap-2 rounded-md border-transparent bg-transparent py-1 pr-1 pl-1 -ml-1 text-left whitespace-normal hover:bg-accent data-[size=default]:h-auto",
          "*:data-[slot=select-value]:line-clamp-none *:data-[slot=select-value]:block",
          "[&>svg]:mt-1.5 [&>svg]:size-5 [&>svg]:opacity-100 [&>svg]:text-muted-foreground",
          pending && "opacity-70",
        )}
      >
        <SelectValue>
          <span className="block text-lg leading-6 font-semibold tracking-[-0.015em] text-foreground sm:text-xl sm:leading-7">
            {projects.find((p) => p.slug === current)?.name}
          </span>
        </SelectValue>
      </SelectTrigger>
      <SelectContent
        position="popper"
        align="start"
        className="max-w-[min(40rem,calc(100vw-2rem))]"
      >
        {projects.map((p) => (
          <SelectItem key={p.slug} value={p.slug} className="py-2">
            <span className="flex flex-col whitespace-normal">
              <span className="text-sm font-medium">{p.name}</span>
              <span className="text-[13px] text-muted-foreground">
                {p.code}
              </span>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
