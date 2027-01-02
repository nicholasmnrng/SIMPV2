"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { fieldClass } from "@/components/ui/form-field";
import { cn } from "@/lib/utils";
import type { FormState } from "@/shared/form-state";
import { endMember } from "../actions";

/** Akhiri penugasan pada tanggal terakhir bertugas; baris tidak dihapus (AK-02). */
export function EndMemberForm({
  memberId,
  memberName,
  today,
}: {
  memberId: string;
  memberName: string;
  today: string;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(
    endMember,
    {},
  );
  const id = `akhir-${memberId}`;
  return (
    <form
      action={action}
      data-gagal-simpan={state.status === "error" || undefined}
      className="flex flex-wrap items-end gap-2"
    >
      <input type="hidden" name="memberId" value={memberId} />
      <div className="flex flex-col gap-1">
        <label htmlFor={id} className="text-[13px] text-muted-foreground">
          Terakhir bertugas
        </label>
        <input
          id={id}
          type="date"
          name="activeUntil"
          min={today}
          defaultValue={state.values?.activeUntil ?? today}
          className={cn(fieldClass, "w-40")}
        />
      </div>
      <Button
        type="submit"
        variant="outline"
        disabled={pending}
        aria-label={`Akhiri penugasan ${memberName}`}
      >
        {pending ? "Menyimpan…" : "Akhiri"}
      </Button>
      {state.status === "error" && state.message ? (
        <p role="alert" className="w-full text-[13px] text-danger">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
