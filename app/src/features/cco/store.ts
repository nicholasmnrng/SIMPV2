"use client";
import { useMemo } from "react";
import { SIM_REFERENCE_DATE } from "@/features/projects/sim-data";
import type { RabProject, RabRow } from "@/features/rab/types";
import { calendarInput } from "@/features/schedule/data";
import { baseFromProject, officialRealization } from "./data";
import {
  activationStateOf,
  calendarOf,
  type EffectiveContract,
  evaluateWith,
  scheduleEntriesOf,
  versionAt,
} from "./derive";
import {
  type ActivationCheck,
  type ChangeEvaluation,
  type VersionEntry,
  versionTimeline,
} from "./engine";
import { seedChanges } from "./seed";
import type { ChangeSource } from "./source";
import type { ContractChange } from "./types";

/*
 * Contoh T01: dokumen perubahan sintetis yang hanya dibaca. Pembuatan sampai
 * aktivasi memakai database (T09, components/db-cco-workspace.tsx).
 */

/** Tanggal "hari ini" simulasi, sama dengan dashboard dan laporan. */
export const TODAY = SIM_REFERENCE_DATE;

export const evaluate = (change: ContractChange): ChangeEvaluation =>
  evaluateWith(change, officialRealization(change.slug));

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

export function activationState(
  project: RabProject,
  change: ContractChange,
  changes: readonly ContractChange[],
  ev: ChangeEvaluation = evaluate(change),
): ActivationCheck[] {
  return activationStateOf(change, ev, {
    timeline: timelineOf(project, changes),
    today: TODAY,
    closedThrough: officialRealization(project.slug).closedThrough,
  });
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

/** Sumber data contoh untuk komponen CCO & Addendum. */
export function useSimulatedSource(
  project: RabProject,
  rows: RabRow[],
): ChangeSource {
  return useMemo(() => {
    const changes = seedChanges(project.slug);
    const effective = effectiveContract(project, rows, changes);
    return {
      simulated: true,
      today: TODAY,
      project,
      changes,
      realization: officialRealization(project.slug),
      effective: {
        ...effective,
        calendar: effective.calendar ?? calendarInput(project.slug),
      },
      timeline: timelineOf(project, changes),
      actions: null,
      files: null,
      schedule: (change, ev, base) => ({
        variant: {
          stateVersion: `chg:${change.id}${base ? ":dasar" : ""}`,
          editable: false,
          calendar: base
            ? {
                start: change.base.start,
                durationDays: change.base.durationDays,
              }
            : calendarOf(change, ev),
          initial: base ? change.base.schedule : scheduleEntriesOf(change),
          readOnlyLabel: base
            ? "Versi lama • hanya baca"
            : "Versi tercatat • hanya baca",
          hideCcoLink: true,
        },
      }),
    };
  }, [project, rows]);
}
