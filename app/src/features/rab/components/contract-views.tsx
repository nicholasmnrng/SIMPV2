import { Lock } from "lucide-react";
import { redirect } from "next/navigation";
import type * as React from "react";
import { PageNotice } from "@/components/app-shell/page-notice";
import { ProjectPageHeader } from "@/components/app-shell/project-page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatEventTime } from "@/features/team/history";
import { formatDateLong } from "@/lib/format";
import {
  type ContractData,
  type ContractState,
  loadContract,
} from "../contract";
import {
  durationDays,
  IDENTITY_FIELDS,
  IDENTITY_LABEL,
  type IdentityField,
  missingIdentity,
} from "../contract-input";
import { formatScaled, parseDecimal, PRICE_DP } from "../decimal";
import { ContractForm } from "./contract-form";
import { DbRabWorkspace } from "./db-rab-workspace";

/** Pemberitahuan untuk state selain "ok" (dipakai juga halaman Jadwal). */
export function stateNotice(
  kind: Exclude<ContractState["kind"], "ok">,
): React.ReactElement {
  switch (kind) {
    case "signed-out":
      redirect("/masuk");
    case "unconfigured":
      return (
        <PageNotice title="Layanan belum dikonfigurasi">
          Supabase lokal belum disiapkan untuk aplikasi ini.
        </PageNotice>
      );
    case "unavailable":
      return (
        <PageNotice title="Data kontrak belum dapat dimuat">
          Belum tersambung ke server. Muat ulang halaman untuk mencoba lagi.
        </PageNotice>
      );
    case "not-found":
      return (
        <PageNotice title="Proyek tidak ditemukan">
          Proyek ini tidak ada atau tidak ditugaskan kepada Anda.
        </PageNotice>
      );
    case "forbidden":
      return (
        <PageNotice title="Kontrak tidak tersedia">
          Data kontrak dan RAB hanya untuk Administrator dan tim internal
          proyek.
        </PageNotice>
      );
  }
}

/** Muat kontrak; elemen = tampilkan pemberitahuan yang dikembalikan. */
async function load(code: string): Promise<ContractData | React.ReactElement> {
  const state = await loadContract(code);
  return state.kind === "ok" ? state.data : stateNotice(state.kind);
}

export function lockedNote(d: ContractData): string {
  if (d.project.status === "arsip")
    return "Proyek diarsipkan dan hanya dapat dibaca.";
  if (d.locked)
    return "Kontrak proyek aktif hanya dapat dibaca. Perubahan melalui CCO atau addendum.";
  return "Hanya Administrator dan Team Leader proyek ini yang dapat mengubah kontrak dan RAB.";
}

export function Header({
  d,
  current,
  badge,
  note,
}: {
  d: Pick<ContractData, "canEdit" | "locked"> & {
    project: Pick<ContractData["project"], "code" | "name">;
    /** null = halaman yang tidak terikat satu versi kontrak. */
    version: Pick<ContractData["version"], "label" | "versionNo"> | null;
  };
  current:
    | "dashboard"
    | "kontrak"
    | "rab"
    | "jadwal"
    | "cco"
    | "laporan"
    | "dokumen"
    | "tim";
  /** Pengganti lencana hak ubah, misalnya status proyek. */
  badge?: React.ReactNode;
  /** Keterangan tambahan setelah kode proyek. */
  note?: string;
}) {
  const base = `/akun/proyek/${encodeURIComponent(d.project.code)}`;
  const showAccess =
    current === "kontrak" || current === "rab" || current === "jadwal";
  const tabs = [
    ["dashboard", "Dashboard"],
    ["kontrak", "Identitas kontrak"],
    ["rab", "RAB"],
    ["jadwal", "Jadwal"],
    ["cco", "CCO & Addendum"],
    ["laporan", "Laporan"],
    ["dokumen", "Dokumen"],
  ].map(([id, label]) => ({
    href: `${base}/${id}`,
    label: label ?? "",
    active: id === current,
  }));
  // Pengelolaan tim hanya untuk Administrator dan Team Leader (UX-03).
  if (d.canEdit || d.locked)
    tabs.push({ href: base, label: "Tim proyek", active: current === "tim" });
  return (
    <ProjectPageHeader
      name={d.project.name}
      badge={
        badge ??
        (!showAccess ? null : d.canEdit ? (
          <StatusBadge tone="info">Draf • dapat diubah</StatusBadge>
        ) : (
          <StatusBadge tone="neutral" icon={Lock}>
            Hanya baca
          </StatusBadge>
        ))
      }
      meta={`${d.project.code}${
        d.version ? ` • ${d.version.label} (versi ${d.version.versionNo})` : ""
      }${note ? ` • ${note}` : ""}`}
      tabs={tabs}
    />
  );
}

