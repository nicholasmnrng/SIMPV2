"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  BASIS_UNAVAILABLE,
  basisNote,
  officialByWeek,
} from "@/features/measurement/progress";
import type { RabContract, RabProject, RabRow } from "@/features/rab/types";
import { buildCalendar } from "@/features/schedule/calendar";
import {
  type ScheduleEntries,
  serializeSchedule,
} from "@/features/schedule/engine";
import { contractCalendarInput } from "@/features/schedule/targets";
import { useHydrated } from "@/lib/use-hydrated";
import { newUuid } from "@/lib/uuid";
import {
  activateChange,
  type ChangeResult,
  discardChange,
  recordChange,
  saveChange,
} from "../change-actions";
import type { DbChange } from "../changes";
import type { OfficialRealization } from "../data";
import { calendarOf, scheduleEntriesOf } from "../derive";
import type { VersionEntry } from "../engine";
import { toChangeData } from "../payload";
import {
  type ChangeActions,
  ChangeError,
  type ChangeSource,
  ChangeSourceProvider,
} from "../source";
import type { ContractChange, VersionBase } from "../types";
import { CcoWorkspace } from "./cco-workspace";
import { ChangeFiles } from "./change-files";
import { ChangeImportButton } from "./change-import-dialog";

export interface DbCcoProps {
  projectId: string;
  code: string;
  name: string;
  draft: boolean;
  canEdit: boolean;
  today: string;
  versionLabel: string;
  startDate: string;
  endDate: string;
  contract: Pick<
    RabContract,
    "number" | "taxLabel" | "taxRatePct" | "officialValue"
  >;
  rows: RabRow[];
  changes: DbChange[];
  timeline: VersionEntry[];
  realization: OfficialRealization;
}

/** Draf di layar beserta versi yang menjadi dasarnya. */
interface Local {
  change: DbChange;
  dirty: boolean;
}

const DRAFT_FIELDS = [
  "number",
  "docDate",
  "effectiveDate",
  "reason",
  "durationDays",
  "officialValue",
  "edits",
  "added",
  "scheduleSeed",
] as const;

/** Isian layar di atas data server; berkas selalu dari server. */
function merge(server: DbChange, local: Local | undefined): DbChange {
  if (!local) return server;
  // Sudah tersimpan dan server sudah memuatnya: pakai data server.
  if (!local.dirty && server.draftVersion >= local.change.draftVersion)
    return server;
  if (server.status !== "draf") return server;
  const own = Object.fromEntries(DRAFT_FIELDS.map((k) => [k, local.change[k]]));
  return { ...server, ...own, draftVersion: local.change.draftVersion };
}

const check = (r: ChangeResult) => {
  if (r.status === "error") throw new ChangeError(r.message);
};

const EMPTY_DOC = {
  number: "",
  docDate: "",
  effectiveDate: "",
  reason: "",
  supportDoc: "",
  approvalDoc: "",
  durationDays: "",
  officialValue: "",
  edits: {},
  added: [],
  status: "draf",
  activatedAt: null,
  versionLabel: "",
  sourceId: null,
  createdAt: "",
  updatedAt: "",
} as const;

/**
 * CCO & Addendum di atas database (T09) dengan komponen T01. Isian draf disimpan
 * utuh lewat Simpan draf dan ditolak bila orang lain sudah mengubahnya.
 */
