"use client";

import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Activity, ItemContext } from "@/features/reports/types";
import {
  remainingAfterToday,
  todayTotals,
  volumeError,
} from "@/features/reports/validation";
import { formatQuantity } from "@/lib/format";
import { useMediaQuery } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";
import { FieldError, Label } from "./fields";
import { ItemPicker } from "./item-picker";
import { PhotoStrip } from "./photo-strip";

export interface ActivityHandlers {
  add: (code: string) => void;
  change: (id: string, patch: Partial<Activity>) => void;
  remove: (id: string) => void;
  addPhotos: (id: string, files: File[], fromCamera: boolean) => void;
  retryPhoto: (id: string, photoId: string) => void;
  removePhoto: (id: string, photoId: string) => void;
  captionPhoto: (id: string, photoId: string, caption: string) => void;
}

interface Props {
  activities: readonly Activity[];
  items: readonly ItemContext[];
  /** Mode kolaborasi: tampilkan siapa yang mencatat tiap pekerjaan. */
  showAuthor: boolean;
  editable: boolean;
  /** Batas per pekerjaan: Inspector hanya mengubah catatannya sendiri. */
  canEdit?: (a: Activity) => boolean;
  errorFor: (fieldId: string) => string | undefined;
  handlers: ActivityHandlers;
}

function Facts({ item }: { item: ItemContext }) {
  const remaining = Math.max(0, item.contractVolume - item.previousVolume);
  return (
    <dl className="grid grid-cols-3 gap-2 rounded-md bg-surface-subtle px-3 py-2 text-[13px]">
      <div>
        <dt className="text-muted-foreground">Kontrak</dt>
        <dd className="tabular font-medium">
          {formatQuantity(item.contractVolume, item.unit)}
        </dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Sampai kemarin</dt>
        <dd className="tabular font-medium">
          {formatQuantity(item.previousVolume, item.unit)}
        </dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Sisa</dt>
        <dd className="tabular font-medium">
          {formatQuantity(remaining, item.unit)}
        </dd>
      </div>
    </dl>
  );
}

