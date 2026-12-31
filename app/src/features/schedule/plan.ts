import "server-only";
import { randomUUID } from "node:crypto";
import { todayInZone } from "@/features/identity/membership";
import {
  type ContractData,
  type ContractState,
  loadContract,
} from "@/features/rab/contract";
import type { createSupabaseServerClient } from "@/shared/supabase/server";
import { createSupabaseServerClient as serverClient } from "@/shared/supabase/server";
import type { ScheduleEntries } from "./engine";
import { planTargetRows, targetsToEntries } from "./targets";

type Supabase = NonNullable<
  Awaited<ReturnType<typeof createSupabaseServerClient>>
>;

export interface PlanInfo {
  id: string;
  label: string;
  status: "draf" | "acuan";
  revision: number;
  /** RAB disimpan ulang sesudah jadwal: hasil sinkronisasi perlu disimpan. */
  rabChanged: boolean;
  basis: unknown;
  frozenAt: string | null;
  savedAt: string | null;
}

export interface ScheduleData {
  contract: ContractData;
  plan: PlanInfo;
  entries: ScheduleEntries;
  /** Masalah aktivasi PR-06 (versi draf); null bila sudah menjadi acuan. */
  activationIssues: string[] | null;
  /** Tanggal hari ini di zona proyek (minggu berjalan). */
  today: string;
  operationIds: { save: string; import: string };
}

export type ScheduleState =
  Exclude<ContractState, { kind: "ok" }> | { kind: "ok"; data: ScheduleData };

/** Seluruh sel jadwal satu versi (teks numeric agar presisi utuh). */
export async function loadPlanTargets(
  supabase: Supabase,
  planId: string,
): Promise<ScheduleEntries | null> {
  // Satu panggilan untuk seluruh sel; hak baca diperiksa sekali di database.
  const { data, error } = await supabase.rpc("get_plan_targets", {
    p_plan: planId,
  });
  if (error) {
    console.error("schedule.load.targets", error.code);
    return null;
  }
  return targetsToEntries(planTargetRows(data));
}

export async function loadPlan(supabase: Supabase, versionId: string) {
  const { data, error } = await supabase
    .from("plans")
    .select(
      "id, label, status, revision, rab_revision, basis, frozen_at, updated_at",
    )
    .eq("contract_version_id", versionId)
    .maybeSingle();
  if (error) console.error("schedule.load.plan", error.code);
  return error ? undefined : data;
}

/**
 * Jadwal versi kontrak proyek (PR-03) di atas data kontrak T04. RLS sama
 * dengan kontrak: Administrator dan tim internal membaca; Owner tidak.
 */
export async function loadSchedule(code: string): Promise<ScheduleState> {
  const state = await loadContract(code);
  if (state.kind !== "ok") return state;
  const contract = state.data;
  const supabase = await serverClient();
  if (!supabase) return { kind: "unconfigured" };

  const plan = await loadPlan(supabase, contract.version.id);
  if (plan === undefined) return { kind: "unavailable" };
  if (!plan) return { kind: "forbidden" };
  const [entries, issues] = await Promise.all([
    loadPlanTargets(supabase, plan.id),
    plan.status === "draf"
      ? supabase.rpc("get_activation_issues", {
          p_project: contract.project.id,
        })
      : Promise.resolve(null),
  ]);
  if (!entries) return { kind: "unavailable" };
  if (issues?.error) console.error("schedule.load.issues", issues.error.code);

  return {
    kind: "ok",
    data: {
      contract,
      plan: {
        id: plan.id,
        label: plan.label,
        status: plan.status,
        revision: plan.revision,
        rabChanged:
          plan.revision > 0 &&
          plan.rab_revision !== contract.version.rabRevision,
        basis: plan.basis,
        frozenAt: plan.frozen_at,
        savedAt: plan.revision > 0 ? plan.updated_at : null,
      },
      entries,
      activationIssues: issues ? (issues.data ?? []) : null,
      today: todayInZone(contract.project.timezone),
      operationIds: { save: randomUUID(), import: randomUUID() },
    },
  };
}
