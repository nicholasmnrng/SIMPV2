"use client";
import { ArrowLeft, Plus, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import type { RabProject } from "@/features/rab/types";
import { ScheduleWorkspace } from "@/features/schedule/components/schedule-workspace";
import { useMediaQuery } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";
import {
  type ChangeLine,
  EMPTY_EDIT,
  formatPoints,
  KIND_LABEL,
} from "../engine";
import {
  durationDelta,
  formatDate,
  rupiahTotal,
  signedRupiah,
} from "../format";
import { activationStateOf, evaluateWith } from "../derive";
import { ChangeError, useChangeSource } from "../source";
import type { ContractChange, ItemEdit } from "../types";
import { AddItemDialog } from "./add-item-dialog";
import { ConflictBadge, PhaseBadge } from "./cco-workspace";
import { DocFields, validateDocValues } from "./change-form";
import {
  ChangeItemsList,
  ChangeItemsTable,
  type DisplayRow,
  type ItemActions,
  ItemSheet,
  MODE_LABEL,
  type TableMode,
} from "./change-table";
import { ComparePanel } from "./compare-panel";

type Section = "dokumen" | "pekerjaan" | "jadwal" | "perbandingan";
type Filter = "semua" | "berubah" | "bermasalah";

const SECTION_LABEL: Record<Section, string> = {
  dokumen: "Data dokumen",
  pekerjaan: "Pekerjaan",
  jadwal: "Jadwal",
  perbandingan: "Perbandingan & aktivasi",
};

function defaultSection(c: ContractChange, editable: boolean): Section {
  if (!editable) return "perbandingan";
  return c.kind === "jadwal" ? "jadwal" : "pekerjaan";
}

function hasContent(c: ContractChange): boolean {
  return (
    Object.keys(c.edits).length > 0 ||
    c.added.length > 0 ||
    [
      c.number,
      c.docDate,
      c.effectiveDate,
      c.reason,
      c.supportDoc,
      c.durationDays,
    ].some((v) => v.trim() !== "")
  );
}

export function ChangeEditor({
  id,
  onBack,
  onOpen,
}: {
  id: string;
  onBack: () => void;
  onOpen: (id: string) => void;
}) {
  const { changes } = useChangeSource();
  const change = changes.find((c) => c.id === id);
  if (!change)
    return (
      <section className="rounded-lg border bg-card px-4 py-6">
        <p className="font-semibold">Perubahan tidak ditemukan</p>
        <p className="text-sm text-muted-foreground">
          Draf mungkin sudah dibatalkan.
        </p>
        <Button variant="outline" className="mt-3" onClick={onBack}>
          <ArrowLeft aria-hidden /> Daftar perubahan
        </Button>
      </section>
    );
  return <EditorBody change={change} onBack={onBack} onOpen={onOpen} />;
}

function EditorBody({
  change,
  onBack,
  onOpen,
}: {
  change: ContractChange;
  onBack: () => void;
  onOpen: (id: string) => void;
}) {
  const source = useChangeSource();
  const { project, changes, realization, timeline, today, simulated, actions } =
    source;
  const editable =
    actions !== null && change.status === "draf" && !change.activatedAt;
  const dirty = actions?.isDirty(change.id) ?? false;
  const [busy, setBusy] = useState(false);
  const desktop = useMediaQuery("(min-width: 768px)");
  const ev = useMemo(
    () => evaluateWith(change, realization),
    [change, realization],
  );
  const [section, setSection] = useState<Section>(() =>
    defaultSection(change, editable),
  );
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<TableMode>("volume");
  const [filter, setFilter] = useState<Filter>("semua");
  const [sheetId, setSheetId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [notice, setNotice] = useState<{
    tone: "ok" | "error";
    text: string;
  } | null>(null);
  const [scheduleView, setScheduleView] = useState<"baru" | "dasar">("baru");
  const checks = useMemo(
    () =>
      activationStateOf(change, ev, {
        timeline,
        today,
        closedThrough: realization.closedThrough,
      }),
    [change, ev, timeline, today, realization],
  );

  const run = async (fn: () => Promise<void>, ok?: string) => {
    setBusy(true);
    setNotice(null);
    try {
      await fn();
      if (ok) setNotice({ tone: "ok", text: ok });
    } catch (e) {
      setNotice({
        tone: "error",
        text:
          e instanceof ChangeError
            ? e.message
            : "Belum tersimpan. Periksa koneksi, lalu coba lagi.",
      });
    } finally {
      setBusy(false);
    }
  };
  const discard = () => {
    setConfirm(false);
    void run(async () => {
      await actions?.discard(change.id);
      onBack();
    });
  };
  const setItemEdit = (itemId: string, edit: ItemEdit | null) => {
    const edits = { ...change.edits };
    if (edit) edits[itemId] = edit;
    else delete edits[itemId];
    setNotice(null);
    actions?.edit(change.id, { edits });
  };

  const itemActions: ItemActions = {
    editable,
    edits: change.edits,
    onEdit: (itemId, patch) => {
      const next: ItemEdit = {
        ...EMPTY_EDIT,
        ...change.edits[itemId],
        ...patch,
      };
      const empty = !next.add && !next.reduce && !next.price && !next.removed;
      setItemEdit(itemId, empty ? null : next);
    },
    onRemove: (l: ChangeLine) => {
      if (l.isNew)
        actions?.edit(change.id, {
          added: change.added.filter((r) => r.id !== l.id),
        });
      // CC-07: pekerjaan yang sudah bervolume tidak dapat dihapus.
      else if ((realization.recorded ?? realization.volumes).get(l.id))
        setNotice({
          tone: "error",
          text: "Pekerjaan yang sudah memiliki realisasi tidak dapat dihapus. Kurangi volume sampai batas realisasi atau catat keputusan terdokumentasi.",
        });
      else
        setItemEdit(l.id, {
          ...EMPTY_EDIT,
          ...change.edits[l.id],
          removed: true,
        });
    },
    onRestore: (l: ChangeLine) => setItemEdit(l.id, null),
  };

  // Baris tampil + kedalaman; filter mempertahankan kelompok induk.
  const rows = useMemo<DisplayRow[]>(() => {
    const byId = new Map(ev.displayRows.map((r) => [r.id, r]));
    const depthOf = (rid: string) => {
      let d = 0;
      let p = byId.get(rid)?.parentId;
      while (p && d < 20) {
        d++;
        p = byId.get(p)?.parentId;
      }
      return d;
    };
    const q = query.trim().toLowerCase();
    const match = (rid: string) => {
      const l = ev.lines.get(rid);
      if (!l) return false;
      if (filter === "berubah" && !l.changed) return false;
      if (filter === "bermasalah" && !l.conflict && !l.issues.length)
        return false;
      if (!q) return true;
      return (
        (ev.paths.get(rid) ?? "").toLowerCase().includes(q) ||
        l.row.description.toLowerCase().includes(q)
      );
    };
    const keep = new Set<string>();
    for (const r of ev.displayRows) {
      if (r.kind !== "item" || !match(r.id)) continue;
      keep.add(r.id);
      let p = r.parentId;
      while (p && !keep.has(p)) {
        keep.add(p);
        p = byId.get(p)?.parentId ?? null;
      }
    }
    return ev.displayRows
      .filter((r) => keep.has(r.id))
      .map((r) => ({ row: r, depth: depthOf(r.id) }));
  }, [ev, query, filter]);

  const docErrors = validateDocValues(change);
  const scheduleProject = (base: boolean): RabProject => ({
    ...project,
    rows: base ? change.base.rows : ev.finalRows,
    contract: {
      ...project.contract,
      ...change.base.contract,
      status: "aktif",
      version: base ? change.base.label : change.versionLabel,
    },
  });
  const sections: Section[] =
    change.kind === "jadwal"
      ? ["dokumen", "jadwal", "perbandingan"]
      : ["dokumen", "pekerjaan", "jadwal", "perbandingan"];
  const sheetLine = sheetId ? (ev.lines.get(sheetId) ?? null) : null;
  const failed = checks.filter((c) => !c.ok);

  return (
    <>
      <section
        aria-label="Dokumen perubahan"
        className="flex flex-col gap-2 rounded-lg border bg-card px-3 py-2"
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Button variant="ghost" size="sm" onClick={onBack} className="-ml-1">
            <ArrowLeft aria-hidden /> Daftar perubahan
          </Button>
          <h2 className="text-base font-semibold">
            {KIND_LABEL[change.kind]} {change.number || "(nomor belum diisi)"}
          </h2>
          <PhaseBadge change={change} all={changes} />
          <ConflictBadge count={ev.conflicts.length} />
          <span
            className="ml-auto text-[13px] text-muted-foreground"
            data-testid="status-draf"
          >
            {editable
              ? dirty
                ? "Ada perubahan belum tersimpan"
                : "Draf tersimpan • kontrak aktif tidak berubah"
              : "Hanya baca"}
          </span>
        </div>
        <p className="tabular text-[13px] text-muted-foreground">
          Dasar {change.base.label} → {change.versionLabel} • Berlaku{" "}
          {formatDate(change.effectiveDate)} • Nilai kontrak{" "}
          {rupiahTotal(ev.totalBase)} → {rupiahTotal(ev.totalNew)} (
          {signedRupiah(ev.deltaTotal, 14)}) • Durasi{" "}
          {durationDelta(ev.durationBase, ev.durationNew)}
        </p>
        <div
          role="tablist"
          aria-label="Bagian perubahan"
          className="flex gap-1 overflow-x-auto"
        >
          {sections.map((s) => (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={section === s}
              onClick={() => setSection(s)}
              className={cn(
                "min-h-9 rounded-md px-3 text-[13px] font-medium whitespace-nowrap pointer-coarse:min-h-11",
                section === s
                  ? "bg-secondary text-foreground"
                  : "text-muted-foreground hover:bg-muted",
              )}
            >
              {SECTION_LABEL[s]}
              {s === "pekerjaan" && ev.affected ? ` (${ev.affected})` : ""}
              {s === "perbandingan" && failed.length && !change.activatedAt
                ? ` • ${failed.length} syarat`
                : ""}
            </button>
          ))}
        </div>
      </section>

      {notice ? (
        <p
          role={notice.tone === "error" ? "alert" : "status"}
          className={cn(
            "rounded-md border px-3 py-2 text-[13px]",
            notice.tone === "error"
              ? "border-danger/40 bg-danger-soft text-danger"
              : "border-[#b7dccb] bg-success-soft text-success",
          )}
        >
          {notice.text}
        </p>
      ) : null}

      {section === "dokumen" ? (
        <section
          aria-label="Data dokumen"
          className="rounded-lg border bg-card p-3 sm:p-4"
        >
          <DocFields
            kind={change.kind}
            readOnly={!editable}
            errors={docErrors}
            values={{
              number: change.number,
              docDate: change.docDate,
              effectiveDate: change.effectiveDate,
              reason: change.reason,
              supportDoc: change.supportDoc,
              durationDays: change.durationDays,
              ...(change.kind !== "cco"
                ? {
                    approvalDoc: change.approvalDoc,
                    ...(simulated
                      ? {}
                      : { officialValue: change.officialValue }),
                  }
                : {}),
            }}
            files={source.files?.(change, editable)}
            onChange={(p) => {
              setNotice(null);
              actions?.edit(change.id, p);
            }}
          />
        </section>
      ) : null}

      {section === "pekerjaan" ? (
        <section
          aria-label="Tabel perubahan pekerjaan"
          className="flex min-w-0 flex-col rounded-lg border bg-card"
        >
          <div className="flex flex-wrap items-center gap-2 border-b px-2 py-1.5 sm:px-3">
            <div className="relative min-w-[9rem] flex-1 sm:max-w-[16rem]">
              <Search
                aria-hidden
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.currentTarget.value)}
                placeholder="Cari kode atau uraian"
                aria-label="Cari pekerjaan berdasarkan kode atau uraian"
                className="h-10 w-full rounded-md border border-input bg-card pr-2 pl-8 text-base md:h-9 md:text-sm"
              />
            </div>
            <div
              role="radiogroup"
              aria-label="Tampilan tabel"
              className="inline-flex rounded-md border bg-muted p-0.5"
            >
              {(Object.keys(MODE_LABEL) as TableMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={mode === m}
                  onClick={() => setMode(m)}
                  className={cn(
                    "min-h-8 rounded px-2.5 text-[13px] font-medium pointer-coarse:min-h-10",
                    mode === m ? "bg-card shadow-sm" : "text-muted-foreground",
                  )}
                >
                  {MODE_LABEL[m]}
                </button>
              ))}
            </div>
            <select
              aria-label="Filter pekerjaan"
              value={filter}
              onChange={(e) => setFilter(e.currentTarget.value as Filter)}
              className="h-10 rounded-md border border-input bg-card px-2 text-base md:h-9 md:text-sm"
            >
              <option value="semua">Semua pekerjaan</option>
              <option value="berubah">Yang berubah ({ev.affected})</option>
              <option value="bermasalah">
                Bermasalah (
                {ev.conflicts.length +
                  [...ev.lines.values()].filter(
                    (l) => l.issues.length && !l.conflict,
                  ).length}
                )
              </option>
            </select>
            {editable ? (
              <div className="flex flex-wrap gap-2 md:ml-auto">
                {actions.importTool(change)}
                <Button variant="outline" onClick={() => setAddOpen(true)}>
                  <Plus aria-hidden /> Tambah pekerjaan
                </Button>
              </div>
            ) : null}
          </div>
          <p
            data-testid="ringkasan-perubahan"
            className="tabular flex flex-wrap gap-x-3 gap-y-0.5 border-b px-3 py-1.5 text-[13px]"
          >
            <span>
              Nilai kontrak {rupiahTotal(ev.totalBase)} →{" "}
              <strong>{rupiahTotal(ev.totalNew)}</strong> (
              {signedRupiah(ev.deltaTotal, 14)}; {formatPoints(ev.deltaPct, 2)}
              %)
            </span>
            <span>{ev.affected} pekerjaan terdampak</span>
            {ev.conflicts.length ? (
              <span className="font-medium text-danger">
                {ev.conflicts.length} konflik realisasi
              </span>
            ) : null}
          </p>
          {rows.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">
              {filter === "semua"
                ? "Tidak ada kode atau uraian yang cocok."
                : filter === "berubah"
                  ? "Belum ada pekerjaan yang berubah."
                  : "Tidak ada pekerjaan bermasalah."}
            </p>
          ) : desktop ? (
            <ChangeItemsTable
              rows={rows}
              ev={ev}
              mode={mode}
              actions={itemActions}
            />
          ) : (
            <ChangeItemsList rows={rows} ev={ev} onOpen={setSheetId} />
          )}
          <ItemSheet
            line={sheetLine}
            path={sheetId ? (ev.paths.get(sheetId) ?? "") : ""}
            actions={itemActions}
            onClose={() => setSheetId(null)}
          />
          {addOpen && actions ? (
            <AddItemDialog
              open
              onOpenChange={setAddOpen}
              newId={actions.newItemId}
              rows={ev.displayRows}
              paths={ev.paths}
              onAdd={(row) => {
                actions.edit(change.id, { added: [...change.added, row] });
                setNotice({
                  tone: "ok",
                  text: `Pekerjaan ${row.description} ditambahkan. Isi jadwalnya di bagian Jadwal.`,
                });
              }}
            />
          ) : null}
        </section>
      ) : null}

      {section === "jadwal" ? (
        <>
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <p className="text-muted-foreground">
              {editable
                ? "Jadwal versi baru disimpan terpisah. Jadwal kontrak aktif tidak berubah."
                : "Versi jadwal tercatat • hanya baca."}
            </p>
            <div
              role="radiogroup"
              aria-label="Versi jadwal"
              className="inline-flex rounded-md border bg-muted p-0.5 sm:ml-auto"
            >
              {(["baru", "dasar"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={scheduleView === v}
                  onClick={() => setScheduleView(v)}
                  className={cn(
                    "min-h-8 rounded px-2.5 font-medium pointer-coarse:min-h-10",
                    scheduleView === v
                      ? "bg-card shadow-sm"
                      : "text-muted-foreground",
                  )}
                >
                  {v === "baru"
                    ? `Jadwal ${change.versionLabel}`
                    : `Jadwal dasar ${change.base.label}`}
                </button>
              ))}
            </div>
          </div>
          <ScheduleWorkspace
            key={`${scheduleView}-${change.id}`}
            project={scheduleProject(scheduleView === "dasar")}
            rabRows={scheduleView === "dasar" ? change.base.rows : ev.finalRows}
            onOpenCco={() => undefined}
            {...source.schedule(change, ev, scheduleView === "dasar")}
          />
        </>
      ) : null}

      {section === "perbandingan" ? (
        <ComparePanel change={change} ev={ev} checks={checks} />
      ) : null}

      <div
        role="group"
        aria-label="Tindakan perubahan"
        className="flex flex-wrap items-center gap-2 rounded-lg border bg-card px-3 py-2"
      >
        {!actions ? (
          <p className="text-[13px] text-muted-foreground">
            {simulated
              ? "Contoh hanya baca. Pembuatan, pencatatan dan aktivasi perubahan belum tersedia pada prototipe ini."
              : "Hanya baca. Perubahan kontrak dikerjakan Team Leader proyek ini."}
          </p>
        ) : editable ? (
          <>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={() =>
                hasContent(change) ? setConfirm(true) : discard()
              }
            >
              Batalkan draf
            </Button>
            <Button
              variant="outline"
              className="ml-auto"
              disabled={busy || !dirty}
              onClick={() =>
                void run(() => actions.save(change.id), "Draf tersimpan.")
              }
            >
              {busy ? "Menyimpan…" : "Simpan draf"}
            </Button>
            <Button
              disabled={busy}
              onClick={() =>
                void run(
                  () => actions.record(change.id),
                  change.kind === "cco"
                    ? "Usulan CCO tercatat. Kontrak aktif tidak berubah."
                    : "Pengesahan tercatat. Periksa syarat aktivasi.",
                )
              }
            >
              {change.kind === "cco"
                ? "Catat sebagai usulan"
                : "Catat pengesahan"}
            </Button>
          </>
        ) : change.kind === "cco" && change.status === "usulan" ? (
          <Button
            className="ml-auto"
            disabled={busy}
            onClick={() =>
              void run(async () => onOpen(await actions.toAddendum(change.id)))
            }
          >
            Catat addendum dari usulan
          </Button>
        ) : change.status === "disahkan" && !change.activatedAt ? (
          <>
            <p id="aktivasi-info" className="text-[13px] text-muted-foreground">
              {failed.length
                ? `Aktivasi ditahan: ${failed.length} syarat belum terpenuhi (lihat Perbandingan & aktivasi).`
                : change.effectiveDate > today
                  ? `Siap diaktivasi. Berlaku mulai ${formatDate(change.effectiveDate)}; versi saat ini tetap berlaku sampai tanggal itu.`
                  : "Siap diaktivasi."}
            </p>
            <Button
              className="ml-auto"
              disabled={busy || failed.length > 0}
              aria-describedby="aktivasi-info"
              onClick={() =>
                void run(
                  () => actions.activate(change.id),
                  `${change.versionLabel} diaktifkan. Versi lama tersimpan sebagai riwayat hanya baca.`,
                )
              }
            >
              Aktifkan versi baru
            </Button>
          </>
        ) : (
          <p className="text-[13px] text-muted-foreground">
            {change.activatedAt
              ? `Diaktifkan • berlaku mulai ${formatDate(change.effectiveDate)}. Dokumen hanya baca.`
              : "Dokumen tercatat • hanya baca."}
          </p>
        )}
      </div>

      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent className="sm:max-w-md">
          <DialogTitle>Batalkan draf perubahan?</DialogTitle>
          <DialogDescription>
            Draf {change.number || change.versionLabel} beserta isian pekerjaan
            dan jadwalnya dihapus. Kontrak aktif tidak berubah.
          </DialogDescription>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(false)}>
              Kembali ke draf
            </Button>
            <Button variant="destructive" disabled={busy} onClick={discard}>
              Batalkan draf
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
