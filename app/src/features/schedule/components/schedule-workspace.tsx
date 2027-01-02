"use client";

import {
  ArrowRight,
  ChevronsDownUp,
  ChevronsUp,
  ChevronsUpDown,
  CircleAlert,
  CircleCheck,
  CircleHelp,
  Ellipsis,
  Eraser,
  Lock,
  Maximize2,
  Minimize2,
  MousePointerSquareDashed,
  PencilLine,
  Redo2,
  Search,
  Shuffle,
  TriangleAlert,
  Undo2,
  X,
} from "lucide-react";
import type * as React from "react";
import { useEffect, useId, useMemo, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { SIM_REFERENCE_DATE } from "@/features/projects/sim-data";
import { ancestorIds, codePaths, visibleRows } from "@/features/rab/calc";
import type { RabProject, RabRow } from "@/features/rab/types";
import { useMediaQuery } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";
import { useUnsavedGuard } from "@/shared/unsaved";
import {
  buildCalendar,
  type CalendarInput,
  type ContractCalendar,
  formatPeriodShort,
  formatWeekRange,
  weekOfDate,
} from "../calendar";
import { calendarInput, officialCumulative } from "../data";
import {
  type BasisSnapshot,
  basisSnapshot,
  deserializeSchedule,
  EMPTY_CELLS,
  formatPct,
  formatPctVisible,
  fromProp,
  groupAggregates,
  itemWeight,
  readSnapshot,
  recapWeeks,
  type Schedule,
  type ScheduleEntries,
  type ScheduleMode,
  scheduleBasis,
  type ScheduleSummary,
  summarize,
  syncReport,
} from "../engine";
import {
  saveScheduleDraft,
  ScheduleSaveError,
  scheduleStateKey,
  useSavedSchedule,
} from "../store";
import { type Target, useScheduleEditor } from "../use-schedule-editor";
import { DistributeDialog } from "./distribute-dialog";
import { ModeSwitch } from "./mode-switch";
import {
  type GridActions,
  type GridSelection,
  ScheduleGrid,
  selectedTargets,
  selectionRect,
} from "./schedule-grid";
import { ScheduleMobile } from "./schedule-mobile";
import { SyncChangesDialog } from "./sync-changes-dialog";

/** Mode input dan preferensi ringkasan bertahan per proyek selama sesi. */
const modeByKey = new Map<string, ScheduleMode>();
let summaryOpenPref = true;

/**
 * Versi jadwal lain dari proyek yang sama (dipakai CCO & Addendum): disimpan
 * dengan kunci versinya sendiri sehingga tidak pernah menimpa jadwal kontrak
 * aktif. Tanpa varian, editor memakai jadwal versi kontrak proyek.
 */
export interface ScheduleVariant {
  stateVersion: string;
  editable: boolean;
  calendar: CalendarInput;
  /** Jadwal awal bila versi ini belum pernah disimpan. */
  initial: ScheduleEntries;
  /** Label badge saat hanya baca (bawaan: jadwal aktif). */
  readOnlyLabel?: string;
  /** Sembunyikan tautan CCO (sudah berada di CCO & Addendum). */
  hideCcoLink?: boolean;
}

/**
 * Jadwal di atas database (T05): kalender dari versi kontrak, jadwal tersimpan
 * dari plan_targets, simpan lewat Server Action. Tanpa ini editor memakai
 * simulasi lokal T01.
 */
export interface SchedulePersistence {
  editable: boolean;
  calendar: CalendarInput;
  saved: { entries: ScheduleEntries; basis: unknown; savedAt: string | null };
  /** RAB disimpan ulang sesudah jadwal: simpan jadwal untuk memperbarui acuan RAB. */
  rabChanged: boolean;
  readOnlyLabel: string;
  readOnlyNote: string;
  /** Tanggal hari ini di zona proyek (penanda minggu berjalan). */
  referenceDate: string;
  /** Realisasi resmi kumulatif per minggu; null = belum ada pengesahan. */
  realization: (number | null)[] | null;
  /** Dasar kontrak realisasi bila berbeda dari progres mingguan (U08). */
  realizationNote: string | null;
  initialNotice?: string;
  /**
   * Syarat aktivasi di luar jadwal yang belum terpenuhi (mis. identitas
   * kontrak PR-01). Jadwal tetap dapat disimpan sebagai draf.
   */
  blockers?: readonly string[];
  /** Tindakan tambahan di baris alat (mis. impor TS). */
  toolbar?: React.ReactNode;
  save: (
    schedule: Schedule,
    basis: BasisSnapshot,
  ) => Promise<{ ok: boolean; message: string }>;
}

export function ScheduleWorkspace({
  project,
  rabRows,
  onOpenCco,
  variant,
  persistence,
}: {
  project: RabProject;
  /** RAB tersimpan (sumber tunggal item, kode, struktur dan bobot). */
  rabRows: RabRow[];
  onOpenCco: () => void;
  variant?: ScheduleVariant;
  persistence?: SchedulePersistence;
}) {
  const input =
    persistence?.calendar ?? variant?.calendar ?? calendarInput(project.slug);
  const cal = useMemo(() => (input ? buildCalendar(input) : null), [input]);
  if (!cal || !cal.ok)
    return (
      <p
        role="alert"
        className="rounded-lg border border-danger/40 bg-danger-soft px-4 py-6 text-sm text-danger"
      >
        Kalender kontrak tidak valid:{" "}
        {cal && !cal.ok ? cal.error : "tanggal mulai dan durasi belum diisi."}{" "}
        Lengkapi identitas kontrak sebelum menyusun jadwal.
      </p>
    );
  return (
    <ScheduleEditor
      key={scheduleStateKey(
        project.slug,
        variant?.stateVersion ?? project.contract.version,
      )}
      project={project}
      rabRows={rabRows}
      calendar={cal.calendar}
      onOpenCco={onOpenCco}
      variant={variant}
      persistence={persistence}
    />
  );
}

const KEY_HINTS: [string, string][] = [
  ["Ketik angka", "mengisi sel aktif"],
  ["Enter / Shift+Enter", "simpan lalu turun / naik"],
  ["Tab / Shift+Tab", "simpan lalu ke minggu berikut / sebelumnya"],
  ["Panah", "berpindah sel; Shift+panah memperluas seleksi"],
  ["F2", "ubah isi sel"],
  ["Delete", "kosongkan sel terpilih"],
  ["Esc", "batalkan edit; keluar layar penuh"],
  ["Tarik / Shift+klik", "pilih rentang"],
  ["Ctrl+C / Ctrl+V", "salin dan tempel dari Excel"],
  ["Ctrl+Z / Ctrl+Y", "undo / redo"],
];

function ScheduleEditor({
  project,
  rabRows,
  calendar,
  onOpenCco,
  variant,
  persistence,
}: {
  project: RabProject;
  rabRows: RabRow[];
  calendar: ContractCalendar;
  onOpenCco: () => void;
  variant?: ScheduleVariant;
  persistence?: SchedulePersistence;
}) {
  const slug = project.slug;
  const version = project.contract.version;
  // Kunci penyimpanan: versi kontrak, atau versi revisi milik draf perubahan.
  const stateVersion = variant?.stateVersion ?? version;
  const stateKey = scheduleStateKey(slug, stateVersion);
  const editable = persistence
    ? persistence.editable
    : variant
      ? variant.editable
      : project.contract.status === "draf";
  const desktop = useMediaQuery("(min-width: 768px)");
  const wide = useMediaQuery("(min-width: 1024px)");
  const coarse = useMediaQuery("(pointer: coarse)");
  const W = calendar.weeks.length;

  const basis = useMemo(
    () => scheduleBasis(rabRows, project.contract),
    [rabRows, project.contract],
  );
  const rowIds = useMemo(() => rabRows.map((r) => r.id), [rabRows]);
  const local = useSavedSchedule(slug, stateVersion, rowIds, variant?.initial);
  const db = persistence?.saved;
  const dbSaved = useMemo(
    () =>
      db
        ? {
            schedule: deserializeSchedule(db.entries),
            basis: readSnapshot(db.basis),
            savedAt: db.savedAt,
          }
        : null,
    [db],
  );
  const saved = dbSaved ?? local;
  const editor = useScheduleEditor(stateKey, saved.schedule, basis);
  const schedule = editor.schedule;

  const [mode, setModeState] = useState<ScheduleMode>(
    () => modeByKey.get(stateKey) ?? "bobot",
  );
  const setMode = (m: ScheduleMode) => {
    modeByKey.set(stateKey, m);
    setModeState(m);
  };
  const [summaryOpen, setSummaryOpenState] = useState(summaryOpenPref);
  const setSummaryOpen = (o: boolean) => {
    summaryOpenPref = o;
    setSummaryOpenState(o);
  };
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [full, setFull] = useState(false);
  const [selection, setSelection] = useState<GridSelection | null>(null);
  const [rangeMode, setRangeMode] = useState(false);
  const [notice, setNotice] = useState(persistence?.initialNotice ?? "");
  // Tertunda sampai data tersimpan terpasang, bukan hanya sampai server menjawab.
  // Selama itu jadwal terkunci: isian baru akan hilang saat editor dipasang ulang.
  const [saving, startSaving] = useTransition();
  const canEdit = editable && !saving;
  const [detail, setDetail] = useState<{
    id: string;
    week: number | null;
  } | null>(null);
  const [dist, setDist] = useState<{ targets: Target[] | null } | null>(null);
  const [fillOpen, setFillOpen] = useState(false);
  const [fillText, setFillText] = useState("");
  const [changesOpen, setChangesOpen] = useState(false);
  const statusId = useId();

  const paths = useMemo(() => codePaths(rabRows), [rabRows]);
  const visible = useMemo(
    () => visibleRows(rabRows, collapsed, query, paths),
    [rabRows, collapsed, query, paths],
  );
  const summary = useMemo(
    () => summarize(basis, schedule, W),
    [basis, schedule, W],
  );
  const groups = useMemo(
    () => groupAggregates(basis, schedule, W),
    [basis, schedule, W],
  );
  // Kontrak aktif tidak pernah disinkronkan otomatis.
  const sync = useMemo(
    () => (editable ? syncReport(basis, saved.basis, schedule) : null),
    [editable, basis, saved.basis, schedule],
  );
  const syncPending =
    !!sync?.pending || (editable && !!persistence?.rabChanged);
  const realization = useMemo(
    () =>
      persistence
        ? persistence.realization
        : officialCumulative(slug, version, W),
    [persistence, slug, version, W],
  );
  const currentWeek = weekOfDate(
    calendar,
    persistence?.referenceDate ?? SIM_REFERENCE_DATE,
  );
  const rect = selectionRect(visible, selection);
  const targets = editable ? selectedTargets(visible, rect) : [];
  const multi = rect != null && (rect.r0 !== rect.r1 || rect.w0 !== rect.w1);
  const dirty = editable && editor.dirty;
  /** Perlu disimpan: isian berubah, atau hasil sinkronisasi RAB belum disimpan. */
  const needsSave = dirty || syncPending;
  const blocked = summary.errorCount > 0;

  // Prototipe simulasi hanya menjaga pemuatan ulang, bukan perpindahan halaman.
  useUnsavedGuard(dirty, persistence !== undefined);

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

  const label = (id: string) => {
    const r = rabRows.find((x) => x.id === id);
    return `${paths.get(id) ?? id} ${r?.description ?? ""}`.trim();
  };

  /** Tampilkan item: buka kelompok leluhur, atasi filter pencarian, fokus sel/lembar. */
  const reveal = (id: string, week: number) => {
    const ancestors = ancestorIds(rabRows, id);
    setCollapsed((c) => {
      if (!ancestors.some((a) => c.has(a))) return c;
      const n = new Set(c);
      ancestors.forEach((a) => n.delete(a));
      return n;
    });
    if (
      query.trim() &&
      !visibleRows(rabRows, new Set(), query, paths).some(
        (v) => v.row.id === id,
      )
    ) {
      setQuery("");
      setNotice("Pencarian dikosongkan untuk menampilkan pekerjaan terkait.");
    }
    if (desktop) {
      setSelection({ anchor: { row: id, week }, focus: { row: id, week } });
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLElement>('[role="grid"]')
          ?.focus({ preventScroll: true }),
      );
    } else setDetail({ id, week });
  };

  /** Masalah dalam urutan tampil: isian tidak sah, berlebih, di luar periode. */
  const problems = useMemo(() => {
    const out: { id: string; week: number }[] = [];
    for (const id of basis.itemIds) {
      const st = summary.items.get(id);
      if (!st) continue;
      for (const w of st.invalid) out.push({ id, week: w });
      if (st.state === "berlebih") {
        const first = [...(schedule.get(id)?.keys() ?? [])].sort(
          (a, b) => a - b,
        )[0];
        out.push({ id, week: Math.min(W, Math.max(1, first ?? 1)) });
      }
      if (st.outside.length) out.push({ id, week: W });
    }
    return out;
  }, [basis.itemIds, summary.items, schedule, W]);

  const incompleteIds = useMemo(
    () =>
      basis.itemIds.filter((id) => {
        const st = summary.items.get(id);
        return (
          st?.required &&
          st.computable &&
          (st.state === "sebagian" || st.state === "kosong")
        );
      }),
    [basis.itemIds, summary.items],
  );

  const cycle = <T extends { id: string }>(
    list: T[],
    pick: (t: T) => number,
  ) => {
    if (!list.length) return;
    const order = new Map(basis.itemIds.map((id, i) => [id, i]));
    const cur =
      selection?.focus ??
      (detail ? { row: detail.id, week: detail.week ?? 0 } : null);
    const rank = (id: string, w: number) => (order.get(id) ?? 0) * 10_000 + w;
    const next =
      (cur &&
        list.find((t) => rank(t.id, pick(t)) > rank(cur.row, cur.week))) ??
      list[0]!;
    reveal(next.id, pick(next));
  };

  const nextProblem = () => cycle(problems, (p) => p.week);
  const nextIncomplete = () =>
    cycle(
      incompleteIds.map((id) => ({ id })),
      (t) => {
        const cells = schedule.get(t.id) ?? EMPTY_CELLS;
        for (let w = 1; w <= W; w++) if (!cells.has(w)) return w;
        return 1;
      },
    );

  const actions: GridActions = {
    commit: (id, week, text) => {
      if (canEdit) editor.commit(id, week, text, mode);
    },
    clear: (t) => {
      if (!canEdit || !t.length) return;
      editor.clear(t);
      setNotice(
        `${t.reduce((s, x) => s + x.weeks.length, 0)} sel dikosongkan.`,
      );
    },
    paste: (rowIndex, week, matrix) => {
      if (!canEdit) return;
      const writes: { id: string; week: number; text: string }[] = [];
      let skipped = 0;
      let outRows = 0;
      let outCols = 0;
      matrix.forEach((vals, r) => {
        const target = visible[rowIndex + r]?.row;
        const nonEmpty = vals.some((v) => v.trim() !== "");
        if (!target) {
          if (nonEmpty) outRows++;
          return;
        }
        if (target.kind !== "item") {
          if (nonEmpty) skipped++;
          return;
        }
        vals.forEach((v, c) => {
          const w = week + c;
          if (w > W) {
            if (v.trim() !== "") outCols++;
            return;
          }
          writes.push({ id: target.id, week: w, text: v });
        });
      });
      if (outRows || outCols) {
        // Tidak memotong data diam-diam: seluruh tempelan ditolak.
        setNotice(
          `Tempelan ditolak: ${outRows ? `${outRows} baris` : ""}${outRows && outCols ? " dan " : ""}${outCols ? `${outCols} sel` : ""} melewati batas tabel. Tidak ada yang diubah.`,
        );
        return;
      }
      editor.applyCells(writes, mode);
      setNotice(
        `${writes.length} sel ditempel dari clipboard${skipped ? `; ${skipped} baris kelompok dilewati` : ""}.`,
      );
    },
    undo: () => {
      if (canEdit && editor.canUndo) {
        editor.undo();
        setNotice("Perubahan terakhir dibatalkan (undo).");
      }
    },
    redo: () => {
      if (canEdit && editor.canRedo) {
        editor.redo();
        setNotice("Perubahan diulang (redo).");
      }
    },
    toggle: (id) =>
      setCollapsed((c) => {
        const n = new Set(c);
        if (n.has(id)) n.delete(id);
        else n.add(id);
        return n;
      }),
  };

  const runDistribution = (t: Target[]) => {
    const out = editor.distribute(t);
    const ok = out.filter((o) => o.ok).length;
    const failed = out.filter((o) => !o.ok);
    setNotice(
      `Distribusi merata diterapkan pada ${ok} pekerjaan.${failed.length ? ` ${failed.length} tidak diproses: ${failed[0]!.reason}` : ""}`,
    );
  };

  const save = () => {
    if (blocked) {
      setNotice(
        `Belum tersimpan: ${summary.errorCount} kesalahan jadwal perlu diperbaiki.`,
      );
      return;
    }
    if (persistence) {
      if (saving) return;
      const ready = !summary.ready
        ? " Jadwal belum lengkap."
        : persistence.blockers?.length
          ? " Jadwal lengkap; aktivasi menunggu identitas kontrak."
          : " Jadwal siap diaktivasi.";
      startSaving(async () => {
        const r = await persistence.save(
          schedule,
          basisSnapshot(basis, { previous: saved.basis, schedule }),
        );
        // Gagal (termasuk revisi usang): isian tetap di editor.
        if (r.ok) editor.markSaved();
        startSaving(() => setNotice(r.ok ? `${r.message}${ready}` : r.message));
      });
      return;
    }
    try {
      const at = saveScheduleDraft(
        slug,
        stateVersion,
        schedule,
        // Referensi RAB diperbarui; jadwal pekerjaan terhapus dibawa untuk ditinjau.
        basisSnapshot(basis, { previous: saved.basis, schedule }),
        summary.errorCount,
      );
      editor.markSaved();
      const time = new Intl.DateTimeFormat("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(at));
      setNotice(
        `Draf jadwal tersimpan pukul ${time}${syncPending ? " beserta hasil sinkronisasi RAB" : ""}.${summary.ready ? " Jadwal siap diaktivasi." : " Jadwal belum lengkap."}`,
      );
    } catch (e) {
      setNotice(
        e instanceof ScheduleSaveError
          ? e.message
          : "Belum tersimpan. Coba lagi.",
      );
    }
  };

  const cancel = () => {
    editor.reset(saved.schedule);
    setNotice(
      syncPending
        ? "Isian jadwal dikembalikan ke draf tersimpan. RAB tidak diubah; hasil sinkronisasi RAB tetap perlu ditinjau dan disimpan."
        : "Perubahan jadwal dibatalkan.",
    );
  };

  const saveStatus = dirty
    ? "Ada perubahan belum disimpan"
    : syncPending
      ? "Hasil sinkronisasi RAB belum disimpan"
      : "Semua perubahan tersimpan";

  const focusInfo = (() => {
    const f = selection?.focus;
    if (!f) return null;
    const r = rabRows.find((x) => x.id === f.row);
    if (!r) return null;
    const wk = calendar.weeks[f.week - 1];
    const cell = schedule.get(r.id)?.get(f.week);
    const st = summary.items.get(r.id);
    const rem = st
      ? fromProp(
          st.remaining < 0n ? -st.remaining : st.remaining,
          mode,
          basis,
          r.id,
        )
      : null;
    const w = itemWeight(basis, r.id);
    const state = !st
      ? ""
      : !st.computable
        ? " • Total dan sisa belum dapat dihitung"
        : st.state === "berlebih"
          ? ` • Lebih ${rem == null ? "\u2014" : formatPct(rem)}%`
          : st.state === "lengkap"
            ? " • Lengkap"
            : !st.required
              ? " • Bobot nol (opsional)"
              : ` • Sisa ${rem == null ? "\u2014" : formatPctVisible(rem)}%`;
    return {
      error: cell?.kind === "raw" ? cell.reason : null,
      text: `${paths.get(r.id)} ${r.description} • Mg ${f.week}${wk ? ` (${formatWeekRange(wk)})` : ""}${
        r.kind === "item"
          ? ` • Bobot RAB ${w == null ? "\u2014" : `${formatPctVisible(w)}%`}${state}`
          : " • Kelompok (hanya agregasi)"
      }`,
    };
  })();

  const pickItems = basis.itemIds.map((id) => ({ id, label: label(id) }));
  const errorCount = summary.errorCount;
  const incompleteCount = incompleteIds.length;
  const removedCount = sync
    ? sync.changes.filter((c) => c.kind === "dihapus").length
    : 0;

  // Siap aktivasi: jadwal lengkap dan tidak ada syarat lain yang tertunda.
  const blockers = persistence?.blockers ?? [];
  const ready = summary.ready && blockers.length === 0;

  // -------------------------------------------------------------- bagian UI
  const readiness = (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-testid="kesiapan"
          className={cn(
            "inline-flex min-h-6 shrink-0 items-center gap-1 rounded-full border px-2.5 text-[12px] font-medium whitespace-nowrap pointer-coarse:min-h-11",
            !editable || ready
              ? "border-success/30 bg-success-soft text-success"
              : blocked
                ? "border-danger/30 bg-danger-soft text-danger"
                : "border-warning/30 bg-warning-soft text-warning",
          )}
        >
          {!editable ? (
            <Lock aria-hidden className="size-3.5" />
          ) : ready ? (
            <CircleCheck aria-hidden className="size-3.5" />
          ) : (
            <TriangleAlert aria-hidden className="size-3.5" />
          )}
          {!editable
            ? (variant?.readOnlyLabel ??
              persistence?.readOnlyLabel ??
              "Jadwal aktif • terkunci")
            : syncPending
              ? "Perlu ditinjau"
              : ready
                ? "Siap diaktivasi"
                : "Belum siap diaktivasi"}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 max-w-[calc(100vw-2rem)]">
        <p className="text-sm font-semibold">Kesiapan aktivasi jadwal</p>
        {!editable ? (
          <p className="text-[13px]">
            {persistence
              ? persistence.readOnlyNote
              : variant?.hideCcoLink
                ? "Versi jadwal ini sudah tercatat pada dokumen perubahan dan hanya dapat dibaca."
                : "Jadwal kontrak aktif hanya dapat dibaca. Perubahan melalui revisi jadwal atau CCO & Addendum."}
          </p>
        ) : ready && !syncPending ? (
          <p className="text-[13px]">
            Seluruh pekerjaan wajib tepat 100% tanpa kesalahan; total kontribusi
            tepat 100%.
          </p>
        ) : (
          <ul
            className="list-disc pl-5 text-[13px]"
            aria-label="Alasan belum siap"
          >
            {syncPending ? (
              <li>RAB berubah: tinjau dan simpan hasil sinkronisasi.</li>
            ) : null}
            {summary.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
            {blockers.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );

  // Akses perubahan jadwal aktif: di baris alat (bukan di ringkasan) agar
  // tidak menumpuk dengan total dan status kesiapan.
  const ccoLink = persistence ? (
    (persistence.toolbar ?? null)
  ) : !editable && !variant?.hideCcoLink ? (
    <button
      type="button"
      onClick={onOpenCco}
      aria-label="Buka CCO & Addendum"
      className="inline-flex min-h-9 items-center gap-1 rounded-md px-2 text-[13px] font-medium whitespace-nowrap text-primary underline-offset-4 hover:underline"
    >
      {wide ? "Buka CCO & Addendum" : "CCO & Addendum"}
      <ArrowRight aria-hidden className="size-3.5" />
    </button>
  ) : null;

  const totalText =
    summary.total == null ? "\u2014" : `${formatPct(summary.total)}%`;
  const totalTone = summary.counts.over
    ? "text-danger"
    : summary.provisional
      ? "text-warning"
      : "";
  const period = formatPeriodShort(calendar.start, calendar.end);
  const partialWeeks =
    calendar.weeks[0]?.partial || calendar.weeks.at(-1)?.partial;

  const summaryToggle = (
    <Button
      variant="ghost"
      size="icon"
      aria-expanded={summaryOpen}
      aria-label={
        summaryOpen ? "Ringkas informasi jadwal" : "Tampilkan ringkasan jadwal"
      }
      title={summaryOpen ? "Ringkas informasi" : "Tampilkan ringkasan"}
      onClick={() => setSummaryOpen(!summaryOpen)}
      className="shrink-0"
    >
      {summaryOpen ? (
        <ChevronsUp aria-hidden />
      ) : (
        <ChevronsUpDown aria-hidden />
      )}
    </Button>
  );

  const indicatorBase =
    "inline-flex min-h-9 shrink-0 items-center gap-1 rounded-md px-2 text-sm font-medium pointer-coarse:min-h-11";
  const indicators = (
    <>
      {errorCount > 0 ? (
        <button
          type="button"
          onClick={nextProblem}
          aria-label={`${errorCount} kesalahan, menuju kesalahan berikutnya`}
          title="Menuju kesalahan berikutnya"
          className={cn(indicatorBase, "text-danger hover:bg-danger-soft")}
        >
          <CircleAlert aria-hidden className="size-4" />
          {errorCount}
          <span aria-hidden className={cn(!wide && "sr-only")}>
            kesalahan
          </span>
        </button>
      ) : null}
      {editable && incompleteCount > 0 ? (
        <button
          type="button"
          onClick={nextIncomplete}
          aria-label={`${incompleteCount} belum lengkap, menuju pekerjaan berikutnya`}
          title="Menuju pekerjaan belum lengkap berikutnya"
          className={cn(indicatorBase, "text-warning hover:bg-warning-soft")}
        >
          <TriangleAlert aria-hidden className="size-4" />
          {incompleteCount}
          <span aria-hidden className={cn(!wide && "sr-only")}>
            belum lengkap
          </span>
        </button>
      ) : null}
    </>
  );

  const expandAll = () => setCollapsed(new Set());
  const collapseAll = () =>
    setCollapsed(
      new Set(rabRows.filter((r) => r.kind === "kelompok").map((r) => r.id)),
    );

  const helpPopover = (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Bantuan penggunaan tabel"
          title="Bantuan"
        >
          <CircleHelp aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 max-w-[calc(100vw-2rem)]">
        <p className="text-sm font-semibold">Cara menggunakan tabel</p>
        {coarse ? (
          <ul className="list-disc pl-5 text-[13px] leading-5">
            <li>Ketuk sel, ketuk sekali lagi untuk mengisi.</li>
            <li>
              Aktifkan “Pilih rentang”, lalu ketuk sel awal dan sel akhir.
            </li>
            <li>Ketuk sel untuk melihat uraian lengkap di bar status.</li>
          </ul>
        ) : (
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13px]">
            {KEY_HINTS.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="font-medium whitespace-nowrap">{k}</dt>
                <dd className="text-muted-foreground">{v}</dd>
              </div>
            ))}
          </dl>
        )}
        <p className="text-[12px] text-muted-foreground">
          Mode Bobot Proyek: kontribusi terhadap proyek. Mode Progres Item:
          persen pelaksanaan pekerjaan itu sendiri. Rekap selalu dalam bobot
          proyek.
        </p>
      </PopoverContent>
    </Popover>
  );

  const menuItem =
    "flex min-h-10 w-full items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-accent disabled:opacity-50";
  const moreMenu = (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          aria-label="Tindakan lainnya"
          title="Tindakan lainnya"
        >
          <Ellipsis aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-56 p-1.5">
        <button type="button" className={menuItem} onClick={expandAll}>
          <ChevronsUpDown aria-hidden className="size-4" /> Buka semua kelompok
        </button>
        <button type="button" className={menuItem} onClick={collapseAll}>
          <ChevronsDownUp aria-hidden className="size-4" /> Tutup semua kelompok
        </button>
        {desktop ? (
          <button
            type="button"
            className={menuItem}
            onClick={() => setFull(true)}
          >
            <Maximize2 aria-hidden className="size-4" /> Layar penuh
          </button>
        ) : null}
        {editable && !desktop ? (
          <>
            <button
              type="button"
              className={menuItem}
              disabled={!editor.canUndo || saving}
              onClick={actions.undo}
            >
              <Undo2 aria-hidden className="size-4" /> Undo
            </button>
            <button
              type="button"
              className={menuItem}
              disabled={!editor.canRedo || saving}
              onClick={actions.redo}
            >
              <Redo2 aria-hidden className="size-4" /> Redo
            </button>
          </>
        ) : null}
      </PopoverContent>
    </Popover>
  );

  const search = (
    <div className="relative min-w-[9rem] flex-1 sm:max-w-[14rem]">
      <Search
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.currentTarget.value)}
        // Tablet: kolom pencarian sempit, placeholder dipendekkan; nama
        // aksesibel tetap lengkap.
        placeholder={
          desktop && !wide ? "Cari pekerjaan" : "Cari kode atau uraian"
        }
        aria-label="Cari pekerjaan berdasarkan kode atau uraian"
        className="h-10 w-full rounded-md border border-input bg-card pr-2 pl-8 text-base md:h-9 md:text-sm"
      />
    </div>
  );

  const saveButtons = editable ? (
    <>
      <Button
        variant="outline"
        disabled={!dirty || saving}
        title={
          !dirty && syncPending
            ? "Batalkan hanya mengembalikan isian jadwal. Perubahan RAB tidak dibatalkan dari Time Schedule."
            : undefined
        }
        onClick={cancel}
      >
        Batalkan
      </Button>
      <Button
        disabled={!needsSave || blocked || saving}
        title={blocked ? "Perbaiki kesalahan sebelum menyimpan" : undefined}
        onClick={save}
      >
        {saving ? "Menyimpan…" : "Simpan draf"}
      </Button>
    </>
  ) : null;

  return (
    <>
      <section
        aria-label="Ringkasan jadwal"
        className="relative flex items-stretch rounded-lg border bg-card"
      >
        {summaryOpen ? (
          <dl className="grid min-w-0 flex-1 grid-cols-2 gap-px overflow-hidden rounded-lg bg-border md:rounded-r-none md:grid-cols-[auto_auto_auto_minmax(0,1fr)] lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.3fr)_minmax(0,0.8fr)_minmax(0,1.8fr)]">
            <div
              className="bg-card px-3 py-1.5 md:max-lg:px-2.5"
              title="Hari kalender, termasuk hari pertama dan terakhir"
            >
              <dt className="text-[12px] text-muted-foreground">
                Durasi kontrak
              </dt>
              <dd className="tabular text-[15px] font-semibold md:max-lg:text-[14px]">
                {calendar.durationDays} hari
              </dd>
            </div>
            <div
              className="col-span-2 bg-card px-3 py-1.5 max-md:order-3 md:col-span-1 md:max-lg:px-2.5"
              title="Tanggal mulai s.d. akhir kontrak (inklusif)"
            >
              <dt className="text-[12px] text-muted-foreground">
                Periode pelaksanaan
              </dt>
              <dd className="tabular text-[15px] font-semibold md:max-lg:text-[14px] md:whitespace-nowrap">
                {period}
              </dd>
            </div>
            <div
              className="bg-card py-1.5 pl-3 max-md:order-2 max-md:pr-10 md:px-3 md:max-lg:px-2.5"
              title={`Minggu Senin–Minggu${partialWeeks ? "; minggu awal/akhir parsial" : ""}`}
            >
              <dt className="text-[12px] text-muted-foreground">
                Jumlah minggu
              </dt>
              <dd className="tabular text-[15px] font-semibold md:max-lg:text-[14px]">
                {W} minggu
              </dd>
            </div>
            {/* Label penuh di baris atas; nilai dan status kesiapan berbagi
                baris kedua sehingga tinggi sama dengan kolom lain. */}
            <div className="col-span-2 min-w-0 bg-card px-3 py-1.5 max-md:order-4 md:col-span-1 md:max-lg:px-2.5">
              <dt className="text-[12px] whitespace-nowrap text-muted-foreground">
                Total bobot terjadwal
              </dt>
              <dd className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 lg:gap-x-2">
                <span
                  className={cn(
                    "tabular text-[15px] font-semibold md:max-lg:text-[14px] whitespace-nowrap",
                    totalTone,
                  )}
                  data-testid="total-terjadwal"
                >
                  {totalText}
                  {summary.provisional ? (
                    <span className="ml-1.5 rounded bg-warning-soft px-1.5 py-0.5 text-[11px] font-medium text-warning">
                      sementara
                    </span>
                  ) : null}
                  {summary.counts.over ? (
                    <span className="ml-1.5 text-[12px] font-medium text-danger">
                      {summary.counts.over} pekerjaan berlebih
                    </span>
                  ) : null}
                </span>
                {readiness}
              </dd>
            </div>
          </dl>
        ) : (
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5 text-[13px]">
            <span className="tabular min-w-0">
              {calendar.durationDays} hari • {period} • {W} minggu • Terjadwal{" "}
              <span className={cn("font-semibold", totalTone)}>
                {totalText}
                {summary.provisional ? " (sementara)" : ""}
              </span>
            </span>
            {readiness}
          </div>
        )}
        <div
          className={cn(
            "flex items-center md:border-l md:px-1",
            // HP: tombol di pojok agar tidak menyisakan kolom kosong.
            summaryOpen
              ? "max-md:absolute max-md:top-0.5 max-md:right-0.5"
              : "pr-1",
          )}
        >
          {summaryToggle}
        </div>
      </section>

      {persistence?.realizationNote ? (
        <p
          role="note"
          aria-label="Dasar realisasi"
          className="text-[13px] text-muted-foreground"
        >
          {persistence.realizationNote}
        </p>
      ) : null}

      {sync && (sync.pending || sync.removed.length > 0) ? (
        <div
          role="status"
          data-testid="banner-sinkron"
          className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-md border border-[#ecd29c] bg-warning-soft px-3 py-2 text-[13px] text-warning"
        >
          <TriangleAlert aria-hidden className="size-4 shrink-0" />
          <span className="min-w-0 flex-1">
            {sync.pending ? (
              <>
                <strong className="font-semibold">
                  RAB berubah sejak jadwal terakhir disimpan.
                </strong>{" "}
                {[
                  sync.changed.length &&
                    `${sync.changed.length} nilai pekerjaan berubah`,
                  sync.reweighted.length &&
                    `${sync.reweighted.length} bobot ikut berubah`,
                  sync.added.length && `${sync.added.length} pekerjaan baru`,
                  removedCount && `${removedCount} dihapus`,
                ]
                  .filter(Boolean)
                  .join(", ") || "Kode atau uraian berubah"}
                . Proporsi jadwal dipertahankan; kontribusi dihitung ulang
                dengan nilai pekerjaan terbaru.{" "}
                {blocked
                  ? `Hasil belum dapat disimpan: ${errorCount} kesalahan.`
                  : "Tinjau lalu simpan draf."}
              </>
            ) : (
              <>
                {sync.removed.length} jadwal milik pekerjaan yang dihapus dari
                RAB masih disimpan untuk ditinjau; kontribusinya tidak dihitung.
              </>
            )}
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setChangesOpen(true)}
          >
            Lihat perubahan
          </Button>
          {sync.removed.length ? (
            <Button
              variant="outline"
              size="sm"
              disabled={saving}
              onClick={() => {
                editor.removeRows(sync.removed);
                setNotice(
                  `${sync.removed.length} jadwal pekerjaan terhapus dibuang. Dapat di-undo.`,
                );
              }}
            >
              Buang jadwal pekerjaan terhapus
            </Button>
          ) : null}
        </div>
      ) : null}
      {editable && summary.counts.outsideCells ? (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-2 rounded-md border border-danger/40 bg-danger-soft px-3 py-2 text-[13px] text-danger"
        >
          {summary.counts.outsideCells} isian berada di luar periode kontrak (
          {W} minggu).
          <Button
            variant="outline"
            size="sm"
            disabled={saving}
            onClick={() => editor.removeWeeksOutside(W)}
          >
            Hapus isian di luar periode
          </Button>
        </div>
      ) : null}

      <section
        aria-label="Tabel jadwal"
        className={cn(
          "flex min-w-0 flex-col rounded-lg border bg-card",
          full &&
            "fixed inset-0 z-50 rounded-none border-0 bg-background p-2 sm:p-3",
        )}
      >
        {desktop ? (
          <>
            <div className="flex flex-wrap items-center gap-2 border-b px-2 py-1.5 sm:px-3">
              {search}
              <ModeSwitch mode={mode} onChange={setMode} />
              {editable ? (
                <Button
                  variant="outline"
                  disabled={saving}
                  onClick={() => setDist({ targets: null })}
                >
                  <Shuffle aria-hidden /> Distribusi
                </Button>
              ) : null}
              {wide ? (
                <div className="flex items-center">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Buka semua kelompok"
                    title="Buka semua"
                    onClick={expandAll}
                  >
                    <ChevronsUpDown aria-hidden />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Tutup semua kelompok"
                    title="Tutup semua"
                    onClick={collapseAll}
                  >
                    <ChevronsDownUp aria-hidden />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-pressed={full}
                    aria-label={full ? "Keluar layar penuh" : "Layar penuh"}
                    title={full ? "Keluar layar penuh (Esc)" : "Layar penuh"}
                    onClick={() => setFull((f) => !f)}
                  >
                    {full ? (
                      <Minimize2 aria-hidden />
                    ) : (
                      <Maximize2 aria-hidden />
                    )}
                  </Button>
                  {helpPopover}
                </div>
              ) : (
                <div className="flex items-center gap-1">
                  {full ? (
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-pressed
                      aria-label="Keluar layar penuh"
                      onClick={() => setFull(false)}
                    >
                      <Minimize2 aria-hidden />
                    </Button>
                  ) : null}
                  {moreMenu}
                  {helpPopover}
                </div>
              )}
              <div className="ml-auto flex items-center gap-1">
                {indicators}
                {ccoLink}
              </div>
            </div>
            {editable ? (
              <div className="flex h-11 shrink-0 items-center gap-2 border-b px-2 sm:px-3">
                <div
                  role="toolbar"
                  aria-label="Tindakan seleksi"
                  className={cn(
                    // Tinggi tetap: munculnya tindakan tidak menggeser tabel (mencegah salah seleksi saat klik).
                    "flex h-full min-w-0 flex-1 items-center gap-2 overflow-x-auto text-[13px] whitespace-nowrap",
                    !multi && "text-muted-foreground",
                  )}
                >
                  {coarse ? (
                    <Button
                      variant={rangeMode ? "secondary" : "ghost"}
                      size="sm"
                      aria-pressed={rangeMode}
                      onClick={() => setRangeMode((v) => !v)}
                    >
                      <MousePointerSquareDashed aria-hidden /> Pilih rentang
                    </Button>
                  ) : null}
                  {multi ? (
                    <>
                      <span className="font-medium text-foreground">
                        {targets.length} pekerjaan ×{" "}
                        {rect ? rect.w1 - rect.w0 + 1 : 0} minggu dipilih
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!targets.length || saving}
                        onClick={() => setDist({ targets })}
                      >
                        <Shuffle aria-hidden /> Distribusi Merata
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!targets.length || saving}
                        onClick={() => {
                          setFillText("");
                          setFillOpen(true);
                        }}
                      >
                        <PencilLine aria-hidden /> Isi Nilai
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!targets.length || saving}
                        onClick={() => actions.clear(targets)}
                      >
                        <Eraser aria-hidden /> Kosongkan
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setSelection(
                            selection
                              ? {
                                  anchor: selection.focus,
                                  focus: selection.focus,
                                }
                              : null,
                          )
                        }
                      >
                        <X aria-hidden /> Batalkan seleksi
                      </Button>
                    </>
                  ) : (
                    <span className="truncate">
                      {coarse
                        ? "Ketuk “Pilih rentang”, lalu ketuk sel awal dan akhir untuk tindakan massal."
                        : wide
                          ? "Pilih beberapa sel untuk distribusi merata, isi nilai, atau kosongkan."
                          : "Pilih beberapa sel untuk tindakan massal."}
                    </span>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Undo"
                    title="Undo (Ctrl+Z)"
                    disabled={!editor.canUndo || saving}
                    onClick={actions.undo}
                  >
                    <Undo2 aria-hidden />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Redo"
                    title="Redo (Ctrl+Y)"
                    disabled={!editor.canRedo || saving}
                    onClick={actions.redo}
                  >
                    <Redo2 aria-hidden />
                  </Button>
                  <span
                    data-testid="status-simpan"
                    className={cn(
                      "text-[13px] max-lg:max-w-[8rem] max-lg:truncate",
                      needsSave ? "text-warning" : "text-muted-foreground",
                    )}
                    title={saveStatus}
                  >
                    {wide
                      ? saveStatus
                      : needsSave
                        ? "Belum disimpan"
                        : "Tersimpan"}
                  </span>
                  {saveButtons}
                </div>
              </div>
            ) : null}
          </>
        ) : (
          <div className="flex flex-col gap-2 border-b px-2 py-2">
            <div className="flex items-center gap-2">
              {search}
              {moreMenu}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <ModeSwitch mode={mode} onChange={setMode} compact />
              {indicators}
              {ccoLink ? <div className="ml-auto">{ccoLink}</div> : null}
            </div>
          </div>
        )}

        {visible.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">
            Tidak ada kode atau uraian yang cocok.
          </p>
        ) : desktop ? (
          <ScheduleGrid
            visible={visible}
            paths={paths}
            basis={basis}
            schedule={schedule}
            summary={summary}
            groups={groups}
            calendar={calendar}
            mode={mode}
            editable={canEdit}
            collapsed={collapsed}
            currentWeek={currentWeek}
            realization={realization}
            selection={selection}
            onSelect={setSelection}
            rangeMode={rangeMode}
            coarse={coarse}
            actions={actions}
            full={full}
            statusId={statusId}
          />
        ) : (
          <ScheduleMobile
            visible={visible}
            paths={paths}
            basis={basis}
            schedule={schedule}
            summary={summary}
            groups={groups}
            calendar={calendar}
            mode={mode}
            onMode={setMode}
            editable={canEdit}
            collapsed={collapsed}
            onToggle={actions.toggle}
            detailId={detail?.id ?? null}
            focusWeek={detail?.week ?? null}
            onDetail={(id) => setDetail(id ? { id, week: null } : null)}
            onCommit={actions.commit}
            onDistribute={runDistribution}
            currentWeek={currentWeek}
          />
        )}

        {desktop ? (
          <div className="flex min-h-9 flex-wrap items-center gap-x-4 gap-y-1 border-t px-3 py-1.5 text-[13px]">
            <p
              id={statusId}
              aria-live="polite"
              className={cn(
                "min-w-0 flex-1",
                focusInfo?.error ? "text-danger" : "text-muted-foreground",
              )}
            >
              {focusInfo
                ? focusInfo.error
                  ? `${focusInfo.error} (${focusInfo.text})`
                  : focusInfo.text
                : `${visible.length} baris • pilih sel untuk melihat uraian lengkap, bobot dan sisa`}
            </p>
            <p role="status" className="text-muted-foreground">
              {notice}
            </p>
          </div>
        ) : (
          <p
            role="status"
            className="px-3 py-1.5 text-[13px] text-muted-foreground empty:hidden"
          >
            {notice}
          </p>
        )}
      </section>

      {!desktop ? (
        <MobileRecap
          summary={summary}
          calendar={calendar}
          realization={realization}
        />
      ) : null}

      {!desktop && editable && needsSave ? (
        <>
          {/* Ruang agar bar bawah tidak menutupi pekerjaan terakhir. */}
          <div aria-hidden className="h-16" />
          <div
            role="region"
            aria-label="Simpan jadwal"
            className="fixed inset-x-0 bottom-0 z-40 flex items-center gap-2 border-t bg-card/95 px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-[0_-4px_12px_-6px_rgba(16,42,67,0.25)] backdrop-blur"
          >
            <span
              data-testid="status-simpan"
              className="min-w-0 flex-1 text-[12px] leading-4 text-warning"
            >
              {blocked
                ? `${errorCount} kesalahan • tidak dapat disimpan`
                : saveStatus}
            </span>
            {saveButtons}
          </div>
        </>
      ) : null}

      {dist ? (
        <DistributeDialog
          open
          onOpenChange={(o) => !o && setDist(null)}
          targets={dist.targets}
          pick={
            dist.targets
              ? null
              : {
                  items: pickItems,
                  defaultId:
                    selection &&
                    rabRows.find((r) => r.id === selection.focus.row)?.kind ===
                      "item"
                      ? selection.focus.row
                      : (pickItems[0]?.id ?? null),
                }
          }
          weeks={calendar.weeks}
          schedule={schedule}
          basis={basis}
          mode={mode}
          labelOf={label}
          onApply={runDistribution}
        />
      ) : null}

      {sync ? (
        <SyncChangesDialog
          open={changesOpen}
          onOpenChange={setChangesOpen}
          report={sync}
        />
      ) : null}

      <Dialog open={fillOpen} onOpenChange={setFillOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogTitle>Isi nilai</DialogTitle>
          <DialogDescription>
            Nilai {mode === "bobot" ? "bobot proyek" : "progres item"} (%) untuk{" "}
            {targets.reduce((s, t) => s + t.weeks.length, 0)} sel terpilih.
            Kosongkan untuk menghapus.
          </DialogDescription>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              editor.fill(targets, fillText, mode);
              setFillOpen(false);
              setNotice(
                `${targets.reduce((s, t) => s + t.weeks.length, 0)} sel diisi.`,
              );
            }}
          >
            <label
              htmlFor="fill-value"
              className="mb-1 block text-sm font-medium"
            >
              Nilai (%)
            </label>
            <input
              id="fill-value"
              autoFocus
              inputMode="decimal"
              value={fillText}
              onChange={(e) => setFillText(e.currentTarget.value)}
              className="tabular h-10 w-full rounded-md border border-input bg-card px-2 text-right text-base md:text-sm"
            />
            <DialogFooter className="mt-4">
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={() => setFillOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" size="lg">
                Isi
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Rekap mingguan HP: daftar ringkas, selalu dalam kontribusi bobot proyek. */
function MobileRecap({
  summary,
  calendar,
  realization,
}: {
  summary: ScheduleSummary;
  calendar: ContractCalendar;
  realization: (number | null)[] | null;
}) {
  const fmt = new Intl.NumberFormat("id-ID", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
  const recap = recapWeeks(summary, realization, calendar.weeks.length);
  const dev = (v: number | null) =>
    v == null
      ? "\u2014"
      : v > 0
        ? `+${fmt.format(v)}`
        : v < 0
          ? `\u2212${fmt.format(-v)}`
          : fmt.format(0);
  return (
    <details className="rounded-lg border bg-card">
      <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-semibold">
        Rekap mingguan (bobot proyek)
      </summary>
      {!realization ? (
        <p className="px-3 pb-2 text-[12px] text-muted-foreground">
          Realisasi resmi: belum ada hasil ukur mingguan yang disahkan.
        </p>
      ) : null}
      {summary.provisional ? (
        <p className="px-3 pb-2 text-[12px] text-warning">
          * Sementara: ada isian tidak sah; deviasi tidak ditampilkan.
        </p>
      ) : null}
      <ul className="divide-y border-t text-[13px]" aria-label="Rekap mingguan">
        {calendar.weeks.map((w, i) => {
          const r = recap[i]!;
          return (
            <li
              key={w.n}
              className="grid grid-cols-[4.5rem_1fr] gap-x-2 px-3 py-1.5"
            >
              <span className="font-medium">
                Mg {w.n}
                <span className="block text-[11px] font-normal text-muted-foreground">
                  {formatWeekRange(w)}
                </span>
              </span>
              <span className="tabular grid grid-cols-2 gap-x-2">
                <span className={cn(r.planAffected && "text-warning italic")}>
                  Rencana {r.plan == null ? "\u2014" : `${formatPct(r.plan)}%`}
                  {r.planAffected ? "*" : ""}
                </span>
                <span className={cn(r.cumAffected && "text-warning italic")}>
                  Kum.{" "}
                  {r.planCum == null ? "\u2014" : `${formatPct(r.planCum)}%`}
                  {r.cumAffected ? "*" : ""}
                </span>
                <span>
                  Realisasi{" "}
                  {r.realCum == null ? "\u2014" : `${fmt.format(r.realCum)}%`}
                </span>
                <span
                  className={cn(
                    r.dev != null && r.dev < 0 && "text-danger",
                    r.dev != null && r.dev > 0 && "text-success",
                  )}
                >
                  Deviasi {dev(r.dev)}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
