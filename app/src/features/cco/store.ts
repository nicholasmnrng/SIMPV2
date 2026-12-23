"use client";
import { useMemo, useSyncExternalStore } from "react";
import { SIM_REFERENCE_DATE } from "@/features/projects/sim-data";
import { findRabProject } from "@/features/rab/data";
import type { RabProject, RabRow } from "@/features/rab/types";
import type { CalendarInput } from "@/features/schedule/calendar";
import { buildCalendar } from "@/features/schedule/calendar";
import {
  deserializeSchedule,
  scheduleBasis,
  type ScheduleEntries,
  summarize,
} from "@/features/schedule/engine";
import {
  readScheduleEntries,
  REVISION_PREFIX,
  setRevisionGuard,
} from "@/features/schedule/store";
import { baseFromProject, officialRealization } from "./data";
import {
  type ActivationCheck,
  activationChecks,
  type ChangeEvaluation,
  evaluateChange,
  missingFields,
  versionTimeline,
  type VersionEntry,
} from "./engine";
import { seedChanges } from "./seed";
import type { ChangeKind, ContractChange, ItemEdit } from "./types";

/** Tanggal "hari ini" simulasi, sama dengan dashboard dan laporan. */
export const TODAY = SIM_REFERENCE_DATE;

const KEY = "simp.sim.cco.v1";
type Store = Record<string, ContractChange[]>;
const EMPTY: Store = {};
let cache: Store | null = null;
const listeners = new Set<() => void>();

function snapshot(): Store {
  if (cache) return cache;
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? "{}");
    cache = raw && typeof raw === "object" ? (raw as Store) : {};
  } catch {
    cache = {};
  }
  return cache;
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY || e.key === null) {
      cache = null;
      fn();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

export class ChangeError extends Error {}

function listFor(state: Store, slug: string): ContractChange[] {
  return state[slug] ?? seedChanges(slug);
}

function write(slug: string, list: ContractChange[]): void {
  const next = { ...snapshot(), [slug]: list };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    throw new ChangeError("Belum tersimpan. Coba lagi.");
  }
  cache = next;
  listeners.forEach((l) => l());
}

function find(slug: string, id: string): ContractChange {
  const c = listFor(snapshot(), slug).find((x) => x.id === id);
  if (!c)
    throw new ChangeError("Perubahan tidak ditemukan. Muat ulang halaman.");
  return c;
}

function replace(change: ContractChange): void {
  const list = listFor(snapshot(), change.slug);
  write(
    change.slug,
    list.map((c) => (c.id === change.id ? change : c)),
  );
}

export function useChanges(slug: string): ContractChange[] {
  const state = useSyncExternalStore(subscribe, snapshot, () => EMPTY);
  return listFor(state, slug);
}

// Jadwal versi revisi hanya boleh ditulis selama drafnya masih terbuka.
setRevisionGuard((slug, version) => {
  if (typeof window === "undefined") return false;
  const id = version.slice(REVISION_PREFIX.length);
  const c = listFor(snapshot(), slug).find((x) => x.id === id);
  return c != null && c.status === "draf" && !c.activatedAt;
});

export const scheduleVersionOf = (id: string) => `${REVISION_PREFIX}${id}`;

// ---------------------------------------------------------------- turunan

export function evaluate(change: ContractChange): ChangeEvaluation {
  return evaluateChange({
    kind: change.kind,
    baseRows: change.base.rows,
    contract: {
      ...change.base.contract,
      status: "aktif",
      version: change.base.label,
    },
    edits: change.edits,
    added: change.added,
    realized: officialRealization(change.slug).volumes,
    durationBase: change.base.durationDays,
    durationText: change.durationDays,
  });
}

export function calendarOf(
  change: ContractChange,
  ev: ChangeEvaluation,
): CalendarInput {
  return {
    start: change.base.start,
    durationDays: ev.durationNew ?? change.base.durationDays,
  };
}

/** Jadwal awal versi baru: jadwal contoh, atau salinan jadwal dasar. */
export const initialScheduleOf = (change: ContractChange): ScheduleEntries =>
  change.scheduleSeed ?? change.base.schedule;

