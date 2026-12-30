import {
  dbNumberToInput,
  inputToDbNumber,
} from "@/features/rab/contract-input";
import { PRICE_DP, VOLUME_DP } from "@/features/rab/decimal";
import type { RabRow } from "@/features/rab/types";
import {
  deserializeSchedule,
  type ScheduleEntries,
} from "@/features/schedule/engine";
import {
  type DbTargets,
  scheduleToTargets,
  targetsToEntries,
} from "@/features/schedule/targets";
import { codePaths } from "@/features/rab/calc";
import { EMPTY_EDIT, parseInput } from "./engine";
import type { ContractChange, ItemEdit } from "./types";

/*
 * Isian dokumen perubahan <-> save_contract_change. Angka dikirim sebagai teks
 * desimal bertitik; isian tidak sah tidak pernah dikirim.
 */

type DbEdit = {
  add?: string;
  reduce?: string;
  price?: string;
  removed?: boolean;
};

type DbAdded = {
  id: string;
  parentId: string | null;
  code: string;
  description: string;
  unit: string;
  volume: string;
  unitPrice: string;
};

export type ChangeData = {
  kind: string;
  source_id: string | null;
  number: string;
  doc_date: string;
  effective_date: string;
  reason: string;
  duration_days: number | null;
  official_value: string;
  edits: Record<string, DbEdit>;
  added: DbAdded[];
  targets: DbTargets | null;
};

export type ChangeDataResult =
  { ok: true; data: ChangeData } | { ok: false; message: string };

export function toChangeData(c: ContractChange): ChangeDataResult {
  const paths = codePaths(c.base.rows);
  const edits: Record<string, DbEdit> = {};
  for (const [id, e] of Object.entries(c.edits)) {
    const bad =
      !parseInput(e.add, VOLUME_DP).ok ||
      !parseInput(e.reduce, VOLUME_DP).ok ||
      !parseInput(e.price, PRICE_DP).ok;
    if (bad)
      return {
        ok: false,
        message: `Belum tersimpan: angka pekerjaan ${paths.get(id) ?? ""} belum sah.`,
      };
    const out: DbEdit = {};
    if (e.add.trim()) out.add = inputToDbNumber(e.add);
    if (e.reduce.trim()) out.reduce = inputToDbNumber(e.reduce);
    if (e.price.trim()) out.price = inputToDbNumber(e.price);
    if (e.removed) out.removed = true;
    if (Object.keys(out).length) edits[id] = out;
  }
  const duration = c.durationDays.trim();
  const days = duration === "" ? null : Number(duration);
  if (days !== null && !(Number.isInteger(days) && days > 0))
    return {
      ok: false,
      message: "Belum tersimpan: durasi baru harus bilangan bulat hari.",
    };
  if (!parseInput(c.officialValue, PRICE_DP).ok)
    return {
      ok: false,
      message: "Belum tersimpan: nilai kontrak resmi belum sah.",
    };
  return {
    ok: true,
    data: {
      kind: c.kind,
      source_id: c.sourceId,
      number: c.number,
      doc_date: c.docDate,
      effective_date: c.effectiveDate,
      reason: c.reason,
      duration_days: days,
      official_value: inputToDbNumber(c.officialValue),
      edits,
      added: c.added.map((r) => ({
        id: r.id,
        parentId: r.parentId,
        code: r.code,
        description: r.description,
        unit: r.unit,
        volume: inputToDbNumber(r.volume),
        unitPrice: inputToDbNumber(r.unitPrice),
      })),
      targets: c.scheduleSeed
        ? scheduleToTargets(deserializeSchedule(c.scheduleSeed))
        : null,
    },
  };
}

const field = (v: unknown, k: string): unknown =>
  typeof v === "object" && v !== null ? Reflect.get(v, k) : undefined;
const text = (v: unknown) => (typeof v === "string" ? v : "");
const entries = (v: unknown): [string, unknown][] =>
  typeof v === "object" && v !== null ? Object.entries(v) : [];

export function editsFromDb(v: unknown): Record<string, ItemEdit> {
  return Object.fromEntries(
    entries(v).map(([id, e]) => [
      id,
      {
        ...EMPTY_EDIT,
        add: dbNumberToInput(text(field(e, "add"))),
        reduce: dbNumberToInput(text(field(e, "reduce"))),
        price: dbNumberToInput(text(field(e, "price"))),
        removed: field(e, "removed") === true,
      },
    ]),
  );
}

export function addedFromDb(v: unknown): RabRow[] {
  return (Array.isArray(v) ? v : []).map((a: unknown) => ({
    id: text(field(a, "id")),
    parentId: text(field(a, "parentId")) || null,
    kind: "item",
    code: text(field(a, "code")),
    description: text(field(a, "description")),
    unit: text(field(a, "unit")),
    volume: dbNumberToInput(text(field(a, "volume"))),
    unitPrice: dbNumberToInput(text(field(a, "unitPrice"))),
  }));
}

export function targetsFromDb(v: unknown): ScheduleEntries | undefined {
  if (v === null || v === undefined) return undefined;
  return targetsToEntries(
    entries(v).flatMap(([id, weeks]) =>
      entries(weeks).map(([week, p]) => ({
        work_item_id: id,
        week: Number(week),
        proportion: text(p),
      })),
    ),
  );
}
