"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, fieldClass, FormMessage } from "@/components/ui/form-field";
import type { FormState } from "@/shared/form-state";
import { saveContractRounding } from "../actions";
import { formatScaled } from "../decimal";
import { ROUNDING_METHODS, ROUNDING_UNITS } from "../rounding";

/** K5.9 • Tanpa pilihan bawaan: cara dan kelipatan dibaca dari dokumen kontrak. */
export function RoundingForm({
  versionId,
  revision,
  active,
  operationId,
}: {
  versionId: string;
  revision: number;
  /** Ada ketentuan berlaku yang dapat dicabut. */
  active: boolean;
  operationId: string;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(
    saveContractRounding,
    {},
  );
  const e = state.errors ?? {};
  const was = state.values ?? {};
  const id = (name: string) => `${name}-${versionId}`;
  return (
    <form
      action={action}
      data-gagal-simpan={state.status === "error" || undefined}
      noValidate
      className="flex flex-col gap-3 pb-2"
    >
      <FormMessage status={state.status}>{state.message}</FormMessage>
      <input type="hidden" name="versionId" value={versionId} />
      <input type="hidden" name="expectedRevision" value={revision} />
      <input type="hidden" name="operationId" value={operationId} />
      <p className="text-muted-foreground">
        Isi sesuai dokumen kontrak. Pembulatan dikenakan pada total termasuk
        pajak dan tidak mengubah volume, harga maupun bobot.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id={id("cara")} label="Cara pembulatan" error={e.method}>
          {(a) => (
            <select
              {...a}
              key={was.method}
              name="method"
              defaultValue={was.method ?? ""}
              className={fieldClass}
            >
              <option value="">Pilih cara</option>
              {Object.entries(ROUNDING_METHODS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
              {active ? <option value="cabut">Cabut ketentuan</option> : null}
            </select>
          )}
        </Field>
        <Field id={id("kelipatan")} label="Kelipatan" error={e.unit}>
          {(a) => (
            <select
              {...a}
              key={was.unit}
              name="unit"
              defaultValue={was.unit ?? ""}
              className={fieldClass}
            >
              <option value="">Pilih kelipatan</option>
              {ROUNDING_UNITS.map((unit) => (
                <option key={unit} value={unit}>
                  Rp{formatScaled(BigInt(unit), 0)}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <Field
        id={id("dasar")}
        label="Dasar ketentuan"
        error={e.basis}
        hint="Pasal atau nomor dokumen kontrak. Tercetak pada laporan mingguan dan bulanan."
      >
        {(a) => (
          <input
            {...a}
            name="basis"
            defaultValue={was.basis ?? ""}
            maxLength={300}
            className={fieldClass}
          />
        )}
      </Field>
      {revision > 0 ? (
        <Field
          id={id("alasan")}
          label="Alasan perubahan"
          error={e.reason}
          hint="Dokumen yang sudah terbit tidak berubah."
        >
          {(a) => (
            <input
              {...a}
              name="reason"
              defaultValue={was.reason ?? ""}
              maxLength={500}
              className={fieldClass}
            />
          )}
        </Field>
      ) : null}
      <Button type="submit" disabled={pending} className="self-start">
        Simpan Ketentuan
      </Button>
    </form>
  );
}