function shownValue(f: IdentityField, v: string): string {
  if (!v) return "Belum diisi";
  if (f === "documentDate" || f === "startDate" || f === "endDate")
    return formatDateLong(v);
  if (f === "officialValue") {
    // Komponen server: format langsung dari desimal (bukan helper modul klien).
    const p = parseDecimal(v, PRICE_DP);
    return p.ok
      ? `Rp${formatScaled(p.scaled, PRICE_DP, { min: 2, max: 2 })}`
      : v;
  }
  if (f === "taxRate") return `${v}%`;
  return v;
}

/** PR-01: identitas kontrak, durasi inklusif dan isian yang masih kosong. */
export async function ContractIdentityView({ code }: { code: string }) {
  const d = await load(code);
  if (!("project" in d)) return d;
  const missing = missingIdentity(d.identity);
  const days = durationDays(d.identity.startDate, d.identity.endDate);
  return (
    <div className="flex flex-col gap-4">
      <Header d={d} current="kontrak" />
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        <section
          aria-label="Kelengkapan"
          className="rounded-lg border bg-card px-4 py-3 text-sm"
        >
          <p>
            Durasi pelaksanaan:{" "}
            <span className="font-semibold">
              {days == null ? "—" : `${days} hari kalender`}
            </span>
            {days == null
              ? " (isi tanggal mulai dan selesai)"
              : " (termasuk hari pertama dan terakhir)"}
          </p>
          <p className={missing.length ? "text-warning" : "text-success"}>
            {missing.length
              ? `Masih perlu dilengkapi: ${missing.map((f) => IDENTITY_LABEL[f]).join(", ")}. Draf tetap dapat disimpan; proyek baru dapat diaktivasi setelah identitas lengkap.`
              : "Identitas kontrak lengkap."}
          </p>
        </section>
        <section className="rounded-lg border bg-card px-4 py-3">
          {d.canEdit ? (
            <ContractForm
              projectId={d.project.id}
              revision={d.identityRevision}
              operationId={d.operationIds.identity}
              identity={d.identity}
            />
          ) : (
            <>
              <p role="note" className="mb-3 text-sm text-muted-foreground">
                {lockedNote(d)}
              </p>
              <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
                {IDENTITY_FIELDS.map((f) => (
                  <div key={f}>
                    <dt className="text-[13px] text-muted-foreground">
                      {IDENTITY_LABEL[f]}
                    </dt>
                    <dd className="font-medium">
                      {shownValue(f, d.identity[f])}
                    </dd>
                  </div>
                ))}
              </dl>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

/** PR-02: RAB draf dari database dengan editor T01 dan impor Excel kantor. */
export async function RabView({ code }: { code: string }) {
  const d = await load(code);
  if (!("project" in d)) return d;
  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      <Header d={d} current="rab" />
      {d.lastImport ? (
        <p className="text-[13px] text-muted-foreground">
          Impor terakhir: {d.lastImport.fileName} oleh {d.lastImport.actor},{" "}
          {formatEventTime(d.lastImport.occurredAt, d.project.timezone)}
        </p>
      ) : null}
      <DbRabWorkspace
        projectId={d.project.id}
        code={d.project.code}
        name={d.project.name}
        canEdit={d.canEdit}
        lockedNote={lockedNote(d)}
        versionLabel={`${d.version.label} • v${d.version.versionNo}`}
        rabRevision={d.version.rabRevision}
        contract={{
          number: d.identity.documentNumber,
          taxLabel: d.version.taxLabel,
          taxRatePct: d.identity.taxRate,
          officialValue: d.identity.officialValue || null,
        }}
        rows={d.rows}
      />
    </div>
  );
}
