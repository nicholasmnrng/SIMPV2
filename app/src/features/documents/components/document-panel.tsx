import { CircleCheck, TriangleAlert } from "lucide-react";
import Link from "next/link";
import type * as React from "react";
import { Suspense } from "react";
import { Panel } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatEventTime } from "@/features/team/history";
import { loadOfficialProject } from "@/features/owner/official-data";
import { buildDocument, type BuiltDocument } from "../build";
import {
  type DocumentContext,
  latestPublication,
  loadDocumentContext,
  type Publication,
} from "../context";
import { type DocumentKind, KIND_LABEL } from "../settings";
import { FileLinks } from "./file-links";
import { PublishForm } from "./publish-form";

interface Props {
  code: string;
  kind: DocumentKind;
  /** Tanggal, nomor minggu, nomor bulan, atau "terkini" untuk jadwal. */
  period: string;
  /** Versi laporan harian yang sedang dibuka. */
  versionNo?: number;
}

export const documentsBase = (code: string) =>
  `/akun/proyek/${encodeURIComponent(code)}/dokumen`;

export const archiveHref = (code: string, p: Pick<Publication, "id">) =>
  `${documentsBase(code)}/arsip/${p.id}`;

const Frame = ({ children }: { children: React.ReactNode }) => (
  <Panel
    title="Dokumen"
    titleId="judul-dokumen"
    className="my-4"
    bodyClassName="flex flex-col gap-3 px-4 py-3 text-sm"
  >
    {children}
  </Panel>
);

function Issued({
  code,
  kind,
  p,
  timezone,
  current,
}: {
  code: string;
  kind: DocumentKind;
  p: Publication;
  timezone: string;
  current: boolean;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {current ? (
          <StatusBadge tone="success" icon={CircleCheck}>
            Terbit R{p.revisionNo}
          </StatusBadge>
        ) : (
          <StatusBadge tone="warning" icon={TriangleAlert}>
            R{p.revisionNo} memakai data lama
          </StatusBadge>
        )}
        <span className="text-[13px] text-muted-foreground">
          {p.issuedBy} • {formatEventTime(p.issuedAt, timezone)}
        </span>
      </div>
      <FileLinks
        href={archiveHref(code, p)}
        name={`${KIND_LABEL[kind]} R${p.revisionNo}`}
      />
    </div>
  );
}

function Internal({
  d,
  timezone,
  ...props
}: Props & { d: BuiltDocument; timezone: string }) {
  const { code, kind } = props;
  const last = latestPublication(d.context, kind, d.period);
  const current = last !== null && last.sourceId === d.sourceId;
  const version =
    props.versionNo === undefined ? "" : `?versi=${props.versionNo}`;
  const publish =
    d.context.canIssue && d.sourceId && !d.holds.length ? (
      <PublishForm
        key={last?.id ?? "baru"}
        code={code}
        kind={kind}
        period={d.period}
        sourceId={d.sourceId}
        revision={last?.revisionNo ?? 0}
        settingsRevision={d.settingsRevision}
      />
    ) : null;
  return (
    <Frame>
      {last ? (
        <Issued
          code={code}
          kind={kind}
          p={last}
          timezone={timezone}
          current={current}
        />
      ) : null}
      {current ? null : (
        <div className="flex flex-col gap-2">
          <p className="text-muted-foreground">
            {d.sourceId
              ? "Belum diterbitkan. Berkas di bawah bertanda pratinjau."
              : "Data belum resmi. Berkas di bawah bertanda draf."}
          </p>
          <FileLinks
            href={`${documentsBase(code)}/${kind}/${encodeURIComponent(props.period)}${version}`}
            name={`${KIND_LABEL[kind]} pratinjau`}
          />
        </div>
      )}
      {d.holds.length ? (
        <div className="rounded-md border border-warning/40 bg-warning-soft px-3 py-2">
          <p className="font-semibold">Penerbitan dokumen ditahan</p>
          <ul className="list-disc pl-5">
            {d.holds.map((h) => (
              <li key={h}>{h}</li>
            ))}
          </ul>
          {d.context.canEdit && !d.settingsRevision ? (
            <Link
              href={`${documentsBase(code)}?jenis=${kind}`}
              className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4"
            >
              Isi kop dan pejabat
            </Link>
          ) : null}
        </div>
      ) : null}
      {current && publish ? (
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center font-medium text-primary">
            Terbitkan ulang
          </summary>
          {publish}
        </details>
      ) : (
        publish
      )}
    </Frame>
  );
}

function Reader({
  context,
  timezone,
  code,
  kind,
  period,
}: Props & { context: DocumentContext; timezone: string }) {
  const last = latestPublication(context, kind, period);
  return (
    <Frame>
      {last ? (
        <Issued code={code} kind={kind} p={last} timezone={timezone} current />
      ) : (
        <p className="text-muted-foreground">
          Berkas Excel dan PDF belum diterbitkan.
        </p>
      )}
    </Frame>
  );
}

async function Content(props: Props) {
  const official = await loadOfficialProject(props.code);
  if (official.kind !== "ok") return null;
  const { supabase, data } = official;
  const { id, timezone } = data.project;
  const context = await loadDocumentContext(supabase, id);
  if (context && !context.internal)
    return <Reader {...props} context={context} timezone={timezone} />;
  const built = context
    ? await buildDocument(props.code, props.kind, props.period, props.versionNo)
    : null;
  if (built?.kind === "none") return null;
  if (built?.kind !== "ok")
    return (
      <Frame>
        <p className="text-muted-foreground">
          Dokumen belum dapat dimuat. Muat ulang halaman.
        </p>
      </Frame>
    );
  return <Internal {...props} d={built.data} timezone={timezone} />;
}

/** Pratinjau, unduh, cetak dan penerbitan dokumen satu periode (EX-01). */
export function DocumentPanel(props: Props) {
  return (
    <Suspense
      fallback={
        <Frame>
          <p className="text-muted-foreground">Memuat dokumen…</p>
        </Frame>
      }
    >
      <Content {...props} />
    </Suspense>
  );
}
