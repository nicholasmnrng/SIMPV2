import { randomUUID } from "node:crypto";
import { formatEventTime } from "@/features/team/history";
import { field, list, number, text } from "@/shared/json";
import { createSupabaseServerClient } from "@/shared/supabase/server";
import { dbNumberToInput } from "../contract-input";
import { isRoundingMethod, roundingText, rupiah } from "../rounding";
import { RoundingForm } from "./rounding-form";

const ruleText = (v: unknown) => {
  const method = field(v, "method");
  const unit = number(field(v, "unit"));
  return isRoundingMethod(method) && unit !== null
    ? `${roundingText({ method, unit })} • ${text(field(v, "basis")) ?? ""}`
    : null;
};

function status(v: unknown): { tone: string; note: string } {
  const rule = ruleText(v);
  if (text(field(v, "difference")) === null)
    return {
      tone: "text-muted-foreground",
      note: "Lengkapi RAB, tarif pajak dan nilai kontrak untuk mencocokkannya.",
    };
  if (field(v, "matches") === true)
    return {
      tone: "text-success",
      note: "Nilai resmi sama dengan hasil hitung. Pembulatan tidak diperlukan.",
    };
  if (field(v, "applied") === true)
    return { tone: "text-success", note: rule ?? "" };
  return {
    tone: "text-warning",
    note: `${
      rule
        ? `Ketentuan tercatat (${rule}) menghasilkan ${rupiah(text(field(v, "rounded")))}, bukan nilai resmi.`
        : "Selisih ini belum memiliki dasar pembulatan."
    } Dokumen mingguan, bulanan dan Time Schedule ditahan.`,
  };
}

/** K5.9 • Rincian nilai dan ketentuan pembulatan setiap versi kontrak. */
export async function ContractValues({
  projectId,
  zone,
}: {
  projectId: string;
  zone: string;
}) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("get_contract_values", {
    p_project: projectId,
  });
  if (error) console.error("rab.values", error.code);
  const versions = list(data, "versions");
  const canEdit = field(data, "can_edit") === true;
  return (
    <section
      aria-labelledby="judul-nilai"
      className="rounded-lg border bg-card px-4 py-3 text-sm"
    >
      <h2 id="judul-nilai" className="font-semibold">
        Nilai kontrak dan pembulatan
      </h2>
      {error ? (
        <p role="alert" className="mt-1 text-danger">
          Rincian nilai belum dapat dimuat. Muat ulang halaman.
        </p>
      ) : null}
      {versions.map((v) => {
        const id = text(field(v, "id")) ?? "";
        const revision = number(field(v, "rule_no")) ?? 0;
        const active = ruleText(v) !== null;
        const different =
          text(field(v, "difference")) !== null && field(v, "matches") !== true;
        const { tone, note } = status(v);
        const rate = dbNumberToInput(text(field(v, "tax_rate")));
        const history = list(v, "history");
        const rows: [string, string | null][] = [
          ["Nilai pekerjaan", text(field(v, "work"))],
          [
            `${text(field(v, "tax_label")) ?? "Pajak"}${rate ? ` ${rate}%` : ""}`,
            text(field(v, "tax")),
          ],
          ["Total hasil perhitungan", text(field(v, "total"))],
          [
            field(v, "applied") === true || !different
              ? "Penyesuaian pembulatan"
              : "Selisih tanpa dasar pembulatan",
            text(field(v, "difference")),
          ],
          ["Nilai kontrak resmi", text(field(v, "official"))],
        ];
        return (
          <div
            key={id}
            role="group"
            aria-label={text(field(v, "label")) ?? "Kontrak"}
            className="border-t py-3 first-of-type:border-t-0 last:pb-0"
          >
            <h3 className="font-medium">
              {text(field(v, "label"))} (versi {number(field(v, "version_no"))})
            </h3>
            <dl className="mt-1">
              {rows.map(([label, value], i) => (
                <div
                  key={label}
                  className="flex flex-wrap items-baseline justify-between gap-x-4 py-1"
                >
                  <dt className={i === 4 ? "font-semibold" : undefined}>
                    {label}
                  </dt>
                  <dd
                    className={`tabular ml-auto text-right ${i === 4 ? "font-semibold" : ""}`}
                  >
                    {rupiah(value)}
                  </dd>
                </div>
              ))}
            </dl>
            <p className={`mt-1 break-words ${tone}`}>{note}</p>
            {canEdit && (different || active) ? (
              <details className="mt-1">
                <summary className="flex min-h-11 cursor-pointer items-center font-medium text-primary">
                  {active
                    ? "Ubah ketentuan pembulatan"
                    : "Catat ketentuan pembulatan"}
                </summary>
                <RoundingForm
                  key={revision}
                  versionId={id}
                  revision={revision}
                  active={active}
                  operationId={randomUUID()}
                />
              </details>
            ) : null}
            {history.length ? (
              <details>
                <summary className="flex min-h-11 cursor-pointer items-center font-medium text-primary">
                  Riwayat ketentuan ({history.length})
                </summary>
                <ol className="flex flex-col gap-2">
                  {history.map((h) => (
                    <li key={number(field(h, "no"))} className="break-words">
                      {ruleText(h) ?? "Ketentuan dicabut"}
                      <span className="block text-[13px] text-muted-foreground">
                        {text(field(h, "by"))},{" "}
                        {formatEventTime(text(field(h, "at")) ?? "", zone)}
                        {text(field(h, "reason"))
                          ? ` • ${text(field(h, "reason"))}`
                          : ""}
                      </span>
                    </li>
                  ))}
                </ol>
              </details>
            ) : null}
          </div>
        );
      })}
    </section>
  );
}
