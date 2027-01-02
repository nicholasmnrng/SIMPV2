"use client";

import { useRouter } from "next/navigation";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, fieldClass } from "@/components/ui/form-field";
import type { FormState } from "@/shared/form-state";
import { saveContractIdentity } from "../actions";
import { IDENTITY_LABEL, type IdentityField } from "../contract-input";

type Kind = "text" | "date" | "year" | "decimal";
const GROUPS: { title: string; fields: [IdentityField, Kind, string?][] }[] = [
  {
    title: "Pekerjaan",
    fields: [
      ["location", "text", "Kabupaten/kota dan lokasi pekerjaan"],
      ["fiscalYear", "year"],
      ["agency", "text", "Instansi pemilik pekerjaan"],
    ],
  },
  {
    title: "Dokumen kontrak",
    fields: [
      ["documentNumber", "text"],
      ["documentDate", "date"],
      ["startDate", "date"],
      [
        "endDate",
        "date",
        "Durasi dihitung termasuk hari pertama dan terakhir.",
      ],
    ],
  },
  {
    title: "Nilai dan pihak",
    fields: [
      [
        "officialValue",
        "decimal",
        "Nilai resmi sesuai dokumen (termasuk PPN). Boleh kosong bila belum ditetapkan.",
      ],
      ["taxRate", "decimal", "Persen sesuai kontrak, mis. 11."],
      ["consultant", "text"],
      ["contractor", "text"],
    ],
  },
];

/** PR-01: identitas kontrak. Draf boleh belum lengkap; isian yang diisi harus sah. */
export function ContractForm({
  projectId,
  revision,
  operationId,
  identity,
}: {
  projectId: string;
  revision: number;
  operationId: string;
  identity: Record<IdentityField, string>;
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState<FormState, FormData>(
    saveContractIdentity,
    {},
  );
  // Gagal: isian pengguna dipertahankan. Berhasil: nilai tersimpan dari server.
  const value = (f: IdentityField) =>
    state.status === "error" ? (state.values?.[f] ?? "") : identity[f];
  const e = state.errors ?? {};

  return (
    <form
      action={action}
      data-gagal-simpan={state.status === "error" || undefined}
      noValidate
      className="flex flex-col gap-4"
      aria-label="Identitas kontrak"
    >
      <FormMessage status={state.status}>{state.message}</FormMessage>
      {e.stale ? (
        <Button
          type="button"
          variant="outline"
          className="self-start"
          onClick={() => router.refresh()}
        >
          Muat ulang data kontrak
        </Button>
      ) : null}
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="expectedRevision" value={revision} />
      <input type="hidden" name="operationId" value={operationId} />
      {GROUPS.map((g) => (
        <fieldset key={g.title} className="grid gap-3 sm:grid-cols-2">
          <legend className="mb-1 text-sm font-semibold">{g.title}</legend>
          {g.fields.map(([f, kind, hint]) => (
            <Field
              key={f}
              id={`contract-${f}`}
              label={IDENTITY_LABEL[f]}
              error={e[f]}
              hint={hint}
            >
              {(a) => (
                <input
                  {...a}
                  name={f}
                  type={kind === "date" ? "date" : "text"}
                  inputMode={
                    kind === "year"
                      ? "numeric"
                      : kind === "decimal"
                        ? "decimal"
                        : undefined
                  }
                  defaultValue={value(f)}
                  className={fieldClass}
                />
              )}
            </Field>
          ))}
        </fieldset>
      ))}
      <Button type="submit" disabled={pending} className="self-start">
        {pending ? "Menyimpan…" : "Simpan identitas"}
      </Button>
    </form>
  );
}
