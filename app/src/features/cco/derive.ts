import type { RabProject, RabRow } from "@/features/rab/types";
import {
  buildCalendar,
  type CalendarInput,
} from "@/features/schedule/calendar";
import {
  deserializeSchedule,
  scheduleBasis,
  type ScheduleEntries,
  summarize,
} from "@/features/schedule/engine";
import type { OfficialRealization } from "./data";
import {
  type ActivationCheck,
  activationChecks,
  type ChangeEvaluation,
  evaluateChange,
  type VersionEntry,
} from "./engine";
import type { ContractChange } from "./types";

/*
 * Turunan murni satu dokumen perubahan. Dipakai contoh T01 dan data database
 * (T09); database tetap menentukan saat dokumen dicatat dan diaktifkan.
 */

export function evaluateWith(
  change: ContractChange,
  realization: OfficialRealization,
): ChangeEvaluation {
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
    realized: realization.volumes,
    recorded: realization.recorded,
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

/** Jadwal versi baru: isian dokumen, atau salinan jadwal dasar. */
export const scheduleEntriesOf = (change: ContractChange): ScheduleEntries =>
  change.scheduleSeed ?? change.base.schedule;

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

/** Versi yang berlaku pada tanggal tertentu. */
export function versionAt(
  timeline: readonly VersionEntry[],
  date: string,
): VersionEntry | undefined {
  return [...timeline].reverse().find((v) => v.effectiveDate <= date);
}

export function activationStateOf(
  change: ContractChange,
  ev: ChangeEvaluation,
  ctx: {
    timeline: readonly VersionEntry[];
    today: string;
    closedThrough: string | null;
  },
): ActivationCheck[] {
  const { timeline } = ctx;
  const atEffective =
    change.effectiveDate !== ""
      ? versionAt(timeline, change.effectiveDate)
      : undefined;
  return activationChecks(change, ev, {
    today: ctx.today,
    baseAtEffective: atEffective?.label ?? timeline.at(-1)?.label ?? "",
    effectiveDates: timeline.map((v) => ({
      label: v.label,
      date: v.effectiveDate,
    })),
    closedThrough: ctx.closedThrough,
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
