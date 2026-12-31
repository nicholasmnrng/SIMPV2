import Link from "next/link";
import { Panel } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { OwnerHeader } from "@/features/owner/components/owner-views";
import { loadOfficialProject } from "@/features/owner/official-data";
import { canManageTeam } from "@/features/team/team";
import { Header, stateNotice } from "@/features/rab/components/contract-views";
import { formatEventTime } from "@/features/team/history";
import { formatDateLong } from "@/lib/format";
import { cn } from "@/lib/utils";
import { createSupabaseServerClient } from "@/shared/supabase/server";
import { MAX_ATTACHMENT_DAYS } from "../attachments";
import { defaultRange } from "../build";
import {
  type DocumentContext,
  loadDocumentContext,
  periodTitle,
} from "../context";
import {
  defaultSettings,
  DOCUMENT_KINDS,
  type DocumentKind,
  type DocumentSettings,
  KIND_LABEL,
  SETTING_FIELDS,
  SETTING_LABEL,
} from "../settings";
import { AttachmentsForm } from "./attachments-form";
import { archiveHref, documentsBase } from "./document-panel";
import { SettingsForm } from "./settings-form";

const linkClass =
  "inline-flex min-h-11 items-center px-2 text-sm font-medium text-primary underline-offset-4 hover:underline";

function KindTabs({ code, current }: { code: string; current: DocumentKind }) {
  return (
    <nav aria-label="Jenis dokumen" className="flex flex-wrap gap-2">
      {DOCUMENT_KINDS.map((k) => (
        <Link
          key={k}
          href={`${documentsBase(code)}?jenis=${k}`}
          aria-current={k === current ? "page" : undefined}
          className={cn(
            "inline-flex min-h-11 items-center rounded-md px-3 text-sm font-medium",
            k === current
              ? "bg-secondary font-semibold text-secondary-foreground"
              : "text-primary hover:bg-accent",
          )}
        >
          {KIND_LABEL[k]}
        </Link>
      ))}
    </nav>
  );
}

function Archive({
  code,
  kind,
  context,
  timezone,
}: {
  code: string;
  kind: DocumentKind;
  context: DocumentContext;
  timezone: string;
}) {
  const rows = context.publications.filter((p) => p.kind === kind);
  const newest = new Map<string, number>();
  for (const p of rows)
    newest.set(p.period, Math.max(newest.get(p.period) ?? 0, p.revisionNo));
  return (
    <Panel title="Dokumen terbit" titleId="judul-terbit">
      {rows.length ? (
        <ul className="divide-y" aria-label="Dokumen terbit">
          {rows.map((p) => {
            const name = `${periodTitle(kind, p.period, formatDateLong)} R${p.revisionNo}`;
            const href = archiveHref(code, p);
            return (
              <li
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-x-3 px-4 py-2"
              >
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-[15px] font-medium">
                    {name}
                    {newest.get(p.period) === p.revisionNo ? null : (
                      <StatusBadge tone="neutral">Sudah diganti</StatusBadge>
                    )}
                  </p>
                  <p className="text-[13px] text-muted-foreground">
                    {p.issuedBy} • {formatEventTime(p.issuedAt, timezone)}
                    {p.reason ? ` • ${p.reason}` : ""}
                  </p>
                </div>
                <div className="-mx-2 flex">
                  <a
                    href={`${href}?format=pdf`}
                    target="_blank"
                    rel="noopener"
                    aria-label={`Buka PDF ${name}`}
                    className={linkClass}
                  >
                    PDF
                  </a>
                  <a
                    href={`${href}?format=xlsx`}
                    download
                    aria-label={`Unduh Excel ${name}`}
                    className={linkClass}
                  >
                    Excel
                  </a>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="px-4 py-5 text-sm text-muted-foreground">
          Belum ada {KIND_LABEL[kind].toLowerCase()} yang diterbitkan.
        </p>
      )}
    </Panel>
  );
}

function SettingsSummary({ s }: { s: DocumentSettings | undefined }) {
  if (!s)
    return (
      <p className="text-sm text-muted-foreground">
        Belum diisi. Kop dan pejabat diatur Administrator atau Team Leader.
      </p>
    );
  return (
    <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
      {SETTING_FIELDS.map((f) => (
        <div key={f}>
          <dt className="text-[13px] text-muted-foreground">
            {SETTING_LABEL[f]}
          </dt>
          <dd>{s[f] || "—"}</dd>
        </div>
      ))}
      <div className="sm:col-span-2">
        <dt className="text-[13px] text-muted-foreground">Tanda tangan</dt>
        <dd>
          <ol className="list-decimal pl-5">
            {s.signatories.map((p, i) => (
              <li key={i}>
                {p.heading}: {p.name}, {p.role}
              </li>
            ))}
          </ol>
        </dd>
      </div>
    </dl>
  );
}

/** Kop dan pejabat, dokumen terbit dan lampiran satu proyek. */
export async function DocumentsView({
  code,
  kind,
}: {
  code: string;
  kind: DocumentKind;
}) {
  const state = await loadOfficialProject(code);
  if (state.kind !== "ok" && state.kind !== "not-started")
    return stateNotice(state.kind);
  const official = state.kind === "ok" ? state.data : null;
  const project = state.kind === "ok" ? state.data.project : state.project;
  const supabase = await createSupabaseServerClient();
  const context = supabase
    ? await loadDocumentContext(supabase, project.id)
    : null;
  if (!context) return stateNotice("unavailable");
  const saved = context.settings[kind];
  const end =
    official &&
    (official.today < official.calendar.end
      ? official.today
      : official.calendar.end);
  return (
    <div className="flex flex-col gap-4">
      {context.internal ? (
        <Header
          d={{
            project,
            version: official?.current ?? null,
            canEdit: false,
            locked: await canManageTeam(project.id),
          }}
          current="dokumen"
        />
      ) : (
        <OwnerHeader project={project} current="dokumen" />
      )}
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
        <KindTabs code={project.code} current={kind} />
        <Archive
          code={project.code}
          kind={kind}
          context={context}
          timezone={project.timezone}
        />
        {context.internal ? (
          <Panel
            title={`Kop dan pejabat ${KIND_LABEL[kind].toLowerCase()}`}
            titleId="judul-kop"
            bodyClassName="px-4 py-4"
          >
            {context.canEdit ? (
              <>
                <p className="mb-4 text-sm text-muted-foreground">
                  {saved
                    ? "Perubahan berlaku untuk dokumen berikutnya. Dokumen yang sudah terbit tidak berubah."
                    : "Belum disimpan. Periksa isian awal dari identitas kontrak, lalu lengkapi nama pejabat."}
                </p>
                <SettingsForm
                  key={kind}
                  projectId={project.id}
                  kind={kind}
                  revision={saved?.revision ?? 0}
                  initial={saved?.content ?? defaultSettings(context.contract)}
                />
              </>
            ) : (
              <SettingsSummary s={saved?.content} />
            )}
          </Panel>
        ) : null}
        {official && end ? (
          <Panel
            title="Lampiran"
            titleId="judul-lampiran"
            bodyClassName="flex flex-col gap-3 px-4 py-4"
          >
            <p className="text-sm text-muted-foreground">
              Rekap tenaga kerja, material, kendala dan foto dari laporan harian
              yang disetujui.
            </p>
            <AttachmentsForm
              base={documentsBase(project.code)}
              initial={defaultRange(end)}
              min={official.calendar.start}
              max={official.calendar.end}
              maxDays={MAX_ATTACHMENT_DAYS}
            />
          </Panel>
        ) : null}
      </div>
    </div>
  );
}
