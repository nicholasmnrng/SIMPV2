import { BackLink } from "@/components/app-shell/back-link";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/features/identity/accounts";
import { NewProjectForm } from "./new-project-form";

/** Tambah Proyek (Administrator). Tim dan PIC diatur setelah proyek dibuat. */
export async function NewProjectView() {
  const gate = await requireAdmin();
  if (gate.kind === "signed-out") redirect("/masuk");
  if (gate.kind !== "admin")
    return (
      <section className="rounded-lg border bg-card px-4 py-5">
        <h1 className="text-base font-semibold">Tambah proyek</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {gate.kind === "forbidden"
            ? "Proyek baru dibuat oleh Administrator."
            : "Layanan belum tersedia. Muat ulang halaman untuk mencoba lagi."}
        </p>
      </section>
    );
  return (
    <div className="flex flex-col gap-4">
      <BackLink href="/akun" className="lg:hidden">
        Proyek saya
      </BackLink>
      <section
        aria-labelledby="judul-proyek-baru"
        className="rounded-lg border bg-card p-4"
      >
        <h1
          id="judul-proyek-baru"
          className="text-xl font-semibold tracking-tight"
        >
          Tambah proyek
        </h1>
        <p className="mt-1 mb-4 text-sm text-muted-foreground">
          Proyek dimulai sebagai draf. Atur tim dan PIC sebelum diaktifkan.
        </p>
        <NewProjectForm />
      </section>
    </div>
  );
}