/** Jadwal versi perubahan: tersimpan bila ada, selain itu jadwal awalnya. */
export function scheduleEntriesOf(change: ContractChange): ScheduleEntries {
  return (
    (typeof window === "undefined"
      ? null
      : readScheduleEntries(change.slug, scheduleVersionOf(change.id))) ??
    initialScheduleOf(change)
  );
}

export function scheduleReadiness(
  change: ContractChange,
  ev: ChangeEvaluation,
): { ready: boolean; reasons: string[] } | null {
  const cal = buildCalendar(calendarOf(change, ev));
  if (!cal.ok) return null;
  const basis = scheduleBasis(ev.finalRows, {
    ...change.base.contract,
    status: "aktif",
    version: change.versionLabel,
  });
  const ids = new Set(ev.finalRows.map((r) => r.id));
  const schedule = new Map(
    [...deserializeSchedule(scheduleEntriesOf(change))].filter(([id]) =>
      ids.has(id),
    ),
  );
  const s = summarize(basis, schedule, cal.calendar.weeks.length);
  return { ready: s.ready, reasons: s.reasons };
}

/** Kontrak awal untuk garis waktu: dasar perubahan aktif pertama, atau data proyek. */
export function originalVersion(
  project: RabProject,
  changes: readonly ContractChange[],
): { label: string; effectiveDate: string } {
  const first = changes
    .filter((c) => c.activatedAt)
    .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate))[0];
  if (first)
    return { label: first.base.label, effectiveDate: first.base.effectiveDate };
  const base = baseFromProject(project, "");
  return {
    label: project.contract.version,
    effectiveDate: base?.start ?? "",
  };
}

export function timelineOf(
  project: RabProject,
  changes: readonly ContractChange[],
  today = TODAY,
): VersionEntry[] {
  return versionTimeline(originalVersion(project, changes), changes, today);
}

/** Versi yang berlaku pada tanggal tertentu. */
export function versionAt(
  timeline: readonly VersionEntry[],
  date: string,
): VersionEntry | undefined {
  return [...timeline].reverse().find((v) => v.effectiveDate <= date);
}

export function activationState(
  project: RabProject,
  change: ContractChange,
  changes: readonly ContractChange[],
  ev: ChangeEvaluation = evaluate(change),
): ActivationCheck[] {
  const timeline = timelineOf(project, changes);
  const atEffective =
    change.effectiveDate !== ""
      ? versionAt(timeline, change.effectiveDate)
      : undefined;
  return activationChecks(change, ev, {
    today: TODAY,
    baseAtEffective: atEffective?.label ?? timeline.at(-1)?.label ?? "",
    effectiveDates: timeline.map((v) => ({
      label: v.label,
      date: v.effectiveDate,
    })),
    closedThrough: officialRealization(project.slug).closedThrough,
    schedule: scheduleReadiness(change, ev),
  });
}

export interface EffectiveContract {
  project: RabProject;
  rows: RabRow[];
  /** Perubahan yang menghasilkan versi berlaku; null = kontrak awal. */
  change: ContractChange | null;
  calendar: CalendarInput | null;
}

/** Versi kontrak yang berlaku hari ini (simulasi), dipakai RAB dan Time Schedule. */
export function effectiveContract(
  project: RabProject,
  rows: RabRow[],
  changes: readonly ContractChange[],
): EffectiveContract {
  if (project.contract.status !== "aktif")
    return { project, rows, change: null, calendar: null };
  const timeline = timelineOf(project, changes);
  const current = versionAt(timeline, TODAY);
  const change = current?.changeId
    ? changes.find((c) => c.id === current.changeId)
    : undefined;
  if (!change) return { project, rows, change: null, calendar: null };
  const ev = evaluate(change);
  const official =
    change.kind === "jadwal"
      ? change.base.contract.officialValue
      : change.officialValue.trim() || null;
  return {
    project: {
      ...project,
      rows: ev.finalRows,
      contract: {
        ...project.contract,
        ...change.base.contract,
        version: change.versionLabel,
        officialValue: official,
      },
    },
    rows: ev.finalRows,
    change,
    calendar: calendarOf(change, ev),
  };
}

export function useEffectiveContract(
  project: RabProject,
  rows: RabRow[],
): EffectiveContract {
  const changes = useChanges(project.slug);
  return useMemo(
    () => effectiveContract(project, rows, changes),
    [project, rows, changes],
  );
}

