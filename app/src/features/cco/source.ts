"use client";
import { createContext, useContext } from "react";
import type { RabProject } from "@/features/rab/types";
import type {
  SchedulePersistence,
  ScheduleVariant,
} from "@/features/schedule/components/schedule-workspace";
import type { OfficialRealization } from "./data";
import type { EffectiveContract } from "./derive";
import type { ChangeEvaluation, VersionEntry } from "./engine";
import type { ChangeKind, ContractChange } from "./types";

/** Kesalahan yang pesannya boleh ditampilkan ke pengguna. */
export class ChangeError extends Error {}

export interface DraftHeader {
  kind: ChangeKind;
  number: string;
  docDate: string;
  effectiveDate: string;
  reason: string;
  supportDoc: string;
  durationDays: string;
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
    | "edits"
    | "added"
  >
>;

/** Tindakan perubahan kontrak. Yang gagal melempar ChangeError. */
export interface ChangeActions {
  /** Draf baru dari kontrak yang berlaku; mengembalikan ID-nya. */
  create: (header: DraftHeader) => Promise<string>;
  /** Ubah isian draf di layar; belum tersimpan sampai `save`. */
  edit: (id: string, patch: DraftPatch) => void;
  save: (id: string) => Promise<void>;
  discard: (id: string) => Promise<void>;
  /** CCO menjadi usulan; addendum dan revisi jadwal menjadi disahkan. */
  record: (id: string) => Promise<void>;
  toAddendum: (id: string) => Promise<string>;
  activate: (id: string) => Promise<void>;
  isDirty: (id: string) => boolean;
  newItemId: () => string;
  /** Impor tabel CCO format kantor (CC-03). */
  importTool: (change: ContractChange) => React.ReactNode;
}

/**
 * Sumber data komponen CCO & Addendum: contoh T01 atau database (T09), sehingga
 * tabel, perbandingan dan jadwalnya memakai komponen yang sama.
 */
export interface ChangeSource {
  simulated: boolean;
  today: string;
  project: RabProject;
  changes: ContractChange[];
  realization: OfficialRealization;
  effective: EffectiveContract;
  timeline: VersionEntry[];
  /** null = hanya baca. */
  actions: ChangeActions | null;
  /** Berkas pendukung dan pengesahan (CC-02); null = nama berkas contoh. */
  files:
    ((change: ContractChange, editable: boolean) => React.ReactNode) | null;
  schedule: (
    change: ContractChange,
    ev: ChangeEvaluation,
    base: boolean,
  ) => { variant: ScheduleVariant } | { persistence: SchedulePersistence };
}

const Context = createContext<ChangeSource | null>(null);
export const ChangeSourceProvider = Context.Provider;

export function useChangeSource(): ChangeSource {
  const source = useContext(Context);
  if (!source) throw new Error("ChangeSourceProvider belum dipasang.");
  return source;
}
