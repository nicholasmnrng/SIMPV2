import type { Metadata } from "next";
import { Suspense } from "react";
import { NewProjectView } from "@/features/team/components/new-project-view";

export const metadata: Metadata = { title: "Tambah proyek" };

export default function NewProjectPage() {
  return (
    <Suspense
      fallback={
        <p className="py-10 text-center text-sm text-muted-foreground">
          Memuat…
        </p>
      }
    >
      <NewProjectView />
    </Suspense>
  );
}
