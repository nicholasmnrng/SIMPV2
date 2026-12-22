"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { ItemContext } from "@/features/reports/types";
import { formatQuantity } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Pencarian item pekerjaan berdasarkan kode atau nama (LH-03). */
export function ItemPicker({
  items,
  onPick,
  invalid,
}: {
  items: readonly ItemContext[];
  onPick: (code: string) => void;
  invalid?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id="kegiatan-tambah"
          variant="outline"
          size="lg"
          className={cn(
            "w-full sm:w-auto",
            invalid && "border-danger text-danger",
          )}
        >
          <Plus aria-hidden />
          Tambah pekerjaan
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[min(32rem,calc(100vw-1.5rem))] p-0"
      >
        <Command>
          <CommandInput
            placeholder="Cari kode atau nama pekerjaan"
            aria-label="Cari pekerjaan"
            className="text-base md:text-sm"
          />
          <CommandList className="max-h-[min(22rem,50vh)]">
            <CommandEmpty>Pekerjaan tidak ditemukan.</CommandEmpty>
            <CommandGroup>
              {items.map((it) => {
                const remaining = it.contractVolume - it.previousVolume;
                const done = remaining <= 0;
                return (
                  <CommandItem
                    key={it.code}
                    value={`${it.code} ${it.description}`}
                    disabled={done}
                    onSelect={() => {
                      onPick(it.code);
                      setOpen(false);
                    }}
                    className="min-h-12 items-start py-2"
                  >
                    <span className="w-9 shrink-0 font-semibold">
                      {it.code}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block leading-5">{it.description}</span>
                      <span className="tabular block text-[13px] text-muted-foreground">
                        {done
                          ? "Selesai"
                          : `Sisa ${formatQuantity(remaining, it.unit)}`}
                      </span>
                    </span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
