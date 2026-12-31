"use server";

import { refresh } from "next/cache";
import { messageForDbError } from "@/features/team/db-errors";
import { isUuid } from "@/shared/form-state";
import { createSupabaseServerClient } from "@/shared/supabase/server";

const RELOAD = "Muat ulang halaman.";

/**
 * MG-04, PG-08 • Terbitkan rekap bulan. Hak, kelengkapan dan sumber diperiksa
 * database; ID yang sama tidak menerbitkan dua kali.
 */
export async function issueRecap(input: {
  id: string;
  projectId: string;
  month: number;
  expectedVersion: number;
  sources: string[];
  reason: string;
}): Promise<{ status: "ok" | "error"; message: string }> {
  if (
    !isUuid(input?.id) ||
    !isUuid(input.projectId) ||
    !Number.isInteger(input.month) ||
    !Number.isInteger(input.expectedVersion) ||
    !Array.isArray(input.sources) ||
    !input.sources.every(isUuid)
  )
    return { status: "error", message: RELOAD };
  const supabase = await createSupabaseServerClient();
  if (!supabase)
    return { status: "error", message: "Layanan belum dikonfigurasi." };
  const { error } = await supabase.rpc("issue_monthly_recap", {
    p_id: input.id,
    p_project: input.projectId,
    p_month: input.month,
    p_expected_version: input.expectedVersion,
    p_sources: input.sources,
    p_reason: String(input.reason ?? ""),
  });
  if (error) {
    console.error("recap.issue", error.code);
    return {
      status: "error",
      message: messageForDbError(error, "Rekap belum terbit. Coba lagi."),
    };
  }
  refresh();
  return { status: "ok", message: "" };
}
