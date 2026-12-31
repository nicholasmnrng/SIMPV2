"use client";

/* eslint-disable @next/next/no-img-element -- pratinjau data URL lokal */
import {
  Camera,
  ImageIcon,
  ImagePlus,
  LoaderCircle,
  MapPin,
  MapPinOff,
  RotateCw,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ReportPhoto } from "@/features/reports/types";
import { cn } from "@/lib/utils";
import { locationText, mapHref } from "../photo-location";

interface PhotoStripProps {
  /** Wajib bila editable: penanda isian foto untuk navigasi kesalahan. */
  activityId?: string;
  label: string;
  photos: readonly ReportPhoto[];
  editable: boolean;
  invalid?: boolean;
  onAdd?: (files: File[], fromCamera: boolean) => void;
  onRetry?: (photoId: string) => void;
  onRemove?: (photoId: string) => void;
  onCaption?: (photoId: string, caption: string) => void;
}

export function Thumb({ photo }: { photo: ReportPhoto }) {
  return photo.dataUrl ? (
    <img src={photo.dataUrl} alt="" className="size-full object-cover" />
  ) : (
    <span className="flex size-full items-center justify-center bg-muted text-[#8aa0b4]">
      <ImageIcon aria-hidden className="size-6" strokeWidth={1.5} />
    </span>
  );
}

const pickerClass =
  "relative inline-flex h-11 cursor-pointer items-center gap-2 rounded-md border bg-card px-3 text-sm font-medium hover:bg-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring";

/** Foto langsung pada kartu kegiatan (LH-04). */
export function PhotoStrip({
  activityId,
  label,
  photos,
  editable,
  invalid,
  onAdd,
  onRetry,
  onRemove,
  onCaption,
}: PhotoStripProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = photos.find((p) => p.id === openId) ?? null;
  const handle =
    (fromCamera: boolean) => (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = [...(e.currentTarget.files ?? [])];
      e.currentTarget.value = "";
      if (files.length) onAdd?.(files, fromCamera);
    };
  const unlocated = photos.filter((p) => p.location === null).length;

  return (
    <div>
      <p className="mb-1.5 text-sm font-medium">
        Foto{" "}
        <span className="font-normal text-muted-foreground">
          ({photos.length})
        </span>
      </p>
      <ul className="flex flex-wrap gap-2" aria-label={`Foto ${label}`}>
        {photos.map((p) => (
          <li
            key={p.id}
            className="relative size-[72px] overflow-hidden rounded-md border lg:h-[120px] lg:w-40"
          >
            <button
              type="button"
              onClick={() => setOpenId(p.id)}
              className="block size-full"
              aria-label={`Lihat foto ${p.name}${p.status === "gagal" ? ", gagal diunggah" : p.status === "mengunggah" ? ", sedang diunggah" : ""}`}
            >
              <Thumb photo={p} />
            </button>
            {p.status === "mengunggah" ? (
              <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-foreground/45 text-white">
                <LoaderCircle aria-hidden className="size-5 animate-spin" />
              </span>
            ) : null}
            {p.status === "gagal" ? (
              <button
                type="button"
                onClick={() => onRetry?.(p.id)}
                className="absolute inset-0 flex flex-col items-center justify-center gap-0.5 bg-danger/85 text-[12px] font-medium text-white"
              >
                <RotateCw aria-hidden className="size-4" />
                Coba lagi
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {photos.some((p) => p.status === "gagal") ? (
        <p
          role="status"
          className="mt-1 flex items-center gap-1 text-[13px] text-danger"
        >
          <TriangleAlert aria-hidden className="size-3.5" />
          Foto gagal diunggah. Ketuk Coba lagi.
        </p>
      ) : photos.some((p) => p.status === "mengunggah") ? (
        <p role="status" className="mt-1 text-[13px] text-muted-foreground">
          Mengunggah foto…
        </p>
      ) : null}
      {unlocated > 0 ? (
        <p className="mt-1 flex items-start gap-1 text-[13px] text-warning">
          <MapPinOff aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          {unlocated} foto tanpa lokasi GPS.
          {editable
            ? " Izinkan akses lokasi, lalu ambil ulang dengan tombol Kamera."
            : ""}
        </p>
      ) : null}
      {editable ? (
        <div className="mt-2 flex flex-wrap gap-2">
          <label
            className={cn(pickerClass, invalid && "border-danger text-danger")}
          >
            <Camera aria-hidden className="size-4" />
            Kamera
            <input
              id={`act-${activityId}-foto`}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handle(true)}
              aria-label={`Ambil foto ${label} dengan kamera`}
              className="sr-only"
            />
          </label>
          <label className={pickerClass}>
            <ImagePlus aria-hidden className="size-4" />
            Galeri
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={handle(false)}
              aria-label={`Pilih foto ${label} dari galeri`}
              className="sr-only"
            />
          </label>
        </div>
      ) : null}

      <Dialog open={open != null} onOpenChange={(v) => !v && setOpenId(null)}>
        <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-lg">
          <DialogTitle>Foto {label}</DialogTitle>
          <DialogDescription>
            {open?.status === "terunggah"
              ? "Terunggah"
              : open?.status === "gagal"
                ? "Gagal diunggah"
                : "Sedang diunggah"}{" "}
            • {open?.name}
          </DialogDescription>
          <div className="aspect-[4/3] overflow-hidden rounded-md border">
            {open ? <Thumb photo={open} /> : null}
          </div>
          {open?.location ? (
            <p className="tabular text-sm">
              <MapPin aria-hidden className="mr-1 inline size-4" />
              {locationText(open.location)}{" "}
              <a
                href={mapHref(open.location)}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                Buka peta
              </a>
            </p>
          ) : open?.location === null ? (
            <p className="text-sm text-warning">
              <MapPinOff aria-hidden className="mr-1 inline size-4" />
              Tanpa lokasi GPS
            </p>
          ) : null}
          {open && !editable && open.caption ? (
            <p className="text-sm">{open.caption}</p>
          ) : null}
          {open && editable ? (
            <div>
              <label
                htmlFor={`cap-${open.id}`}
                className="mb-1 block text-sm font-medium"
              >
                Keterangan foto
              </label>
              <input
                id={`cap-${open.id}`}
                value={open.caption}
                onChange={(e) => onCaption?.(open.id, e.currentTarget.value)}
                placeholder="Mis. Penyambungan pipa segmen 12"
                className="h-11 w-full rounded-md border border-input bg-card px-3 text-base md:h-10"
              />
            </div>
          ) : null}
          {editable && open ? (
            <DialogFooter>
              <Button
                variant="destructive"
                onClick={() => {
                  onRemove?.(open.id);
                  setOpenId(null);
                }}
              >
                <Trash2 aria-hidden />
                Hapus foto
              </Button>
            </DialogFooter>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
