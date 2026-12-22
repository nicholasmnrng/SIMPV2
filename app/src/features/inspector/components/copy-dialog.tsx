"use client";

import { Copy } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import type { CopyOptions } from "@/features/reports/workflow";
import { formatDateShort } from "@/lib/format";

const OPTIONS: { key: keyof CopyOptions; label: string; hint: string }[] = [
  {
    key: "pekerjaan",
    label: "Daftar pekerjaan",
    hint: "Item, lokasi dan uraian. Volume dan foto dikosongkan.",
  },
  { key: "tenaga", label: "Tenaga kerja", hint: "Jumlah per jabatan." },
  { key: "jamKerja", label: "Jam kerja", hint: "Jam mulai dan selesai." },
  { key: "cuaca", label: "Cuaca", hint: "Kondisi per waktu." },
];

/** Salin Data Kemarin secara selektif (LH-05). */
export function CopyDialog({
  sourceDate,
  onApply,
}: {
  sourceDate: string;
  onApply: (o: CopyOptions) => void;
}) {
  const [open, setOpen] = useState(false);
  const [opts, setOpts] = useState<CopyOptions>({
    pekerjaan: true,
    tenaga: true,
    jamKerja: true,
    cuaca: false,
  });
  const any = Object.values(opts).some(Boolean);
  return (
    <>
      <Button variant="outline" size="lg" onClick={() => setOpen(true)}>
        <Copy aria-hidden />
        Salin data kemarin
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogTitle>Salin dari {formatDateShort(sourceDate)}</DialogTitle>
          <DialogDescription>
            Pilih data yang disalin. Volume, foto dan status laporan tidak ikut
            disalin.
          </DialogDescription>
          <ul className="flex flex-col">
            {OPTIONS.map((o) => (
              <li key={o.key}>
                <label className="flex min-h-12 cursor-pointer items-start gap-3 py-2">
                  <input
                    type="checkbox"
                    checked={opts[o.key]}
                    onChange={(e) =>
                      setOpts({ ...opts, [o.key]: e.currentTarget.checked })
                    }
                    className="mt-0.5 size-5 accent-[#123b58]"
                  />
                  <span>
                    <span className="block text-[15px] font-medium">
                      {o.label}
                    </span>
                    <span className="block text-[13px] text-muted-foreground">
                      {o.hint}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button variant="outline" size="lg" onClick={() => setOpen(false)}>
              Batal
            </Button>
            <Button
              size="lg"
              disabled={!any}
              onClick={() => {
                onApply(opts);
                setOpen(false);
              }}
            >
              Salin
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
