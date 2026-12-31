import { Lock } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import type * as React from "react";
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

function Notice({ title, children }: { title: string; children: string }) {
  return (
    <section className="rounded-lg border bg-card px-4 py-5">
      <h1 className="text-base font-semibold">{title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{children}</p>
    </section>
  );
}

/** Pemberitahuan untuk state selain "ok" (dipakai juga halaman Jadwal). */
export function stateNotice(
  kind: Exclude<ContractState["kind"], "ok">,
): React.ReactElement {
  switch (kind) {
    case "signed-out":
      redirect("/masuk");
    case "unconfigured":
      return (
        <Notice title="Layanan belum dikonfigurasi">
          Supabase lokal belum disiapkan untuk aplikasi ini.
        </Notice>
      );
    case "unavailable":
      return (
        <Notice title="Data kontrak belum dapat dimuat">
          Belum tersambung ke server. Muat ulang halaman untuk mencoba lagi.
        </Notice>
      );
    case "not-found":
      return (
        <Notice title="Proyek tidak ditemukan">
          Proyek ini tidak ada atau tidak ditugaskan kepada Anda.
        </Notice>
      );
    case "forbidden":
      return (
        <Notice title="Kontrak tidak tersedia">
          Data kontrak dan RAB hanya untuk Administrator dan tim internal
          proyek.
        </Notice>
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
}: {
  d: Pick<ContractData, "canEdit"> & {
    project: Pick<ContractData["project"], "code" | "name">;
    /** null = halaman yang tidak terikat satu versi kontrak. */
    version: Pick<ContractData["version"], "label" | "versionNo"> | null;
  };
  current:
    "dashboard" | "kontrak" | "rab" | "jadwal" | "cco" | "laporan" | "dokumen";
}) {
  const base = `/akun/proyek/${encodeURIComponent(d.project.code)}`;
  const tab = (href: string, label: string, active: boolean) => (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={
        active
          ? "border-b-2 border-brand px-1 pb-1 text-sm font-semibold"
          : "px-1 pb-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
      }
    >
      {label}
    </Link>
  );
  return (
    <header className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-lg font-semibold">{d.project.name}</h1>
        {current === "dashboard" ||
        current === "laporan" ||
        current === "dokumen" ||
        current === "cco" ? null : d.canEdit ? (
          <StatusBadge tone="info">Draf • dapat diubah</StatusBadge>
        ) : (
          <StatusBadge tone="neutral" icon={Lock}>
            Hanya baca
          </StatusBadge>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        {d.project.code}
        {d.version
          ? ` • ${d.version.label} (versi ${d.version.versionNo})`
          : ""}
      </p>
      <nav aria-label="Bagian proyek" className="flex flex-wrap gap-4 border-b">
        {tab("/akun", "← Proyek saya", false)}
        {tab(`${base}/dashboard`, "Dashboard", current === "dashboard")}
        {tab(`${base}/kontrak`, "Identitas kontrak", current === "kontrak")}
        {tab(`${base}/rab`, "RAB", current === "rab")}
        {tab(`${base}/jadwal`, "Jadwal", current === "jadwal")}
        {tab(`${base}/cco`, "CCO & Addendum", current === "cco")}
        {tab(`${base}/laporan`, "Laporan", current === "laporan")}
        {tab(`${base}/dokumen`, "Dokumen", current === "dokumen")}
        {tab(base, "Tim proyek", false)}
      </nav>
    </header>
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