function VolumeInput({
  a,
  item,
  editable,
  error,
  after,
  onChange,
  compact,
}: {
  a: Activity;
  item: ItemContext;
  editable: boolean;
  error?: string;
  /** Sisa setelah seluruh input hari ini untuk item yang sama. */
  after: number;
  onChange: (v: string) => void;
  compact?: boolean;
}) {
  const id = `act-${a.id}-volume`;
  return (
    <div>
      <Label htmlFor={id}>
        {compact ? (
          <span className="sr-only">Volume hari ini</span>
        ) : (
          "Volume hari ini"
        )}
      </Label>
      <div className="flex items-center">
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          value={a.volume}
          disabled={!editable}
          placeholder="0"
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-sisa${error ? ` ${id}-galat` : ""}`}
          onChange={(e) => onChange(e.currentTarget.value)}
          className={cn(
            "tabular h-11 w-full min-w-0 rounded-l-md border border-input bg-card px-3 disabled:bg-muted disabled:text-muted-foreground text-right text-base md:h-10",
            error && "border-danger",
          )}
        />
        <span className="flex h-11 items-center rounded-r-md border border-l-0 border-input bg-muted px-2.5 text-sm text-muted-foreground md:h-10">
          {item.unit}
        </span>
      </div>
      <p
        id={`${id}-sisa`}
        aria-live="polite"
        className={cn(
          "tabular mt-1 text-[13px] leading-5",
          after < 0 ? "font-medium text-danger" : "text-muted-foreground",
        )}
      >
        Sisa setelah hari ini {formatQuantity(after, item.unit)}
      </p>
      <FieldError id={`${id}-galat`}>{error}</FieldError>
    </div>
  );
}

export function ActivitiesSection({
  activities,
  items,
  showAuthor,
  editable: sectionEditable,
  canEdit = () => true,
  errorFor,
  handlers,
}: Props) {
  const desktop = useMediaQuery("(min-width: 768px)");
  const byCode = new Map(items.map((i) => [i.code, i]));

  // Total seluruh input hari ini per item: dasar sisa live dan validasi.
  const totals = todayTotals(activities);
  const totalOf = (code: string) => totals.get(code) ?? 0;
  const ownOf = (a: Activity) => todayTotals([a]).get(a.itemCode) ?? 0;

  const liveVolumeError = (a: Activity) =>
    volumeError(
      a.volume,
      byCode.get(a.itemCode),
      totalOf(a.itemCode) - ownOf(a),
    ) ?? errorFor(`act-${a.id}-volume`);

  const common = (a: Activity, item: ItemContext) => {
    const editable = sectionEditable && canEdit(a);
    const locId = `act-${a.id}-lokasi`;
    const descId = `act-${a.id}-uraian`;
    const locErr = errorFor(locId);
    const descErr = errorFor(descId);
    return {
      location: (
        <div>
          <Label htmlFor={locId}>Lokasi / STA</Label>
          <input
            id={locId}
            value={a.location}
            disabled={!editable}
            aria-invalid={locErr ? true : undefined}
            onChange={(e) =>
              handlers.change(a.id, { location: e.currentTarget.value })
            }
            className={cn(
              "h-11 w-full rounded-md border border-input bg-card px-3 disabled:bg-muted disabled:text-muted-foreground text-base md:h-10",
              locErr && "border-danger",
            )}
          />
          <FieldError id={`${locId}-galat`}>{locErr}</FieldError>
        </div>
      ),
      description: (
        <div>
          <Label htmlFor={descId} hint="(wajib bila tanpa volume)">
            Uraian
          </Label>
          <textarea
            id={descId}
            rows={2}
            value={a.description}
            disabled={!editable}
            aria-invalid={descErr ? true : undefined}
            onChange={(e) =>
              handlers.change(a.id, { description: e.currentTarget.value })
            }
            className={cn(
              "w-full rounded-md border border-input bg-card px-3 disabled:bg-muted disabled:text-muted-foreground py-2 text-base md:text-sm",
              descErr && "border-danger",
            )}
          />
          <FieldError id={`${descId}-galat`}>{descErr}</FieldError>
        </div>
      ),
      author: showAuthor ? (
        <p className="text-[13px] leading-5 text-muted-foreground">
          Dicatat oleh {a.author}
        </p>
      ) : null,
      photos: (
        <div>
          <PhotoStrip
            activityId={a.id}
            label={`${a.itemCode} ${item.description}`}
            photos={a.photos}
            editable={editable}
            invalid={Boolean(errorFor(`act-${a.id}-foto`))}
            onAdd={(files, fromCamera) =>
              handlers.addPhotos(a.id, files, fromCamera)
            }
            onRetry={(pid) => handlers.retryPhoto(a.id, pid)}
            onRemove={(pid) => handlers.removePhoto(a.id, pid)}
            onCaption={(pid, c) => handlers.captionPhoto(a.id, pid, c)}
          />
          <FieldError id={`act-${a.id}-foto-galat`}>
            {errorFor(`act-${a.id}-foto`)}
          </FieldError>
        </div>
      ),
      remove: editable ? (
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Hapus ${a.itemCode}`}
          onClick={() => handlers.remove(a.id)}
          className="text-muted-foreground hover:text-danger"
        >
          <Trash2 aria-hidden />
        </Button>
      ) : null,
    };
  };

  return (
    <div className="flex flex-col gap-3">
      {activities.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Belum ada pekerjaan. Cari item dari RAB, lalu isi lokasi, volume dan
          foto.
        </p>
      ) : desktop ? (
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-sm">
            <caption className="sr-only">Kegiatan dan volume pekerjaan</caption>
            <thead className="bg-surface-subtle text-left text-[13px] text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">
                  Pekerjaan
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Kontrak
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Sampai kemarin
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Sisa
                </th>
                <th scope="col" className="w-44 px-3 py-2 font-medium">
                  Hari ini
                </th>
                <th scope="col" className="w-12 px-2 py-2">
                  <span className="sr-only">Aksi</span>
                </th>
              </tr>
            </thead>
            {activities.map((a) => {
              const item = byCode.get(a.itemCode);
              if (!item) return null;
              const c = common(a, item);
              const remaining = Math.max(
                0,
                item.contractVolume - item.previousVolume,
              );
              return (
                <tbody key={a.id} className="border-t">
                  <tr>
                    <th
                      scope="row"
                      className="px-3 pt-3 text-left align-top font-normal"
                    >
                      <span className="font-semibold">{a.itemCode}</span>{" "}
                      {item.description}
                      {c.author}
                    </th>
                    <td className="tabular px-3 pt-3 text-right align-top whitespace-nowrap">
                      {formatQuantity(item.contractVolume, item.unit)}
                    </td>
                    <td className="tabular px-3 pt-3 text-right align-top whitespace-nowrap">
                      {formatQuantity(item.previousVolume, item.unit)}
                    </td>
                    <td className="tabular px-3 pt-3 text-right align-top whitespace-nowrap">
                      {formatQuantity(remaining, item.unit)}
                    </td>
                    <td className="px-3 pt-2 align-top">
                      <VolumeInput
                        a={a}
                        item={item}
                        editable={sectionEditable && canEdit(a)}
                        error={liveVolumeError(a) ?? undefined}
                        after={remainingAfterToday(item, totalOf(a.itemCode))}
                        onChange={(v) => handlers.change(a.id, { volume: v })}
                        compact
                      />
                    </td>
                    <td className="px-2 pt-2 align-top">{c.remove}</td>
                  </tr>
                  <tr>
                    <td colSpan={6} className="px-3 pt-2 pb-3">
                      <div className="grid grid-cols-[1fr_1.6fr] gap-3">
                        {c.location}
                        {c.description}
                      </div>
                      <div className="mt-3">{c.photos}</div>
                    </td>
                  </tr>
                </tbody>
              );
            })}
          </table>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {activities.map((a) => {
            const item = byCode.get(a.itemCode);
            if (!item) return null;
            const c = common(a, item);
            return (
              <li key={a.id} className="rounded-md border p-3">
                <div className="mb-2 flex items-start justify-between gap-2">
                  <div className="pt-2">
                    <p className="text-[15px] leading-5 font-semibold">
                      {a.itemCode} {item.description}
                    </p>
                    {c.author}
                  </div>
                  {c.remove}
                </div>
                <Facts item={item} />
                <div className="mt-3 flex flex-col gap-3">
                  <VolumeInput
                    a={a}
                    item={item}
                    editable={sectionEditable && canEdit(a)}
                    error={liveVolumeError(a) ?? undefined}
                    after={remainingAfterToday(item, totalOf(a.itemCode))}
                    onChange={(v) => handlers.change(a.id, { volume: v })}
                  />
                  {c.location}
                  {c.description}
                  {c.photos}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {sectionEditable ? (
        <div>
          <ItemPicker
            items={items}
            onPick={handlers.add}
            invalid={Boolean(errorFor("kegiatan-tambah"))}
          />
          <FieldError id="kegiatan-tambah-galat">
            {errorFor("kegiatan-tambah")}
          </FieldError>
        </div>
      ) : null}
    </div>
  );
}
