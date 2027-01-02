"use client";

import {
  CalendarRange,
  ChevronsDownUp,
  ChevronsUpDown,
  CircleAlert,
  FileDiff,
  FileUp,
  FolderPlus,
  Lock,
  Maximize2,
  Minimize2,
  Plus,
  Search,
  Undo2,
} from "lucide-react";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { StatusBadge } from "@/components/ui/status-badge";
import { ProjectSwitcher } from "@/features/dashboard/components/project-switcher";
import { useHydrated } from "@/features/reports/store";
import { SimulatedCcoWorkspace } from "@/features/cco/components/cco-workspace";
import { ScheduleWorkspace } from "@/features/schedule/components/schedule-workspace";
import { useMediaQuery } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";
import { registerUnsaved } from "@/shared/unsaved";
import {
  ancestorIds,
  codePaths,
  computeRab,
  errorCells,
  insertChild,
  nextCode,
  removeSubtree,
  subtreeIds,
  validateRab,
  visibleRows,
} from "../calc";
import { findRabProject, RAB_PROJECTS } from "../data";
import { RabSaveError, saveRabDraft, useSavedRabRows } from "../store";
import type { RabField, RabProject, RabRow } from "../types";
import { ContractValueStat, contractLines } from "./contract-breakdown";
import { ImportDialog } from "./import-dialog";
import {
  EDIT_COLUMNS,
  formatMoney,
  formatWeight,
  type GridHandlers,
  RabGrid,
} from "./rab-grid";
import { RabMobile } from "./rab-mobile";

type Tab = "rab" | "jadwal" | "cco";
const TABS: { id: Tab; label: string; icon: typeof Lock }[] = [
  { id: "rab", label: "RAB", icon: FileDiff },
  { id: "jadwal", label: "Time Schedule", icon: CalendarRange },
  { id: "cco", label: "CCO & Addendum", icon: FileDiff },
];

/** Perubahan belum disimpan per proyek (memori sesi), agar berganti proyek tidak mencampur atau menghilangkan data. */
const pendingEdits = new Map<string, RabRow[]>();
registerUnsaved({
  isDirty: () => pendingEdits.size > 0,
  survivesNavigation: true,
});

/** Buang perubahan belum disimpan (mis. setelah impor mengganti RAB tersimpan). */
export function discardPendingRab(slug: string): void {
  pendingEdits.delete(slug);
}

let seq = 0;
const newId = (slug: string) =>
  `${slug}:n:${Date.now().toString(36)}${(seq++).toString(36)}`;

