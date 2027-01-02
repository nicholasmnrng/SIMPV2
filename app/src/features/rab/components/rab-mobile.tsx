"use client";

import {
  ChevronRight,
  FolderPlus,
  Plus,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import type { RabTotals, RabValidation, VisibleRow } from "../calc";
import type { RabField, RabRow } from "../types";
import {
  DASH,
  displayNumber,
  FIELD_LABEL,
  formatMoney,
  formatWeight,
  type GridHandlers,
} from "./rab-grid";

/** Rupiah untuk tampilan; null (belum dapat dihitung) → "—", bukan Rp0. */
const rupiah = (v: bigint | null | undefined) =>
  v == null ? DASH : `Rp${formatMoney(v)}`;

interface Props {
  visible: readonly VisibleRow[];
  rows: readonly RabRow[];
  paths: Map<string, string>;
  totals: RabTotals;
  validation: RabValidation;
  editable: boolean;
  /** Sedang disimpan: isian terlihat tetapi belum dapat diubah. */
  locked: boolean;
  collapsed: ReadonlySet<string>;
  handlers: GridHandlers;
  detailId: string | null;
  onDetail: (id: string | null) => void;
}

/** RAB di HP: daftar bertingkat, detail dan edit per item lewat sheet. */
export function RabMobile({
  visible,
  rows,
  paths,
  totals,
  validation,
  editable,
  locked,
  collapsed,
  handlers,
  detailId,
  onDetail,
}: Props) {
  const detail = rows.find((r) => r.id === detailId) ?? null;
  return (
    <>
      <ul className="divide-y" aria-label="Daftar RAB">
        {visible.map(({ row: r, depth, hasChildren }) => {
          const path = paths.get(r.id) ?? r.code;
          const value = rupiah(totals.value.get(r.id));
          const hasError = validation.errors.has(r.id);
          if (r.kind === "kelompok") {
            const open = !collapsed.has(r.id);
            return (
              <li key={r.id} className="bg-surface-subtle">
                <div
                  className="flex min-h-12 items-center gap-1 pr-2"
                  style={{ paddingLeft: 4 + depth * 12 }}
                >
                  <button
                    type="button"
                    aria-expanded={hasChildren ? open : undefined}
                    onClick={() =>
                      hasChildren ? handlers.toggle(r.id) : onDetail(r.id)
                    }
                    className="flex min-h-12 min-w-0 flex-1 items-center gap-1.5 text-left"
                  >
                    <ChevronRight
                      aria-hidden
                      className={cn(
                        "size-4 shrink-0 text-muted-foreground transition-transform",
                        open && hasChildren && "rotate-90",
                        !hasChildren && "opacity-0",
                      )}
                    />
                    <span className="min-w-0 flex-1">
                      <span
                        className={cn(
                          "block text-sm leading-5 font-semibold",
                          hasError && "text-danger",
                        )}
                      >
                        {path} {r.description || "(tanpa uraian)"}
                      </span>
                      <span className="tabular block text-[13px] leading-5 text-muted-foreground">
                        {value} • {formatWeight(totals.weight.get(r.id))}
                      </span>
                    </span>
                  </button>
                  {editable ? (
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Ubah ${path}`}
                      onClick={() => onDetail(r.id)}
                    >
                      <ChevronRight aria-hidden />
                    </Button>
                  ) : null}
                </div>
              </li>
            );
          }
          return (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => onDetail(r.id)}
                className="flex min-h-14 w-full items-start gap-2 py-2.5 pr-3 text-left hover:bg-accent"
                style={{ paddingLeft: 26 + depth * 12 }}
              >
                <span className="min-w-0 flex-1">
                  <span
                    className={cn(
                      "block text-sm leading-5",
                      hasError && "text-danger",
                    )}
                  >
                    <span className="font-semibold">{path}</span>{" "}
                    {r.description || "(tanpa uraian)"}
                  </span>
                  <span className="tabular block text-[13px] leading-5 text-muted-foreground">
                    {displayNumber(r.volume, "volume") || "\u2014"} {r.unit} ×
                    Rp{displayNumber(r.unitPrice, "unitPrice") || "\u2014"}
                  </span>
                  <span className="tabular block text-[13px] leading-5">
                    {value} • {formatWeight(totals.weight.get(r.id))}
                  </span>
                </span>
                {hasError || validation.warnings.has(r.id) ? (
                  <TriangleAlert
                    aria-label="Perlu diperiksa"
                    className={cn(
                      "mt-0.5 size-4 shrink-0",
                      hasError ? "text-danger" : "text-warning",
                    )}
                  />
                ) : null}
                <ChevronRight
                  aria-hidden
                  className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                />
              </button>
            </li>
          );
        })}
      </ul>

      <Sheet open={detail != null} onOpenChange={(o) => !o && onDetail(null)}>
        <SheetContent
          side="bottom"
          className="max-h-[88dvh] overflow-y-auto rounded-t-xl"
        >
          {detail ? (
            <>
              <SheetHeader className="pb-0">
                <SheetTitle>
                  {paths.get(detail.id)}{" "}
                  {detail.kind === "kelompok" ? "• Kelompok" : "• Pekerjaan"}
                </SheetTitle>
                <SheetDescription>
                  {editable
                    ? "Perubahan tersimpan di draf setelah Simpan."
                    : "Kontrak aktif • hanya baca."}
                </SheetDescription>
              </SheetHeader>
              <div className="flex flex-col gap-3 px-4">
                {(detail.kind === "kelompok"
                  ? (["code", "description"] as RabField[])
                  : ([
                      "code",
                      "description",
                      "unit",
                      "volume",
                      "unitPrice",
                    ] as RabField[])
                ).map((f) => {
                  const err = validation.errors.get(detail.id)?.[f];
                  const id = `m-${detail.id}-${f}`;
                  const numeric = f === "volume" || f === "unitPrice";
                  return (
                    <div key={f}>
                      <label
                        htmlFor={id}
                        className="mb-1 block text-sm font-medium"
                      >
                        {FIELD_LABEL[f]}
                      </label>
                      {editable ? (
                        <input
                          id={id}
                          value={detail[f]}
                          readOnly={locked}
                          inputMode={numeric ? "decimal" : undefined}
                          aria-invalid={err ? true : undefined}
                          aria-describedby={err ? `${id}-galat` : undefined}
                          onChange={(e) =>
                            handlers.change(detail.id, f, e.currentTarget.value)
                          }
                          onBlur={(e) => {
                            if (numeric) {
                              const pretty = displayNumber(
                                e.currentTarget.value,
                                f,
                              );
                              if (pretty !== e.currentTarget.value)
                                handlers.change(detail.id, f, pretty);
                            }
                          }}
                          className={cn(
                            "h-11 w-full rounded-md border border-input bg-card px-3 text-base",
                            numeric && "tabular text-right",
                            err && "border-danger",
                          )}
                        />
                      ) : (
                        <p
                          id={id}
                          className={cn("text-base", numeric && "tabular")}
                        >
                          {numeric
                            ? displayNumber(detail[f], f)
                            : f === "code"
                              ? paths.get(detail.id)
                              : detail[f]}
                        </p>
                      )}
                      {err ? (
                        <p
                          id={`${id}-galat`}
                          className="mt-1 text-[13px] font-medium text-danger"
                        >
                          {err}
                        </p>
                      ) : null}
                    </div>
                  );
                })}
                <dl className="grid grid-cols-2 gap-2 rounded-md bg-surface-subtle p-3 text-sm">
                  <div>
                    <dt className="text-muted-foreground">Jumlah harga</dt>
                    <dd className="tabular font-semibold">
                      {rupiah(totals.value.get(detail.id))}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Bobot</dt>
                    <dd className="tabular font-semibold">
                      {formatWeight(totals.weight.get(detail.id))}
                    </dd>
                  </div>
                </dl>
                {validation.warnings.get(detail.id) ? (
                  <p className="text-[13px] text-warning">
                    {validation.warnings.get(detail.id)}
                  </p>
                ) : null}
                {editable && validation.errors.has(detail.id) ? (
                  <p
                    role="alert"
                    className="rounded-md bg-danger-soft px-3 py-2 text-[13px] font-medium text-danger"
                  >
                    Perbaiki isian bertanda merah. Draf tidak dapat disimpan
                    selama masih ada kesalahan.
                  </p>
                ) : null}
              </div>
              <SheetFooter className="flex-row flex-wrap gap-2">
                {editable && detail.kind === "kelompok" ? (
                  <>
                    <Button
                      variant="outline"
                      size="lg"
                      className="h-11"
                      onClick={() => handlers.addChild(detail.id, "item")}
                    >
                      <Plus aria-hidden /> Pekerjaan
                    </Button>
                    <Button
                      variant="outline"
                      size="lg"
                      className="h-11"
                      onClick={() => handlers.addChild(detail.id, "kelompok")}
                    >
                      <FolderPlus aria-hidden /> Subkelompok
                    </Button>
                  </>
                ) : null}
                {editable ? (
                  <Button
                    variant="outline"
                    size="lg"
                    className="h-11 text-danger"
                    onClick={() => handlers.remove(detail.id)}
                  >
                    <Trash2 aria-hidden /> Hapus
                  </Button>
                ) : null}
                <Button
                  size="lg"
                  className="ml-auto h-11"
                  onClick={() => onDetail(null)}
                >
                  Selesai
                </Button>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  );
}
