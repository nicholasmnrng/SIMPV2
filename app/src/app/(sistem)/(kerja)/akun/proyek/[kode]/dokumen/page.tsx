import type { Metadata } from "next";
import { Suspense } from "react";
import { DocumentsView } from "@/features/documents/components/documents-view";
import { isDocumentKind } from "@/features/documents/settings";

export const metadata: Metadata = { title: "Dokumen proyek" };

async function Documents({
  params,
  searchParams,
}: PageProps<"/akun/proyek/[kode]/dokumen">) {
  const [{ kode }, { jenis }] = await Promise.all([params, searchParams]);
  return (
    <DocumentsView
      code={decodeURIComponent(kode)}
      kind={isDocumentKind(jenis) ? jenis : "harian"}
    />
  );
}

export default function ProjectDocumentsPage(
  props: PageProps<"/akun/proyek/[kode]/dokumen">,
) {
  return (
    <Suspense
      fallback={
        <p className="py-10 text-center text-sm text-muted-foreground">
          Memuat dokumen…
        </p>
      }
    >
      <Documents {...props} />
    </Suspense>
  );
}