export function DbCcoWorkspace(props: DbCcoProps) {
  const hydrated = useHydrated();
  const router = useRouter();
  const [locals, setLocals] = useState<Record<string, Local>>({});
  const latest = useRef(locals);
  const operations = useRef(new Map<string, string>());
  const setLocal = (id: string, next: Local | null) => {
    const all = { ...latest.current };
    if (next) all[id] = next;
    else delete all[id];
    latest.current = all;
    setLocals(all);
  };

  const dirty = Object.values(locals).some((l) => l.dirty);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const project = useMemo<RabProject>(
    () => ({
      slug: `db:${props.code}`,
      code: props.code,
      name: props.name,
      contract: {
        status: props.draft ? "draf" : "aktif",
        version: props.versionLabel,
        ...props.contract,
      },
      rows: props.rows,
    }),
    [
      props.code,
      props.name,
      props.draft,
      props.versionLabel,
      props.contract,
      props.rows,
    ],
  );
  const changes = useMemo(
    () => props.changes.map((c) => merge(c, locals[c.id])),
    [props.changes, locals],
  );
  const effective = useMemo(
    () => ({
      project,
      rows: props.rows,
      change: null,
      calendar: contractCalendarInput(props.startDate, props.endDate),
    }),
    [project, props.rows, props.startDate, props.endDate],
  );

  if (!hydrated)
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Memuat perubahan kontrak…
      </p>
    );

  const find = (id: string): DbChange => {
    const c = changes.find((x) => x.id === id);
    if (!c)
      throw new ChangeError("Perubahan tidak ditemukan. Muat ulang halaman.");
    return merge(c, latest.current[id]);
  };
  const isDirty = (id: string) => locals[id]?.dirty ?? false;

  /** Simpan isian; mengembalikan versi draf yang tersimpan. */
  const persist = async (change: DbChange): Promise<number> => {
    const payload = toChangeData(change);
    if (!payload.ok) throw new ChangeError(payload.message);
    const res = await saveChange({
      projectId: props.projectId,
      changeId: change.id,
      expectedVersion: change.draftVersion,
      data: payload.data,
    });
    if (res.status === "error") throw new ChangeError(res.message);
    // Isian yang diketik selama menyimpan tetap tertunda di atas versi baru.
    const now = latest.current[change.id];
    const newer = now !== undefined && now.change !== change ? now : null;
    setLocal(change.id, {
      change: { ...(newer?.change ?? change), draftVersion: res.draftVersion },
      dirty: newer !== null,
    });
    return res.draftVersion;
  };
  const flush = async (id: string): Promise<number> => {
    const local = latest.current[id];
    return local?.dirty ? persist(local.change) : find(id).draftVersion;
  };
  /** Percobaan ulang setelah koneksi putus memakai ID operasi yang sama. */
  const decide = async (
    id: string,
    kind: string,
    task: (operationId: string) => Promise<ChangeResult>,
  ) => {
    const key = `${kind}:${id}`;
    const operationId = operations.current.get(key) ?? newUuid();
    operations.current.set(key, operationId);
    const res = await task(operationId);
    operations.current.delete(key);
    check(res);
  };
  const create = async (
    header: Partial<ContractChange> & Pick<ContractChange, "kind">,
  ): Promise<string> => {
    const id = newUuid();
    // Kontrak dasar ditentukan server (berlaku pada tanggal berlaku).
    const base: VersionBase = {
      label: "",
      effectiveDate: "",
      rows: [],
      contract: props.contract,
      start: props.startDate,
      durationDays: 0,
      schedule: {},
    };
    const payload = toChangeData({
      ...EMPTY_DOC,
      added: [],
      id,
      slug: project.slug,
      base,
      ...header,
    });
    if (!payload.ok) throw new ChangeError(payload.message);
    check(
      await saveChange({
        projectId: props.projectId,
        changeId: id,
        expectedVersion: 0,
        data: payload.data,
      }),
    );
    return id;
  };

  const actions: ChangeActions = {
    create,
    edit: (id, patch) =>
      setLocal(id, { change: { ...find(id), ...patch }, dirty: true }),
    save: async (id) => void (await flush(id)),
    discard: async (id) => {
      check(
        await discardChange({
          changeId: id,
          draftVersion: find(id).draftVersion,
        }),
      );
      setLocal(id, null);
    },
    record: async (id) => {
      const draftVersion = await flush(id);
      await decide(id, "catat", (operationId) =>
        recordChange({ changeId: id, draftVersion, operationId }),
      );
      setLocal(id, null);
    },
    toAddendum: (id) => {
      const source = find(id);
      const known = new Set(props.rows.map((r) => r.id));
      // CC-04: pekerjaan baru di addendum beridentitas baru.
      const renamed = new Map(source.added.map((r) => [r.id, newUuid()]));
      return create({
        kind: "addendum",
        sourceId: source.id,
        effectiveDate: source.effectiveDate,
        reason: source.reason,
        durationDays: source.durationDays,
        edits: Object.fromEntries(
          Object.entries(source.edits).filter(([k]) => known.has(k)),
        ),
        added: source.added.map((r) => ({
          ...r,
          id: renamed.get(r.id) ?? newUuid(),
        })),
        ...(source.scheduleSeed
          ? {
              scheduleSeed: Object.fromEntries(
                Object.entries(source.scheduleSeed).map(([k, weeks]) => [
                  renamed.get(k) ?? k,
                  weeks,
                ]),
              ),
            }
          : {}),
      });
    },
    activate: (id) =>
      decide(id, "aktif", (operationId) =>
        activateChange({
          changeId: id,
          draftVersion: find(id).draftVersion,
          operationId,
        }),
      ),
    isDirty,
    newItemId: newUuid,
    importTool: (change) => (
      <ChangeImportButton
        changeId={change.id}
        hasContent={
          Object.keys(change.edits).length > 0 || change.added.length > 0
        }
        onApply={(r) =>
          setLocal(change.id, {
            change: { ...find(change.id), edits: r.edits, added: r.added },
            dirty: true,
          })
        }
      />
    ),
  };

  const source: ChangeSource = {
    simulated: false,
    today: props.today,
    project,
    changes,
    realization: props.realization,
    effective,
    timeline: props.timeline,
    actions: props.canEdit ? actions : null,
    files: (change, editable) => (
      <ChangeFiles
        projectId={props.projectId}
        changeId={change.id}
        kind={change.kind}
        files={props.changes.find((c) => c.id === change.id)?.files ?? []}
        editable={editable}
      />
    ),
    schedule: (change, ev, base) => {
      const rows = base ? change.base.rows : ev.finalRows;
      const known = new Set(rows.map((r) => r.id));
      const calendar = base
        ? {
            start: change.base.start,
            durationDays: change.base.durationDays,
          }
        : calendarOf(change, ev);
      const built = buildCalendar(calendar);
      const { weeks, basis } = props.realization;
      // PG-06: realisasi resmi pada dasar versi yang ditampilkan.
      const realization =
        built.ok && weeks?.size
          ? officialByWeek(
              rows,
              (base ? ev.workBase : ev.workNew) ?? 0n,
              weeks,
              built.calendar.weeks.length,
            )
          : null;
      const entries: ScheduleEntries = Object.fromEntries(
        Object.entries(
          base ? change.base.schedule : scheduleEntriesOf(change),
        ).filter(([id]) => known.has(id)),
      );
      return {
        persistence: {
          editable:
            props.canEdit &&
            !base &&
            change.status === "draf" &&
            !change.activatedAt,
          calendar,
          saved: { entries, basis: null, savedAt: null },
          rabChanged: false,
          readOnlyLabel: base
            ? "Versi dasar • hanya baca"
            : "Versi tercatat • hanya baca",
          readOnlyNote: base
            ? "Jadwal versi dasar tetap tersimpan sebagai riwayat."
            : "Jadwal ini bagian dari dokumen perubahan dan hanya dapat dibaca.",
          referenceDate: props.today,
          realization,
          realizationNote:
            realization && basis === undefined
              ? BASIS_UNAVAILABLE
              : basisNote(
                  base ? change.base.label : change.versionLabel,
                  realization,
                  basis ?? null,
                ),
          save: async (schedule) => {
            try {
              const next = {
                ...find(change.id),
                scheduleSeed: serializeSchedule(schedule),
              };
              setLocal(change.id, { change: next, dirty: true });
              await persist(next);
              return { ok: true, message: "Jadwal versi baru tersimpan." };
            } catch (e) {
              return {
                ok: false,
                message:
                  e instanceof ChangeError
                    ? e.message
                    : "Belum tersambung ke server. Isian tetap di tabel; coba lagi.",
              };
            }
          },
        },
      };
    },
  };
  return (
    <ChangeSourceProvider value={source}>
      <CcoWorkspace
        onOpenRab={() =>
          router.push(`/akun/proyek/${encodeURIComponent(props.code)}/rab`)
        }
      />
    </ChangeSourceProvider>
  );
}