// ---------------------------------------------------------------- tindakan

export interface DraftHeader {
  kind: ChangeKind;
  number: string;
  docDate: string;
  effectiveDate: string;
  reason: string;
  supportDoc: string;
  durationDays: string;
}

function nextLabel(
  kind: ChangeKind,
  project: RabProject,
  list: readonly ContractChange[],
): string {
  const sameKind = list.filter((c) => c.kind === kind).length + 1;
  if (kind === "cco") return `Usulan CCO-${String(sameKind).padStart(2, "0")}`;
  const versions = [
    project.contract.version,
    ...list.map((c) => c.versionLabel),
    ...list.map((c) => c.base.label),
  ]
    .map((l) => Number(/v(\d+)/.exec(l)?.[1] ?? 0))
    .filter(Number.isFinite);
  const v = Math.max(1, ...versions) + 1;
  return `${kind === "addendum" ? "Addendum" : "Revisi jadwal"} ${sameKind} • v${v}`;
}

let seq = 0;

/** Draf baru dari versi kontrak yang berlaku hari ini. Kontrak aktif tidak diubah. */
export function createDraft(slug: string, header: DraftHeader): ContractChange {
  const project = findRabProject(slug);
  if (!project || project.contract.status !== "aktif")
    throw new ChangeError(
      "Perubahan kontrak belum tersedia: kontrak awal masih berupa draf.",
    );
  const list = listFor(snapshot(), slug);
  const eff = effectiveContract(project, project.rows, list);
  const effDate =
    eff.change?.effectiveDate ?? originalVersion(project, list).effectiveDate;
  const base = baseFromProject(
    eff.project,
    effDate,
    eff.change ? scheduleEntriesOf(eff.change) : undefined,
  );
  if (!base) throw new ChangeError("Kalender kontrak dasar belum valid.");
  if (eff.calendar?.durationDays != null) {
    base.start = eff.calendar.start;
    base.durationDays = eff.calendar.durationDays;
  }
  const now = new Date().toISOString();
  const change: ContractChange = {
    id: `${slug}:chg-${Date.now().toString(36)}${(seq++).toString(36)}`,
    slug,
    ...header,
    approvalDoc: "",
    officialValue: "",
    base,
    edits: {},
    added: [],
    status: "draf",
    activatedAt: null,
    versionLabel: nextLabel(header.kind, project, list),
    sourceId: null,
    createdAt: now,
    updatedAt: now,
  };
  write(slug, [...list, change]);
  return change;
}

function assertDraft(c: ContractChange): void {
  if (c.status !== "draf" || c.activatedAt)
    throw new ChangeError(
      "Dokumen ini sudah tercatat dan hanya dapat dibaca. Buat perubahan baru bila perlu.",
    );
}

export type DraftPatch = Partial<
  Pick<
    ContractChange,
    | "number"
    | "docDate"
    | "effectiveDate"
    | "reason"
    | "supportDoc"
    | "durationDays"
    | "approvalDoc"
    | "officialValue"
  >
>;

export function updateDraft(slug: string, id: string, patch: DraftPatch): void {
  const c = find(slug, id);
  assertDraft(c);
  replace({ ...c, ...patch, updatedAt: new Date().toISOString() });
}

export function setItemEdit(
  slug: string,
  id: string,
  itemId: string,
  edit: ItemEdit | null,
): void {
  const c = find(slug, id);
  assertDraft(c);
  if (c.kind === "jadwal")
    throw new ChangeError("Revisi jadwal tidak mengubah volume atau harga.");
  if (
    edit?.removed &&
    (officialRealization(slug).volumes.get(itemId) ?? 0n) > 0n
  )
    throw new ChangeError(
      "Pekerjaan yang sudah memiliki realisasi resmi tidak dapat dihapus. Kurangi volume sampai batas realisasi atau catat keputusan terdokumentasi.",
    );
  const edits = { ...c.edits };
  if (edit) edits[itemId] = edit;
  else delete edits[itemId];
  replace({ ...c, edits, updatedAt: new Date().toISOString() });
}

