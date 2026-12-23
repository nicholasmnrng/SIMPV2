"use client";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { nextCode } from "@/features/rab/calc";
import { parseDecimal, PRICE_DP, VOLUME_DP } from "@/features/rab/decimal";
import type { RabRow } from "@/features/rab/types";
import { cn } from "@/lib/utils";

type Field =
  "parentId" | "code" | "description" | "unit" | "volume" | "unitPrice";

let seq = 0;

export function AddItemDialog({
  open,
  onOpenChange,
  slug,
  changeId,
  rows,
  paths,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  slug: string;
  changeId: string;
  /** Baris tampil versi baru (untuk kelompok dan kode berikutnya). */
  rows: readonly RabRow[];
  paths: Map<string, string>;
  onAdd: (row: RabRow) => void;
}) {
  const uid = useId();
  const groups = rows.filter((r) => r.kind === "kelompok");
  const [v, setV] = useState<Record<Field, string>>(() => {
    const parentId = groups.at(-1)?.id ?? "";
    return {
      parentId,
      code: parentId ? nextCode(rows, parentId, "item") : "1",
      description: "",
      unit: "",
      volume: "",
      unitPrice: "",
    };
  });
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});

  const set = (k: Field, value: string) => {
    setV((s) => ({
      ...s,
      [k]: value,
      ...(k === "parentId" ? { code: nextCode(rows, value, "item") } : {}),
    }));
    setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const submit = () => {
    const e: Partial<Record<Field, string>> = {};
    if (!v.parentId) e.parentId = "Pilih kelompok pekerjaan.";
    if (!v.code.trim()) e.code = "Kode wajib diisi.";
    else if (
      rows.some(
        (r) => r.parentId === v.parentId && r.code.trim() === v.code.trim(),
      )
    )
      e.code = `Kode ${paths.get(v.parentId) ?? ""}.${v.code.trim()} sudah dipakai.`;
    if (!v.description.trim()) e.description = "Uraian wajib diisi.";
    if (!v.unit.trim()) e.unit = "Satuan wajib diisi.";
    const vol = parseDecimal(v.volume, VOLUME_DP);
    if (!vol.ok || vol.scaled === 0n)
      e.volume = "Isi volume lebih dari 0, mis. 1.250,50.";
    const price = parseDecimal(v.unitPrice, PRICE_DP);
    if (!price.ok) e.unitPrice = "Isi harga satuan, mis. 168.000.";
    setErrors(e);
    if (Object.keys(e).length) {
      document.getElementById(`${uid}-${Object.keys(e)[0]}`)?.focus();
      return;
    }
    onAdd({
      id: `${slug}:n:${changeId.split(":").at(-1)}-${Date.now().toString(36)}${(seq++).toString(36)}`,
      parentId: v.parentId,
      kind: "item",
      code: v.code.trim(),
      description: v.description.trim(),
      unit: v.unit.trim(),
      volume: v.volume.trim(),
      unitPrice: v.unitPrice.trim(),
    });
    onOpenChange(false);
  };

  const input = (k: Field, label: string, mode?: "decimal") => (
    <div className="flex flex-col gap-1">
      <label htmlFor={`${uid}-${k}`} className="text-[13px] font-medium">
        {label}
      </label>
      <input
        id={`${uid}-${k}`}
        value={v[k]}
        inputMode={mode}
        aria-invalid={errors[k] ? true : undefined}
        aria-describedby={errors[k] ? `${uid}-${k}-err` : undefined}
        onChange={(e) => set(k, e.currentTarget.value)}
        className={cn(
          "h-10 w-full rounded-md border border-input bg-card px-2.5 text-base md:h-9 md:text-sm",
          mode && "tabular text-right",
          errors[k] && "border-danger",
        )}
      />
      {errors[k] ? (
        <p id={`${uid}-${k}-err`} className="text-[12px] text-danger">
          {errors[k]}
        </p>
      ) : null}
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogTitle>Tambah pekerjaan baru</DialogTitle>
        <DialogDescription>
          Pekerjaan baru mulai dengan realisasi 0 dan mendapat identitas baru.
          Identitas pekerjaan lama tidak berubah.
        </DialogDescription>
        <div className="grid gap-3 sm:grid-cols-[1fr_7rem]">
          <div className="flex flex-col gap-1">
            <label
              htmlFor={`${uid}-parentId`}
              className="text-[13px] font-medium"
            >
              Kelompok
            </label>
            <select
              id={`${uid}-parentId`}
              value={v.parentId}
              aria-invalid={errors.parentId ? true : undefined}
              onChange={(e) => set("parentId", e.currentTarget.value)}
              className="h-10 w-full rounded-md border border-input bg-card px-2 text-base md:h-9 md:text-sm"
            >
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {paths.get(g.id)} {g.description}
                </option>
              ))}
            </select>
          </div>
          {input("code", "Kode")}
          <div className="sm:col-span-2">
            {input("description", "Uraian pekerjaan")}
          </div>
          {input("unit", "Satuan")}
          {input("volume", "Volume", "decimal")}
          <div className="sm:col-span-2">
            {input("unitPrice", "Harga satuan (Rp)", "decimal")}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Batal
          </Button>
          <Button onClick={submit}>Tambahkan</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
