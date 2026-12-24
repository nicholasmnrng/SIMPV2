import "server-only";
import { randomUUID } from "node:crypto";
import { todayInZone } from "@/features/identity/membership";
import type { ProjectStatus } from "@/features/team/input";
import { createSupabaseServerClient } from "@/shared/supabase/server";
import { dbNumberToInput, type IdentityField } from "./contract-input";
import type { RabRow } from "./types";

type Supabase = NonNullable<
  Awaited<ReturnType<typeof createSupabaseServerClient>>
>;

export interface ContractData {
  project: {
    id: string;
    code: string;
    name: string;
    status: ProjectStatus;
    timezone: string;
  };
  /** Administrator atau Team Leader aktif dan proyek masih draf. */
  canEdit: boolean;
  /** Boleh mengelola (Admin/TL) tetapi proyek tidak lagi draf. */
  locked: boolean;
  identity: Record<IdentityField, string>;
  identityRevision: number;
  version: {
    id: string;
    label: string;
    versionNo: number;
    taxLabel: string;
    rabRevision: number;
  };
  rows: RabRow[];
  lastImport: { fileName: string; occurredAt: string; actor: string } | null;
  /** ID operasi baru per tampilan (anti kirim ganda). */
  operationIds: { identity: string; rab: string; import: string };
}

export type ContractState =
  | { kind: "unconfigured" }
  | { kind: "signed-out" }
  | { kind: "not-found" }
  | { kind: "forbidden" }
  | { kind: "unavailable" }
  | { kind: "ok"; data: ContractData };

/** Baris RAB versi draf dalam urutan tampil (pre-order). */
export async function loadDraftRows(
  supabase: Supabase,
  versionId: string,
): Promise<RabRow[] | null> {
  const { data, error } = await supabase
    .from("item_versions")
    .select(
      // Angka dibaca sebagai teks agar presisi numeric tidak melewati float JSON.
      "work_item_id, parent_item_id, kind, code, description, unit, volume::text, unit_price::text",
    )
    .eq("contract_version_id", versionId)
    .order("position");
  if (error) {
    console.error("rab.load.rows", error.code);
    return null;
  }
  return data.map((r) => ({
    id: r.work_item_id,
    parentId: r.parent_item_id,
    kind: r.kind,
    code: r.code,
    description: r.description,
    unit: r.unit ?? "",
    volume: dbNumberToInput(r.volume),
    unitPrice: dbNumberToInput(r.unit_price),
  }));
}

/** Versi kontrak draf (atau terbaru) proyek. */
export async function loadVersion(supabase: Supabase, projectId: string) {
  const { data, error } = await supabase
    .from("contract_versions")
    .select(
      "id, label, version_no, status, document_number, document_date, start_date, end_date, tax_label, tax_rate::text, official_value::text, rab_revision",
    )
    .eq("project_id", projectId)
    .order("version_no", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) console.error("rab.load.version", error.code);
  return error ? undefined : data;
}

function field(changes: unknown, key: string): string | null {
  if (typeof changes !== "object" || changes === null) return null;
  const v: unknown = Reflect.get(changes, key);
  return typeof v === "string" && v ? v : null;
}

/**
 * Kontrak, identitas PR-01 dan RAB satu proyek. RLS: Administrator dan tim
 * internal membaca; Owner tidak melihat data kontrak (forbidden).
 */
export async function loadContract(code: string): Promise<ContractState> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { kind: "unconfigured" };
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { kind: "signed-out" };
  const userId = auth.user.id;

  const project = await supabase
    .from("projects")
    .select("id, code, name, status, timezone")
    .eq("code", code)
    .maybeSingle();
  if (project.error) {
    console.error("rab.load.project", project.error.code);
    return { kind: "unavailable" };
  }
  if (!project.data) return { kind: "not-found" };
  const p = project.data;

  const [profile, contract, version, lastImport, member] = await Promise.all([
    supabase.from("profiles").select("is_admin").eq("id", userId).maybeSingle(),
    supabase
      .from("contracts")
      .select("location, fiscal_year, agency, consultant, contractor, revision")
      .eq("project_id", p.id)
      .maybeSingle(),
    loadVersion(supabase, p.id),
    supabase
      .from("audit_events")
      .select("occurred_at, changes")
      .eq("project_id", p.id)
      .eq("operation", "rab.import")
      .order("occurred_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("project_members")
      .select("role, active_from, active_until")
      .eq("project_id", p.id)
      .eq("user_id", userId)
      .eq("role", "team_leader"),
  ]);
  if (
    profile.error ||
    contract.error ||
    version === undefined ||
    member.error
  ) {
    console.error("rab.load", {
      profile: profile.error?.code,
      contract: contract.error?.code,
      member: member.error?.code,
    });
    return { kind: "unavailable" };
  }
  // RLS menyembunyikan kontrak dari Owner: proyek terlihat, kontrak tidak.
  if (!contract.data || !version) return { kind: "forbidden" };

  const rows = await loadDraftRows(supabase, version.id);
  if (!rows) return { kind: "unavailable" };

  const today = todayInZone(p.timezone);
  const isLeader = member.data.some(
    (m) =>
      m.active_from <= today &&
      (m.active_until == null || m.active_until >= today),
  );
  const manager = (profile.data?.is_admin ?? false) || isLeader;
  const c = contract.data;
  const draft = p.status === "draf" && version.status === "draf";
  return {
    kind: "ok",
    data: {
      project: p,
      canEdit: manager && draft,
      locked: manager && !draft,
      identity: {
        location: c.location ?? "",
        fiscalYear: c.fiscal_year == null ? "" : String(c.fiscal_year),
        agency: c.agency ?? "",
        consultant: c.consultant ?? "",
        contractor: c.contractor ?? "",
        documentNumber: version.document_number ?? "",
        documentDate: version.document_date ?? "",
        startDate: version.start_date ?? "",
        endDate: version.end_date ?? "",
        taxRate: dbNumberToInput(version.tax_rate),
        officialValue: dbNumberToInput(version.official_value),
      },
      identityRevision: c.revision,
      version: {
        id: version.id,
        label: version.label,
        versionNo: version.version_no,
        taxLabel: version.tax_label,
        rabRevision: version.rab_revision,
      },
      rows,
      lastImport: lastImport.data
        ? {
            fileName:
              field(lastImport.data.changes, "file_name") ?? "berkas Excel",
            occurredAt: lastImport.data.occurred_at,
            actor: field(lastImport.data.changes, "actor_name") ?? "Sistem",
          }
        : null,
      operationIds: {
        identity: randomUUID(),
        rab: randomUUID(),
        import: randomUUID(),
      },
    },
  };
}