export function addItem(slug: string, id: string, row: RabRow): void {
  const c = find(slug, id);
  assertDraft(c);
  if (c.kind === "jadwal")
    throw new ChangeError("Revisi jadwal tidak menambah pekerjaan.");
  replace({
    ...c,
    added: [...c.added, row],
    updatedAt: new Date().toISOString(),
  });
}

export function removeAddedItem(
  slug: string,
  id: string,
  itemId: string,
): void {
  const c = find(slug, id);
  assertDraft(c);
  replace({
    ...c,
    added: c.added.filter((r) => r.id !== itemId),
    updatedAt: new Date().toISOString(),
  });
}

/** Batalkan draf (dihapus). Dokumen tercatat tidak dapat dibatalkan dari sini. */
export function discardDraft(slug: string, id: string): void {
  const c = find(slug, id);
  assertDraft(c);
  write(
    slug,
    listFor(snapshot(), slug).filter((x) => x.id !== id),
  );
}

function assertRecordable(c: ContractChange): void {
  const missing = missingFields(c);
  if (missing.length)
    throw new ChangeError(`Lengkapi ${missing.join(", ")} terlebih dahulu.`);
  const ev = evaluate(c);
  if (ev.errorCount > 0)
    throw new ChangeError(
      `${ev.errorCount} isian belum sah. Perbaiki sebelum dicatat.`,
    );
}

/** Usulan CCO dicatat (hanya baca). Tidak mengubah kontrak. */
export function recordProposal(slug: string, id: string): void {
  const c = find(slug, id);
  assertDraft(c);
  if (c.kind !== "cco")
    throw new ChangeError("Hanya usulan CCO yang dicatat sebagai usulan.");
  assertRecordable(c);
  replace({ ...c, status: "usulan", updatedAt: new Date().toISOString() });
}

/** Catat dokumen pengesahan (addendum atau revisi jadwal). Konflik tetap menahan aktivasi. */
export function recordApproval(slug: string, id: string): void {
  const c = find(slug, id);
  assertDraft(c);
  if (c.kind === "cco")
    throw new ChangeError(
      "Usulan CCO tidak disahkan langsung. Catat addendum dari usulan ini.",
    );
  if (c.approvalDoc.trim() === "")
    throw new ChangeError("Isi dokumen pengesahan simulasi terlebih dahulu.");
  assertRecordable(c);
  replace({ ...c, status: "disahkan", updatedAt: new Date().toISOString() });
}

/** Addendum draf dari usulan CCO; dasar = versi yang berlaku hari ini. */
export function addendumFromProposal(slug: string, id: string): ContractChange {
  const src = find(slug, id);
  if (src.kind !== "cco" || src.status !== "usulan")
    throw new ChangeError(
      "Addendum dicatat dari usulan CCO yang sudah tercatat.",
    );
  const draft = createDraft(slug, {
    kind: "addendum",
    number: "",
    docDate: "",
    effectiveDate: src.effectiveDate,
    reason: src.reason,
    supportDoc: src.number,
    durationDays: src.durationDays,
  });
  const known = new Set(draft.base.rows.map((r) => r.id));
  const edits = Object.fromEntries(
    Object.entries(src.edits).filter(([k]) => known.has(k)),
  );
  const next = {
    ...draft,
    edits,
    added: src.added.map((r) => ({ ...r, id: `${r.id}~${draft.id}` })),
    sourceId: src.id,
  };
  replace(next);
  return next;
}

/** Aktivasi simulasi: hanya bila seluruh syarat terpenuhi (diperiksa ulang di sini). */
export function activate(slug: string, id: string): void {
  const project = findRabProject(slug);
  if (!project) throw new ChangeError("Proyek tidak ditemukan.");
  const c = find(slug, id);
  const list = listFor(snapshot(), slug);
  const failed = activationState(project, c, list).filter((x) => !x.ok);
  if (failed.length)
    throw new ChangeError(
      `Aktivasi ditahan: ${failed.map((f) => f.label.toLowerCase()).join("; ")}.`,
    );
  replace({
    ...c,
    activatedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
}

/** Hapus seluruh data simulasi CCO (kembali ke data contoh). */
export function resetCcoSimulation(): void {
  window.localStorage.removeItem(KEY);
  cache = null;
  listeners.forEach((l) => l());
}