export function RabWorkspace({ slug }: { slug: string }) {
  const project = findRabProject(slug);
  const hydrated = useHydrated();
  const saved = useSavedRabRows(slug);
  const [tab, setTab] = useState<Tab>("rab");
  if (!project || !saved) return null;
  const options = RAB_PROJECTS.map(({ slug: s, code, name }) => ({
    slug: s,
    code,
    name,
  }));
  const draft = project.contract.status === "draf";

  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      <div className="flex flex-col gap-1">
        <ProjectSwitcher projects={options} current={slug} pathSuffix="/rab" />
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
          <span>{project.code}</span>
          <span aria-hidden>•</span>
          <span>
            Versi kontrak:{" "}
            <span className="font-medium text-foreground">
              {project.contract.version}
            </span>
          </span>
          {draft ? (
            <StatusBadge tone="info">Draf • dapat diubah</StatusBadge>
          ) : (
            <StatusBadge tone="success" icon={Lock}>
              Aktif • hanya baca
            </StatusBadge>
          )}
        </div>
      </div>

      <div
        role="tablist"
        aria-label="RAB dan jadwal"
        className="flex gap-1 overflow-x-auto border-b"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            id={`tab-${t.id}`}
            role="tab"
            type="button"
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => setTab(t.id)}
            onKeyDown={(e) => {
              if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
              const i = TABS.findIndex((x) => x.id === tab);
              const next =
                TABS[
                  (i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) %
                    TABS.length
                ]!;
              setTab(next.id);
              document.getElementById(`tab-${next.id}`)?.focus();
            }}
            className={cn(
              "-mb-px min-h-11 border-b-2 px-3 text-sm font-medium whitespace-nowrap",
              tab === t.id
                ? "border-brand text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div
        id={`panel-${tab}`}
        role="tabpanel"
        aria-labelledby={`tab-${tab}`}
        className="flex flex-col gap-3 sm:gap-4"
      >
        {tab === "rab" ? (
          hydrated ? (
            <RabEditor
              key={slug}
              project={project}
              saved={saved}
              onOpenCco={() => setTab("cco")}
            />
          ) : (
            <p className="py-10 text-center text-sm text-muted-foreground">
              Memuat RAB…
            </p>
          )
        ) : tab === "jadwal" ? (
          hydrated ? (
            <ScheduleWorkspace
              key={slug}
              project={project}
              rabRows={saved}
              onOpenCco={() => setTab("cco")}
            />
          ) : (
            <p className="py-10 text-center text-sm text-muted-foreground">
              Memuat jadwal…
            </p>
          )
        ) : hydrated ? (
          <SimulatedCcoWorkspace
            key={slug}
            project={project}
            rows={saved}
            onOpenRab={() => setTab("rab")}
          />
        ) : (
          <p className="py-10 text-center text-sm text-muted-foreground">
            Memuat CCO & Addendum…
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * Penyimpanan database (T04). Tanpa ini editor memakai draf simulasi lokal T01.
 * Hasil simpan/impor memuat ulang data server; pemanggil memasang ulang editor.
 */
export interface RabPersistence {
  /** Hak ubah dari server (Admin/TL dan proyek draf). */
  editable: boolean;
  save: (rows: RabRow[]) => Promise<{ ok: boolean; message: string }>;
  importDialog: (p: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    dirty: boolean;
  }) => ReactNode;
  /** Pesan awal (mis. hasil simpan sebelum editor dipasang ulang). */
  initialNotice?: string;
  /** Keterangan pengganti saat hanya baca. */
  lockedNote?: ReactNode;
}

export function RabEditor({
  project,
  saved,
  onOpenCco,
  persistence,
}: {
  project: RabProject;
  saved: RabRow[];
  onOpenCco?: () => void;
  persistence?: RabPersistence;
}) {
  const slug = project.slug;
  const editable = persistence
    ? persistence.editable
    : project.contract.status === "draf";
  const desktop = useMediaQuery("(min-width: 768px)");
  const [rows, setRowsState] = useState<RabRow[]>(
    () => pendingEdits.get(slug) ?? saved,
  );
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [full, setFull] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [focusedCell, setFocusedCell] = useState<{
    id: string;
    field: RabField;
  } | null>(null);
  const [notice, setNotice] = useState(persistence?.initialNotice ?? "");
  // Tertunda sampai data tersimpan terpasang, bukan hanya sampai server menjawab.
  // Selama itu tabel terkunci: ketikan baru akan hilang saat editor dipasang ulang.
  const [saving, startSaving] = useTransition();
  // Permintaan fokus setelah render berikutnya (baris baru / isian bermasalah).
  const pendingFocus = useRef<{ id: string; field: RabField } | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const setFocusReq = (req: { id: string; field: RabField }) => {
    pendingFocus.current = req;
    setFocusTick((t) => t + 1);
  };
  const activeRow = useRef<string | null>(null);
  const lastError = useRef<{ id: string; field: RabField } | null>(null);
  const statusId = useId();

  const setRows = useCallback(
    (next: RabRow[] | ((r: RabRow[]) => RabRow[])) => {
      if (saving) return;
      setRowsState((prev) => {
        const value = typeof next === "function" ? next(prev) : next;
        pendingEdits.set(slug, value);
        return value;
      });
    },
    [slug, saving],
  );

  const paths = useMemo(() => codePaths(rows), [rows]);
  const totals = useMemo(
    () => computeRab(rows, project.contract),
    [rows, project.contract],
  );
  const validation = useMemo(() => validateRab(rows), [rows]);
  const lines = useMemo(
    () => contractLines(totals, project.contract),
    [totals, project.contract],
  );
  const visible = useMemo(
    () => visibleRows(rows, collapsed, query, paths),
    [rows, collapsed, query, paths],
  );
  const dirty = useMemo(
    () => JSON.stringify(rows) !== JSON.stringify(saved),
    [rows, saved],
  );

  // Isian yang sudah kembali sama dengan data tersimpan tidak perlu dijaga.
  useEffect(() => {
    if (!dirty) pendingEdits.delete(slug);
  }, [dirty, slug]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("[role=dialog]"))
        setFull(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [full]);

  useEffect(() => {
    const req = pendingFocus.current;
    if (!req) return;
    const el = document.querySelector<HTMLInputElement>(
      `[data-row-id="${CSS.escape(req.id)}"][data-field="${req.field}"]`,
    );
    if (!el) return;
    pendingFocus.current = null;
    el.scrollIntoView({ block: "nearest" });
    el.focus();
    el.select();
  }, [focusTick, visible]);

  const add = (parentId: string | null, kind: "kelompok" | "item") => {
    const row: RabRow = {
      id: newId(slug),
      parentId,
      kind,
      code: nextCode(rows, parentId, kind),
      description: "",
      unit: "",
      volume: "",
      unitPrice: "",
    };
    setRows((r) => insertChild(r, row));
    if (parentId)
      setCollapsed((c) => {
        const n = new Set(c);
        n.delete(parentId);
        return n;
      });
    setQuery("");
    if (desktop) setFocusReq({ id: row.id, field: "description" });
    else setDetailId(row.id);
  };

  const targetGroup = (): string | null => {
    const byId = new Map(rows.map((r) => [r.id, r]));
    const a = activeRow.current ? byId.get(activeRow.current) : undefined;
    if (a) return a.kind === "kelompok" ? a.id : a.parentId;
    return [...rows].reverse().find((r) => r.kind === "kelompok")?.id ?? null;
  };

  const handlers: GridHandlers = {
    change: (id, field, value) =>
      setRows((r) =>
        r.map((x) => (x.id === id ? { ...x, [field]: value } : x)),
      ),
    paste: (rowIndex, field, matrix) => {
      const start = EDIT_COLUMNS.indexOf(field);
      {
        let next = [...rows];
        const targets = visible.map((v) => v.row.id);
        let lastParent = visible[rowIndex]?.row.parentId ?? null;
        let cells = 0;
        matrix.forEach((values, r) => {
          let id = targets[rowIndex + r];
          // Baris sumber item tidak menimpa baris kelompok: buat item baru di kelompok yang sama.
          const startKind = visible[rowIndex]?.row.kind;
          const kindAt = id ? next.find((x) => x.id === id)?.kind : undefined;
          if (r > 0 && startKind === "item" && kindAt === "kelompok")
            id = undefined;
          if (!id) {
            const row: RabRow = {
              id: newId(slug),
              parentId: lastParent,
              kind: "item",
              code: nextCode(next, lastParent, "item"),
              description: "",
              unit: "",
              volume: "",
              unitPrice: "",
            };
            next = insertChild(next, row);
            id = row.id;
          }
          const idx = next.findIndex((x) => x.id === id);
          const target = next[idx]!;
          lastParent = target.kind === "kelompok" ? target.id : target.parentId;
          const patch: Partial<RabRow> = {};
          values.forEach((v, c) => {
            const f = EDIT_COLUMNS[start + c];
            if (
              !f ||
              (target.kind === "kelompok" &&
                f !== "code" &&
                f !== "description")
            )
              return;
            patch[f] = v.trim();
            cells++;
          });
          next[idx] = { ...target, ...patch };
        });
        setRows(next);
        setNotice(`${cells} sel ditempel dari clipboard.`);
      }
    },
    toggle: (id) =>
      setCollapsed((c) => {
        const n = new Set(c);
        if (n.has(id)) n.delete(id);
        else n.add(id);
        return n;
      }),
    addChild: (parentId, kind) => add(parentId, kind),
    remove: (id) => setConfirmId(id),
    focusRow: (id) => {
      activeRow.current = id;
    },
  };

  const save = () => {
    // Penyimpanan diblokir selama ada kesalahan (store dan server juga menolak).
    if (validation.errorCount > 0) {
      setNotice(
        `Belum tersimpan: ${validation.errorCount} isian perlu diperbaiki.`,
      );
      return;
    }
    if (persistence) {
      setNotice("Menyimpan…");
      startSaving(async () => {
        const result = await persistence.save(rows);
        // Gagal (termasuk revisi usang): isian tetap di editor.
        if (result.ok) pendingEdits.delete(slug);
        startSaving(() => setNotice(result.message));
      });
      return;
    }
    try {
      saveRabDraft(slug, rows);
      pendingEdits.delete(slug);
      const at = new Intl.DateTimeFormat("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date());
      setNotice(`Draf tersimpan pukul ${at}.`);
    } catch (e) {
      setNotice(
        e instanceof RabSaveError ? e.message : "Belum tersimpan. Coba lagi.",
      );
    }
  };

  const cancel = () => {
    pendingEdits.delete(slug);
    setRowsState(saved);
    setNotice("Perubahan dibatalkan.");
  };

  /**
   * Menuju sel bermasalah berikutnya (berputar) dalam urutan tampil. Hanya
   * leluhurnya yang dibuka; pencarian tetap dipertahankan bila sel termasuk
   * hasil, selain itu dikosongkan agar sel dapat ditemukan.
   */
  const nextError = () => {
    const cells = errorCells(rows, validation);
    if (!cells.length) return;
    const order = new Map(rows.map((r, i) => [r.id, i]));
    const cur = focusedCell ?? lastError.current;
    const rank = (c: { id: string; field: RabField }) =>
      (order.get(c.id) ?? 0) * 10 + EDIT_COLUMNS.indexOf(c.field);
    const target = (cur && cells.find((c) => rank(c) > rank(cur))) ?? cells[0]!;
    lastError.current = target;
    const ancestors = ancestorIds(rows, target.id);
    setCollapsed((c) => {
      if (!ancestors.some((a) => c.has(a))) return c;
      const n = new Set(c);
      ancestors.forEach((a) => n.delete(a));
      return n;
    });
    if (query.trim()) {
      const hits = visibleRows(rows, new Set(), query, paths);
      if (!hits.some((v) => v.row.id === target.id)) {
        setQuery("");
        setNotice("Pencarian dikosongkan untuk menampilkan isian bermasalah.");
      }
    }
    if (desktop) setFocusReq(target);
    else setDetailId(target.id);
  };

  const cellError = focusedCell
    ? validation.errors.get(focusedCell.id)?.[focusedCell.field]
    : undefined;
  const cellMessage = focusedCell
    ? (cellError ?? validation.warnings.get(focusedCell.id) ?? null)
    : null;

  const confirmRow = rows.find((r) => r.id === confirmId);
  const confirmCount = confirmId ? subtreeIds(rows, confirmId).size - 1 : 0;
  const groupIds = rows.filter((r) => r.kind === "kelompok").map((r) => r.id);

  const invalidHint = `Sementara • ${totals.invalidItems} item belum dapat dihitung`;
  const statCards: [string, string, string, boolean][] = [
    [
      "Nilai pekerjaan",
      `Rp${formatMoney(totals.work)}`,
      totals.complete ? "Jumlah seluruh item" : invalidHint,
      !totals.complete,
    ],
    [
      "Jumlah item",
      `${totals.itemCount}`,
      `${totals.groupCount} kelompok`,
      false,
    ],
    [
      "Total bobot",
      formatWeight(totals.weightSum),
      !totals.complete
        ? "Belum valid • perbaiki isian volume dan harga"
        : totals.work === 0n
          ? "Belum dapat dihitung • nilai pekerjaan nol"
          : "Dari nilai item sebelum pajak",
      totals.weightSum == null,
    ],
  ];
  const card = (
    [k, v, hint, provisional]: (typeof statCards)[number],
    className?: string,
  ) => (
    <div
      key={k}
      className={cn("min-w-0 bg-card px-3 py-2.5 sm:px-4", className)}
    >
      <dt className="text-[13px] text-muted-foreground">{k}</dt>
      <dd
        className={cn(
          "tabular truncate text-base font-semibold sm:text-lg",
          provisional && "text-muted-foreground",
        )}
        title={v}
      >
        {v}
      </dd>
      <dd
        className={cn(
          "text-[12px] leading-4",
          provisional ? "font-medium text-warning" : "text-muted-foreground",
        )}
      >
        {hint}
      </dd>
    </div>
  );
  const stats = (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border lg:grid-cols-4">
      {/* Nilai rupiah penuh tidak dipotong di HP: satu kolom penuh. */}
      {card(statCards[0]!, "col-span-2 sm:col-span-1")}
      <div className="col-span-2 grid sm:col-span-1">
        <dt className="sr-only">Nilai kontrak</dt>
        <dd className="grid">
          <ContractValueStat
            totals={totals}
            contract={project.contract}
            desktop={desktop}
          />
        </dd>
      </div>
      {card(statCards[1]!)}
      {card(statCards[2]!)}
    </dl>
  );

  return (
    <>
      <section aria-label="Ringkasan RAB" className="flex flex-col gap-3">
        {stats}
        {/* Kontrak aktif tidak memiliki tindakan ubah: tombol tidak ditampilkan sama sekali. */}
        {editable ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="lg"
              onClick={() => setImportOpen(true)}
            >
              <FileUp aria-hidden /> Import Excel
            </Button>
            <Button
              variant="outline"
              size="lg"
              onClick={() => add(null, "kelompok")}
            >
              <FolderPlus aria-hidden /> Tambah kelompok
            </Button>
            <Button size="lg" onClick={() => add(targetGroup(), "item")}>
              <Plus aria-hidden /> Tambah pekerjaan
            </Button>
          </div>
        ) : (
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border bg-surface-subtle px-3 py-2 text-sm">
            <Lock aria-hidden className="size-4 text-muted-foreground" />
            {persistence?.lockedNote ?? (
              <>
                RAB kontrak aktif hanya dapat dibaca. Perubahan dilakukan
                melalui CCO atau addendum.
                {onOpenCco ? (
                  <button
                    type="button"
                    onClick={onOpenCco}
                    className="font-medium text-primary underline-offset-4 hover:underline"
                  >
                    Buka CCO & Addendum
                  </button>
                ) : null}
              </>
            )}
          </p>
        )}
      </section>

      <section
        aria-label="Tabel RAB"
        className={cn(
          "flex min-w-0 flex-col rounded-lg border bg-card",
          full &&
            "fixed inset-0 z-50 rounded-none border-0 bg-background p-2 sm:p-3",
        )}
      >
        <div className="flex flex-wrap items-center gap-2 border-b px-2 py-2 sm:px-3">
          <div className="relative min-w-[12rem] flex-1 sm:max-w-xs">
            <Search
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.currentTarget.value)}
              placeholder="Cari kode atau uraian"
              aria-label="Cari kode atau uraian"
              className="h-10 w-full rounded-md border border-input bg-card pr-2 pl-8 text-base md:h-9 md:text-sm"
            />
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Buka semua kelompok"
            title="Buka semua"
            onClick={() => setCollapsed(new Set())}
          >
            <ChevronsUpDown aria-hidden />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Tutup semua kelompok"
            title="Tutup semua"
            onClick={() => setCollapsed(new Set(groupIds))}
          >
            <ChevronsDownUp aria-hidden />
          </Button>
          {desktop ? (
            <Button
              variant="ghost"
              size="icon"
              aria-pressed={full}
              aria-label={full ? "Keluar layar penuh" : "Layar penuh"}
              title={full ? "Keluar layar penuh (Esc)" : "Layar penuh"}
              onClick={() => setFull((f) => !f)}
            >
              {full ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}
            </Button>
          ) : null}
          {validation.errorCount > 0 ? (
            <button
              type="button"
              onClick={nextError}
              title="Menuju isian bermasalah berikutnya"
              className="inline-flex min-h-9 items-center gap-1 rounded-md px-2 text-sm font-medium text-danger hover:bg-danger-soft"
            >
              <CircleAlert aria-hidden className="size-4" />
              {validation.errorCount} isian perlu diperbaiki
            </button>
          ) : null}
          {editable ? (
            <div className="ml-auto flex items-center gap-2">
              <span className="text-[13px] text-muted-foreground">
                {dirty
                  ? "Ada perubahan belum disimpan"
                  : "Semua perubahan tersimpan"}
              </span>
              <Button
                variant="outline"
                disabled={!dirty || saving}
                onClick={cancel}
              >
                <Undo2 aria-hidden /> Batalkan
              </Button>
              <Button
                disabled={!dirty || saving || validation.errorCount > 0}
                title={
                  validation.errorCount > 0
                    ? "Perbaiki isian bermasalah sebelum menyimpan"
                    : undefined
                }
                onClick={save}
              >
                {saving ? "Menyimpan…" : "Simpan"}
              </Button>
            </div>
          ) : null}
        </div>

        {desktop ? (
          <div
            data-rab-scroller
            // Tanpa isian, tabel tetap dapat digulir dengan keyboard.
            tabIndex={editable ? undefined : 0}
            className={cn(
              "overflow-auto overscroll-contain",
              full ? "min-h-0 flex-1" : "max-h-[max(26rem,calc(100dvh-15rem))]",
            )}
          >
            {visible.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                Tidak ada kode atau uraian yang cocok.
              </p>
            ) : (
              <RabGrid
                visible={visible}
                paths={paths}
                totals={totals}
                validation={validation}
                lines={lines}
                editable={editable}
                locked={saving}
                collapsed={collapsed}
                handlers={handlers}
                statusId={statusId}
                onCellFocus={(id, field) => setFocusedCell({ id, field })}
              />
            )}
          </div>
        ) : (
          <RabMobile
            visible={visible}
            rows={rows}
            paths={paths}
            totals={totals}
            validation={validation}
            editable={editable}
            locked={saving}
            collapsed={collapsed}
            handlers={handlers}
            detailId={detailId}
            onDetail={setDetailId}
          />
        )}

        <div className="flex min-h-9 flex-wrap items-center gap-x-4 gap-y-1 border-t px-3 py-1.5 text-[13px]">
          <p
            id={statusId}
            aria-live="polite"
            className={cn(
              "min-w-0 flex-1",
              cellError
                ? "text-danger"
                : cellMessage
                  ? "text-warning"
                  : "text-muted-foreground",
            )}
          >
            {cellMessage ??
              // Petunjuk keyboard/paste hanya relevan untuk tabel desktop.
              (editable && desktop
                ? "Enter: baris berikutnya • Tab: kolom berikutnya • Tempel beberapa sel langsung dari Excel"
                : `${visible.length} baris ditampilkan`)}
          </p>
          <p role="status" className="text-muted-foreground">
            {notice}
          </p>
        </div>
      </section>

      {editable && persistence
        ? persistence.importDialog({
            open: importOpen,
            onOpenChange: setImportOpen,
            dirty,
          })
        : null}
      {editable && !persistence ? (
        <ImportDialog
          open={importOpen}
          onOpenChange={setImportOpen}
          slug={slug}
          contract={project.contract}
          currentRows={rows.length}
          onImport={(r) => {
            setRows(r);
            setCollapsed(new Set());
            setNotice(
              `${r.length} baris diimpor ke draf. Pilih Simpan untuk menyimpan.`,
            );
          }}
        />
      ) : null}

      <Dialog
        open={confirmRow != null}
        onOpenChange={(o) => !o && setConfirmId(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogTitle>
            Hapus {confirmRow ? paths.get(confirmRow.id) : ""}?
          </DialogTitle>
          <DialogDescription>
            {confirmRow?.kind === "kelompok"
              ? `Kelompok “${confirmRow.description || "tanpa uraian"}” beserta ${confirmCount} baris di dalamnya akan dihapus dari draf.`
              : `Pekerjaan “${confirmRow?.description || "tanpa uraian"}” akan dihapus dari draf.`}{" "}
            Perubahan dapat dibatalkan sebelum disimpan.
          </DialogDescription>
          <DialogFooter>
            <Button
              variant="outline"
              size="lg"
              onClick={() => setConfirmId(null)}
            >
              Batal
            </Button>
            <Button
              size="lg"
              className="bg-danger text-white hover:bg-danger/90"
              onClick={() => {
                if (confirmId) setRows((r) => removeSubtree(r, confirmId));
                if (
                  detailId &&
                  confirmId &&
                  subtreeIds(rows, confirmId).has(detailId)
                )
                  setDetailId(null);
                setConfirmId(null);
              }}
            >
              Hapus
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
