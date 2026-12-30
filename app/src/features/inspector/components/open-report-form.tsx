"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form-field";
import { openDailyReport } from "@/features/reports/daily-actions";
import type { FormState } from "@/shared/form-state";

/** LH-01: membuka laporan yang sudah ada atau membuat satu draf. */
export function OpenReportForm({
  projectId,
  code,
  date,
  label,
}: {
  projectId: string;
  code: string;
  date: string;
  label: string;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(
    openDailyReport,
    {},
  );
  return (
    <form action={action} className="flex flex-col items-start gap-2">
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="code" value={code} />
      <input type="hidden" name="date" value={date} />
      <Button type="submit" size="lg" className="h-11" disabled={pending}>
        {pending ? "Membuka…" : label}
      </Button>
      <FormMessage status={state.status}>{state.message}</FormMessage>
    </form>
  );
}
